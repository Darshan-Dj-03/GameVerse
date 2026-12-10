import { randomBytes } from 'node:crypto';
import { Game } from '../models/Game.js';
import { GameRoom } from '../models/GameRoom.js';
import { User } from '../models/User.js';
import { DIFFICULTIES, FACE_IDS } from '../games/montage/config.js';
import { createBotMemory, predictBotAnswer, observeFace, botReactionTime } from '../games/montage/bot.js';
import { createMontageMatch, beginRound, submitAnswer, resolveRound, publicMatch } from '../games/montage/engine.js';

const rooms = new Map(), roomByUser = new Map(), queue = new Map(), disconnectTimers = new Map();
const ack = (callback, value) => { if (typeof callback === 'function') callback(value); };
const channel = code => `montage:${code}`;
const uniqueCode = () => randomBytes(4).toString('hex').toUpperCase();
const safe = fn => async (...args) => { try { await fn(...args); } catch (error) { console.error('Montage socket error:', error.message); ack(args.at(-1), { ok: false, error: 'Montage could not complete that action.' }); } };
const isBot = player => player.id.startsWith('bot:');
const validDifficulty = id => Object.hasOwn(DIFFICULTIES, id);
const validRoundCount = (difficulty, value) => Number.isInteger(value) && value >= DIFFICULTIES[difficulty].uniqueFaces && value <= DIFFICULTIES[difficulty].uniqueFaces * 2;

function clearTimers(room) { for (const timer of room.timers || []) clearTimeout(timer); room.timers = []; }
function schedule(room, fn, delay) { const timer = setTimeout(fn, Math.max(0, delay)); timer.unref?.(); room.timers.push(timer); return timer; }
function emitRoom(room, event, extra = {}) {
  if (!room.match) return;
  for (const player of room.players) if (player.socketId) room.io.to(player.socketId).emit(event, { ...extra, match: publicMatch(room.match, player.id), code: room.code });
}
function emitRoomStatus(room) {
  for (const player of room.players) if (player.socketId) room.io.to(player.socketId).emit('montage:room:updated', { code: room.code, mode: room.mode, status: room.status, difficulty: room.settings.difficulty, totalRounds: room.settings.totalRounds, players: room.players.map(({ id, username, avatar, ready, connected }) => ({ id, username, avatar, ready: Boolean(ready), connected: connected !== false })) });
}
function emitOpponent(room, userId, event, data = {}) {
  const other = room.players.find(player => player.id !== userId && player.socketId);
  if (other) room.io.to(other.socketId).emit(event, { ...data, username: room.players.find(player => player.id === userId)?.username });
}
function fail(socket, callback, message) { const result = { ok: false, error: message }; socket.emit('montage:error', result); ack(callback, result); }

async function persistStart(room) {
  const match = room.match;
  const game = await Game.create({
    gameType: 'montage', gameMode: room.mode === 'bot' ? 'bot' : room.mode === 'quick' ? 'quick' : 'private', roomCode: room.code,
    players: match.players.filter(player => !isBot(player)).map((player, index) => ({ user: player.id, username: player.username, color: index ? 'b' : 'w' })),
    initialFen: 'montage', currentFen: `montage:${match.roundIndex}`,
    gameData: { gameMode: room.mode, difficulty: match.difficulty, totalRounds: match.totalRounds, status: match.status, sequence: match.sequence, answerHistory: [], startedAt: new Date(match.startedAt) },
  });
  room.gameId = game.id; room.persistedAnswers = 0;
}

async function persistProgress(room) {
  if (!room.gameId) return;
  const match = room.match;
  const ended = match.status === 'completed';
  const first = match.players[0];
  const result = !ended ? '*' : match.result === 'draw' ? '1/2-1/2' : match.winnerId === first.id ? '1-0' : '0-1';
  const winnerId = match.winnerId && !isBot(match.players.find(player => player.id === match.winnerId) || { id: '' }) ? match.winnerId : null;
  const set = { status: ended ? 'completed' : 'active', result, winner: winnerId, currentFen: `montage:${match.roundIndex + 1}`, endedAt: ended ? new Date(match.endedAt) : null,
    gameData: { gameMode: room.mode, difficulty: match.difficulty, totalRounds: match.totalRounds, status: match.status, sequence: match.sequence, answerHistory: match.answerHistory, results: match.results, winnerId: match.winnerId, result: match.result, startedAt: new Date(match.startedAt), endedAt: ended ? new Date(match.endedAt) : null, durationMs: ended ? match.endedAt - match.startedAt : null } };
  const newAnswers = match.answerHistory.slice(room.persistedAnswers || 0);
  await Game.updateOne({ _id: room.gameId }, { $set: set, $push: { moveHistory: { $each: newAnswers.map(item => ({ from: String(item.roundNumber), to: item.answer || 'missed', san: item.correct ? 'correct' : item.missed ? 'missed' : 'incorrect', fen: `montage:${item.roundNumber}`, at: new Date(match.startedAt + (item.reactionMs || 0)) })) } } });
  room.persistedAnswers = match.answerHistory.length;
}

async function finishMatch(room) {
  clearTimers(room);
  await persistProgress(room);
  room.status = 'completed';
  await GameRoom.updateOne({ roomCode: room.code }, { $set: { status: 'completed' } });
  for (const player of room.players) {
    roomByUser.delete(player.id);
    if (isBot(player)) continue;
    const winner = room.match.winnerId === player.id, draw = room.match.result === 'draw';
    await User.updateOne({ _id: player.id }, { $inc: { gamesPlayed: 1, wins: winner ? 1 : 0, losses: !winner && !draw ? 1 : 0, draws: draw ? 1 : 0 } });
  }
  emitRoom(room, 'montage:game:ended');
  schedule(room, () => { if (room.status === 'completed') rooms.delete(room.code); }, 10 * 60 * 1000);
}

function revealRound(room) {
  const match = room.match;
  const result = resolveRound(match);
  if (!result) return;
  emitRoom(room, 'montage:round:result', result);
  if (match.status === 'completed') { finishMatch(room).catch(console.error); return; }
  persistProgress(room).catch(console.error);
  schedule(room, () => advanceRound(room), 1500);
}

function scheduleBotAnswer(room, round) {
  const bot = room.players.find(isBot); if (!bot) return;
  const match = room.match;
  const answer = predictBotAnswer(match.botMemory, round.faceId);
  observeFace(match.botMemory, round.faceId, round.roundNumber);
  const delay = Math.min(botReactionTime(match.difficulty), match.config.displayMs + match.config.responseMs - 80);
  schedule(room, () => {
    if (room.match !== match || match.status !== 'playing' || match.roundIndex + 1 !== round.roundNumber || match.answers.has(bot.id)) return;
    submitAnswer(match, { playerId: bot.id, roundNumber: round.roundNumber, answer, now: Math.min(Date.now(), match.deadlineAt - 1) });
    emitRoom(room, 'montage:answer:received');
  }, delay);
}

function advanceRound(room) {
  const match = room.match;
  if (!match || match.status !== 'playing') return;
  const round = beginRound(match);
  if (!round) return;
  emitRoom(room, 'montage:portrait:shown', { round });
  scheduleBotAnswer(room, round);
  schedule(room, () => emitRoom(room, 'montage:portrait:hidden', { roundNumber: round.roundNumber }), match.config.displayMs);
  schedule(room, () => revealRound(room), match.config.displayMs + match.config.responseMs);
}

async function startMatch(room) {
  clearTimers(room);
  room.rematchVotes = new Set();
  room.status = 'playing';
  room.match = createMontageMatch({ players: room.players.map(player => ({ ...player })), difficulty: room.settings.difficulty, totalRounds: room.settings.totalRounds, mode: room.mode });
  room.match.countdownUntil = Date.now() + 3000;
  for (const player of room.players) if (!isBot(player)) roomByUser.set(player.id, room.code);
  const bot = room.players.find(isBot);
  if (bot) room.match.botMemory = createBotMemory(room.settings.difficulty);
  await persistStart(room);
  await GameRoom.updateOne({ roomCode: room.code }, { $set: { status: 'playing' } });
  emitRoom(room, 'montage:game:started');
  let count = 3;
  const countdown = () => {
    if (!room.match || room.match.status !== 'countdown') return;
    if (count > 0) { emitRoom(room, 'montage:countdown', { count }); count--; schedule(room, countdown, 1000); }
    else { room.match.status = 'playing'; room.match.countdownUntil = null; room.match.startedAt = Date.now(); emitRoom(room, 'montage:countdown', { count: 'START' }); persistProgress(room).catch(console.error); schedule(room, () => advanceRound(room), 650); }
  };
  schedule(room, countdown, 200);
}

export function attachMontageSockets(io) {
  io.on('connection', socket => {
    const userId = String(socket.userId);
    User.findById(userId).select('username avatar').then(user => { if (user) { socket.montageUsername = user.username; socket.montageAvatar = user.avatar; } }).catch(() => {});

    socket.on('montage:bot:start', safe(async (payload = {}, callback) => {
      if (roomByUser.has(userId)) return fail(socket, callback, 'Finish or leave your current game first.');
      const difficulty = payload.difficulty || 'beginner';
      if (!validDifficulty(difficulty)) return fail(socket, callback, 'Choose a valid difficulty.');
      const totalRounds = payload.totalRounds ?? DIFFICULTIES[difficulty].uniqueFaces + DIFFICULTIES[difficulty].repeats;
      if (!validRoundCount(difficulty, totalRounds)) return fail(socket, callback, 'Choose a round count that fits this difficulty.');
      const user = await User.findById(userId).select('username avatar'); if (!user) return fail(socket, callback, 'Player account not found.');
      const code = `B${uniqueCode()}`, botId = `bot:${code}`;
      const room = { io, code, mode: 'bot', status: 'playing', settings: { difficulty, totalRounds }, gameId: null, players: [{ id: userId, username: user.username, avatar: user.avatar, socketId: socket.id, ready: true }, { id: botId, username: `Montage ${DIFFICULTIES[difficulty].label} bot`, avatar: null, socketId: null, ready: true }], timers: [] };
      rooms.set(code, room); roomByUser.set(userId, code); socket.join(channel(code));
      await startMatch(room); ack(callback, { ok: true, code });
    }));

    socket.on('montage:queue:join', safe(async (payload = {}, callback) => {
      if (roomByUser.has(userId)) return fail(socket, callback, 'Finish or leave your current game first.');
      const difficulty = payload.difficulty || 'beginner';
      const totalRounds = payload.totalRounds ?? (DIFFICULTIES[difficulty]?.uniqueFaces + DIFFICULTIES[difficulty]?.repeats);
      if (!validDifficulty(difficulty) || !validRoundCount(difficulty, totalRounds)) return fail(socket, callback, 'Choose valid matchmaking settings.');
      const user = await User.findById(userId).select('username avatar'); if (!user) return fail(socket, callback, 'Player account not found.');
      const other = [...queue.values()].find(entry => entry.userId !== userId && entry.difficulty === difficulty && entry.totalRounds === totalRounds);
      if (!other) { queue.set(userId, { userId, username: user.username, avatar: user.avatar, socketId: socket.id, difficulty, totalRounds }); socket.emit('montage:queue:status', { status: 'searching', difficulty, totalRounds }); return ack(callback, { ok: true, status: 'searching' }); }
      queue.delete(other.userId);
      const code = `Q${uniqueCode()}`, room = { io, code, mode: 'quick', status: 'playing', settings: { difficulty, totalRounds }, gameId: null, timers: [], players: [{ id: other.userId, username: other.username, avatar: other.avatar, socketId: other.socketId, ready: true }, { id: userId, username: user.username, avatar: user.avatar, socketId: socket.id, ready: true }] };
      rooms.set(code, room); roomByUser.set(other.userId, code); roomByUser.set(userId, code);
      socket.join(channel(code)); io.sockets.sockets.get(other.socketId)?.join(channel(code));
      room.players.forEach(player => { if (player.socketId) io.to(player.socketId).emit('montage:match:found', { code, opponent: room.players.find(p => p.id !== player.id)?.username }); });
      await startMatch(room); ack(callback, { ok: true, status: 'matched', code });
    }));

    socket.on('montage:queue:leave', (_payload, callback) => { queue.delete(userId); ack(callback, { ok: true }); });

    socket.on('montage:room:create', safe(async (payload = {}, callback) => {
      if (roomByUser.has(userId)) return fail(socket, callback, 'Finish or leave your current game first.');
      const difficulty = payload.difficulty || 'beginner', totalRounds = payload.totalRounds ?? (DIFFICULTIES[difficulty]?.uniqueFaces + DIFFICULTIES[difficulty]?.repeats);
      if (!validDifficulty(difficulty) || !validRoundCount(difficulty, totalRounds)) return fail(socket, callback, 'Choose valid private-room settings.');
      const user = await User.findById(userId).select('username avatar'); if (!user) return fail(socket, callback, 'Player account not found.');
      let code = uniqueCode(); while (rooms.has(code)) code = uniqueCode();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      const room = { io, code, mode: 'private', status: 'waiting', settings: { difficulty, totalRounds }, gameId: null, timers: [], players: [{ id: userId, username: user.username, avatar: user.avatar, socketId: socket.id, ready: true }] };
      rooms.set(code, room); roomByUser.set(userId, code); socket.join(channel(code));
      await GameRoom.create({ roomCode: code, host: userId, gameType: 'montage', players: [{ user: userId, username: user.username, ready: true }], settings: room.settings, expiresAt });
      schedule(room, () => { if (room.status === 'waiting') { room.status = 'expired'; emitRoomStatus(room); rooms.delete(code); roomByUser.delete(userId); GameRoom.updateOne({ roomCode: code, status: 'waiting' }, { $set: { status: 'expired' } }).catch(() => {}); } }, 30 * 60 * 1000);
      emitRoomStatus(room); ack(callback, { ok: true, code, room: { code, mode: 'private', status: 'waiting', difficulty, totalRounds, players: room.players.map(({ id, username, avatar, ready }) => ({ id, username, avatar, ready })) } });
    }));

    socket.on('montage:room:join', safe(async (payload = {}, callback) => {
      const code = String(payload.code || '').trim().toUpperCase(), room = rooms.get(code);
      if (!room || room.mode !== 'private' || room.status !== 'waiting') return fail(socket, callback, 'That room is unavailable.');
      if (room.players.some(player => player.id === userId)) { const player = room.players.find(item => item.id === userId); player.socketId = socket.id; socket.join(channel(code)); emitRoomStatus(room); return ack(callback, { ok: true, code }); }
      if (roomByUser.has(userId)) return fail(socket, callback, 'Finish or leave your current game first.');
      if (room.players.length >= 2) return fail(socket, callback, 'That room is full.');
      const user = await User.findById(userId).select('username avatar'); if (!user) return fail(socket, callback, 'Player account not found.');
      room.players.push({ id: userId, username: user.username, avatar: user.avatar, socketId: socket.id, ready: true }); roomByUser.set(userId, code); socket.join(channel(code));
      await GameRoom.updateOne({ roomCode: code, status: 'waiting' }, { $push: { players: { user: userId, username: user.username, ready: true } } });
      emitRoomStatus(room);
      await startMatch(room);
      ack(callback, { ok: true, code, started: true });
    }));

    socket.on('montage:room:leave', safe(async (payload = {}, callback) => {
      const code = String(payload.code || roomByUser.get(userId) || '').trim().toUpperCase(), room = rooms.get(code);
      if (!room || room.status !== 'waiting' || !room.players.some(player => player.id === userId)) return ack(callback, { ok: true });
      clearTimers(room); rooms.delete(code); for (const player of room.players) roomByUser.delete(player.id); socket.to(channel(code)).emit('montage:room:expired', { error: 'The private room was closed by a player.' }); socket.leave(channel(code));
      await GameRoom.updateOne({ roomCode: code, status: 'waiting' }, { $set: { status: 'expired' } }); ack(callback, { ok: true });
    }));

    socket.on('montage:room:rejoin', (payload = {}, callback) => {
      const code = String(payload.code || '').trim().toUpperCase(), room = rooms.get(code), player = room?.players.find(item => item.id === userId);
      if (!room || !player || ['completed', 'expired'].includes(room.status)) return fail(socket, callback, 'That Montage room is no longer active.');
      const timer = disconnectTimers.get(`${code}:${userId}`); if (timer) clearTimeout(timer); disconnectTimers.delete(`${code}:${userId}`);
      player.socketId = socket.id; player.connected = true; socket.join(channel(code)); roomByUser.set(userId, code);
      if (room.match) { const matchPlayer = room.match.players.find(item => item.id === userId); if (matchPlayer) matchPlayer.connected = true; socket.emit('montage:game:started', { match: publicMatch(room.match, userId), code }); }
      emitRoomStatus(room); emitOpponent(room, userId, 'montage:opponent:reconnected'); ack(callback, { ok: true, code });
    });

    socket.on('montage:answer', safe(async (payload = {}, callback) => {
      const room = rooms.get(roomByUser.get(userId));
      if (!room?.match) return fail(socket, callback, 'There is no active Montage match.');
      const result = submitAnswer(room.match, { playerId: userId, roundNumber: payload.roundNumber, answer: payload.answer });
      if (!result.ok) return fail(socket, callback, result.error);
      emitRoom(room, 'montage:answer:received'); ack(callback, { ok: true, reactionMs: result.reactionMs });
    }));

    socket.on('montage:resign', safe(async (_payload, callback) => {
      const room = rooms.get(roomByUser.get(userId));
      if (!room?.match || room.match.status === 'completed') return fail(socket, callback, 'There is no active Montage match to resign from.');
      room.match.winnerId = room.players.find(player => player.id !== userId)?.id || null; room.match.result = 'resignation'; room.match.status = 'completed'; room.match.endedAt = Date.now();
      room.match.results = Object.fromEntries(room.match.players.map(player => [player.id, { ...room.match.scores[player.id], accuracy: room.match.totalRounds ? Math.round(room.match.scores[player.id].correct / room.match.totalRounds * 100) : 0, averageReactionMs: null, totalRounds: room.match.totalRounds }]));
      await finishMatch(room); ack(callback, { ok: true, match: publicMatch(room.match, userId) });
    }));

    socket.on('montage:rematch', safe(async (payload = {}, callback) => {
      const room = rooms.get(String(payload.code || '').trim().toUpperCase());
      if (!room || room.status !== 'completed' || !room.players.some(player => player.id === userId)) return fail(socket, callback, 'This match cannot be replayed.');
      room.rematchVotes ||= new Set(); room.rematchVotes.add(userId);
      if (room.mode === 'bot') room.rematchVotes.add(room.players.find(isBot)?.id);
      emitOpponent(room, userId, 'montage:rematch:requested');
      if (room.rematchVotes.size >= 2) { room.players.reverse(); room.status = 'playing'; room.persistedAnswers = 0; await startMatch(room); ack(callback, { ok: true, restarted: true }); }
      else ack(callback, { ok: true, waiting: true });
    }));

    socket.on('disconnect', () => {
      queue.delete(userId);
      const code = roomByUser.get(userId), room = rooms.get(code); if (!room) return;
      const player = room.players.find(item => item.id === userId); if (!player || player.socketId !== socket.id) return;
      player.socketId = null; player.connected = false; emitOpponent(room, userId, 'montage:opponent:disconnected', { reconnectSeconds: 60 });
      const timer = setTimeout(() => {
        disconnectTimers.delete(`${code}:${userId}`);
        if (player.socketId || rooms.get(code) !== room) return;
        if (room.match && room.match.status !== 'completed') {
          room.match.winnerId = room.players.find(item => item.id !== userId)?.id || null; room.match.result = 'disconnect'; room.match.status = 'completed'; room.match.endedAt = Date.now();
          room.match.results ||= Object.fromEntries(room.match.players.map(item => [item.id, { ...room.match.scores[item.id], accuracy: room.match.totalRounds ? Math.round(room.match.scores[item.id].correct / room.match.totalRounds * 100) : 0, averageReactionMs: null, totalRounds: room.match.totalRounds }])); finishMatch(room).catch(console.error);
        } else { room.status = 'expired'; rooms.delete(code); roomByUser.delete(userId); }
      }, 60_000);
      timer.unref?.(); disconnectTimers.set(`${code}:${userId}`, timer);
    });
  });
}
