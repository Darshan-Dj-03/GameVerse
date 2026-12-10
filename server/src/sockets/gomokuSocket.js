import { randomBytes } from 'node:crypto';
import { Game } from '../models/Game.js';
import { GameRoom } from '../models/GameRoom.js';
import { User } from '../models/User.js';
import { applyMove, createMatch, endByTimeout, finishByResignation, getPublicState, getRemainingSeconds, BOARD_SIZES, TIME_CONTROLS } from '../games/blindGomoku/engine.js';
import { chooseGomokuBotMove } from '../games/blindGomoku/bot.js';

const rooms = new Map();
const roomByUser = new Map();
const queue = new Map();
const privateTimers = new Map();
const disconnectTimers = new Map();
const ack = (callback, value) => { if (typeof callback === 'function') callback(value); };
const safe = fn => async (...args) => { try { await fn(...args); } catch (error) { console.error('Gomoku socket error:', error.message); ack(args.at(-1), { ok: false, error: 'The Blind Gomoku action could not be completed.' }); } };
const channel = code => `gomoku:${code}`;
const uniqueCode = () => randomBytes(4).toString('hex').toUpperCase();

function emitError(socket, error, callback) { const message = { ok: false, error }; socket.emit('gomoku:error', message); ack(callback, message); }
function roomView(room, viewerId = null) {
  if (!room.match) return { code: room.code, mode: room.mode, status: room.status, countdownUntil: room.countdownUntil || null, boardSize: room.settings.boardSize, timeControl: room.settings.timeControl, players: room.players.map(({ id, username, connected }) => ({ id, username, connected })), yourTurn: false };
  return { ...getPublicState(room.match, viewerId), code: room.code, status: room.status, countdownUntil: room.countdownUntil || null };
}
function emitRoom(room, event = 'gomoku:game:updated') {
  room.players.forEach(player => { if (player.socketId) room.io.to(player.socketId).emit(event, roomView(room, player.id)); });
}
function emitOpponent(room, userId, event, data = {}) {
  const other = room.players.find(player => player.id !== userId && player.socketId);
  if (other) room.io.to(other.socketId).emit(event, { ...data, username: room.players.find(player => player.id === userId)?.username });
}
function clearRoomTimers(room) {
  const timer = privateTimers.get(room.code); if (timer) clearTimeout(timer);
  privateTimers.delete(room.code);
}
function scheduleClock(room) {
  clearRoomTimers(room);
  if (!room.match || room.match.status !== 'playing' || !room.match.remainingByPlayer[room.match.currentPlayerId]) return;
  const ms = Math.max(20, getRemainingSeconds(room.match) * 1000 + 10);
  const timer = setTimeout(() => {
    if (endByTimeout(room.match)) finishMatch(room).catch(console.error);
    else scheduleClock(room);
  }, ms);
  timer.unref?.(); privateTimers.set(room.code, timer);
}
async function persistMatchStart(room) {
  const match = room.match;
  const doc = await Game.create({
    gameType: 'blind-gomoku', gameMode: room.mode === 'bot' ? 'bot' : room.mode === 'quick' ? 'quick' : 'private', roomCode: room.code,
    players: match.players.filter(player => !player.id.startsWith('bot:')).map((player, index) => ({ user: player.id, username: player.username, color: index ? 'b' : 'w' })),
    initialFen: `gomoku:${match.boardSize}`, currentFen: `gomoku:${match.boardSize}`,
    gameData: { boardSize: match.boardSize, timeControl: match.timeControl, gameMode: match.mode, status: 'playing', board: match.board, moveHistory: [], startedAt: new Date(match.startedAt) },
  });
  room.gameId = doc.id;
}
async function persistMatch(room) {
  if (!room.gameId) return;
  const match = room.match;
  await Game.updateOne({ _id: room.gameId }, { $set: {
    status: match.status === 'completed' ? 'completed' : 'active', result: match.status === 'completed' ? match.result === 'draw' ? '1/2-1/2' : match.winnerId === match.players[0].id ? '1-0' : '0-1' : '*',
    winner: match.winnerId && !match.winnerId.startsWith('bot:') ? match.winnerId : null, endedAt: match.endedAt ? new Date(match.endedAt) : null,
    currentFen: `gomoku:${match.boardSize}:${match.moveHistory.length}`,
    gameData: { boardSize: match.boardSize, timeControl: match.timeControl, gameMode: match.mode, status: match.status, winnerId: match.winnerId, result: match.result, totalMoves: match.moveHistory.length, durationMs: match.endedAt ? match.endedAt - match.startedAt : Date.now() - match.startedAt, board: match.board, moveHistory: match.moveHistory, winningLine: match.winningLine, winningDirection: match.winningDirection, startedAt: new Date(match.startedAt), endedAt: match.endedAt ? new Date(match.endedAt) : null },
  }, $push: { moveHistory: { $each: match.moveHistory.slice(room.persistedMoveCount || 0).map(move => ({ from: `${move.row},${move.col}`, to: `${move.row},${move.col}`, san: `${move.visibleColor}:${move.moveNumber}`, fen: `gomoku:${match.boardSize}:${move.moveNumber}`, at: move.at })) } } });
  room.persistedMoveCount = match.moveHistory.length;
}
async function startMatch(room) {
  room.match = createMatch({ players: room.players.map(player => ({ id: player.id, username: player.username, connected: Boolean(player.socketId) })), boardSize: room.settings.boardSize, timeControl: room.settings.timeControl, mode: room.mode });
  room.match.code = room.code; room.status = 'playing'; room.countdownUntil = Date.now() + 3000; room.rematchVotes = new Set();
  for (const player of room.players) if (!player.id.startsWith('bot:')) roomByUser.set(player.id, room.code);
  const waiting = privateTimers.get(room.code); if (waiting) clearTimeout(waiting); privateTimers.delete(room.code);
  await persistMatchStart(room);
  await GameRoom.updateOne({ roomCode: room.code }, { $set: { status: 'playing' } });
  emitRoom(room, 'gomoku:game:started');
  const startTimer = setTimeout(() => { if (room.status !== 'playing' || !room.match || room.match.status !== 'playing') return; room.countdownUntil = null; emitRoom(room, 'gomoku:game:ready'); scheduleClock(room); startBotReply(room); }, 3000);
  startTimer.unref?.();
}
async function finishMatch(room) {
  if (!room.match || room.match.status !== 'completed') return;
  clearRoomTimers(room);
  room.status = 'completed';
  await persistMatch(room);
  await GameRoom.updateOne({ roomCode: room.code }, { $set: { status: 'completed' } });
  for (const player of room.players) {
    roomByUser.delete(player.id);
    if (player.id.startsWith('bot:')) continue;
    const won = room.match.winnerId === player.id, draw = room.match.result === 'draw';
    await User.updateOne({ _id: player.id }, { $inc: { gamesPlayed: 1, wins: won ? 1 : 0, losses: !won && !draw ? 1 : 0, draws: draw ? 1 : 0 } });
  }
  emitRoom(room, 'gomoku:game:ended');
  const timer = setTimeout(() => { if (room.status === 'completed') rooms.delete(room.code); }, 10 * 60 * 1000); timer.unref?.();
}
function startBotReply(room) {
  const bot = room.players.find(player => player.id.startsWith('bot:'));
  if (!bot || room.match?.currentPlayerId !== bot.id || room.match.status !== 'playing') return;
  const timer = setTimeout(async () => {
    if (!rooms.has(room.code) || room.match.status !== 'playing' || room.match.currentPlayerId !== bot.id) return;
    const move = chooseGomokuBotMove(room.match, bot.id, room.botDifficulty);
    if (!move) return;
    applyMove(room.match, { ...move, playerId: bot.id });
    await persistMatch(room);
    if (room.match.status === 'completed') await finishMatch(room);
    else { emitRoom(room, 'gomoku:move:accepted'); scheduleClock(room); }
  }, 520);
  timer.unref?.();
}
function cleanUserFromQueue(userId) { queue.delete(userId); }
function clearDisconnectTimer(code, userId) {
  const key = `${code}:${userId}`, timer = disconnectTimers.get(key);
  if (timer) clearTimeout(timer);
  disconnectTimers.delete(key);
}

export function attachGomokuSockets(io) {
  io.on('connection', socket => {
    const userId = String(socket.userId);
    User.findById(userId).select('username').then(user => { if (user) socket.gomokuUsername = user.username; }).catch(() => {});

    socket.on('gomoku:bot:start', safe(async (payload = {}, callback) => {
      if (roomByUser.has(userId)) return emitError(socket, 'Finish your current game before starting another.', callback);
      const user = await User.findById(userId).select('username'); if (!user) return emitError(socket, 'Player account was not found.', callback);
      const code = `B${uniqueCode()}`, botId = `bot:${code}`;
      const room = { io, code, mode: 'bot', status: 'playing', settings: { boardSize: payload.boardSize, timeControl: payload.timeControl || 'casual' }, botDifficulty: ['beginner', 'intermediate', 'expert'].includes(payload.difficulty) ? payload.difficulty : 'intermediate', gameId: null, players: [{ id: userId, username: user.username, socketId: socket.id }, { id: botId, username: `GameVerse ${payload.difficulty || 'intermediate'} engine`, socketId: null }] };
      if (!BOARD_SIZES.includes(room.settings.boardSize) || !Object.hasOwn(TIME_CONTROLS, room.settings.timeControl)) return emitError(socket, 'Choose valid board and timer settings.', callback);
      rooms.set(code, room); roomByUser.set(userId, code); socket.join(channel(code));
      await startMatch(room); ack(callback, { ok: true, match: roomView(room, userId), difficulty: room.botDifficulty });
    }));

    socket.on('gomoku:queue:join', safe(async (payload = {}, callback) => {
      if (roomByUser.has(userId)) return emitError(socket, 'Finish your current game before matchmaking.', callback);
      if (!BOARD_SIZES.includes(payload.boardSize) || !Object.hasOwn(TIME_CONTROLS, payload.timeControl)) return emitError(socket, 'Choose valid board and timer settings.', callback);
      const user = await User.findById(userId).select('username'); if (!user) return emitError(socket, 'Player account was not found.', callback);
      const candidate = [...queue.values()].find(entry => entry.userId !== userId && entry.boardSize === payload.boardSize && entry.timeControl === payload.timeControl);
      if (!candidate) {
        queue.set(userId, { userId, username: user.username, socketId: socket.id, boardSize: payload.boardSize, timeControl: payload.timeControl, joinedAt: Date.now() });
        socket.emit('gomoku:queue:status', { status: 'searching', boardSize: payload.boardSize }); ack(callback, { ok: true, status: 'searching' }); return;
      }
      queue.delete(candidate.userId); queue.delete(userId);
      const code = `Q${uniqueCode()}`;
      const room = { io, code, mode: 'quick', status: 'playing', settings: { boardSize: payload.boardSize, timeControl: payload.timeControl }, gameId: null, players: [{ id: candidate.userId, username: candidate.username, socketId: candidate.socketId }, { id: userId, username: user.username, socketId: socket.id }] };
      rooms.set(code, room); roomByUser.set(candidate.userId, code); roomByUser.set(userId, code);
      socket.join(channel(code)); const otherSocket = io.sockets.sockets.get(candidate.socketId); otherSocket?.join(channel(code));
      await startMatch(room); ack(callback, { ok: true, status: 'matched', match: roomView(room, userId) });
    }));
    socket.on('gomoku:queue:leave', (_payload, callback) => { cleanUserFromQueue(userId); ack(callback, { ok: true, status: 'cancelled' }); });

    socket.on('gomoku:room:leave', safe(async (payload = {}, callback) => {
      const code = String(payload.code || roomByUser.get(userId) || '').trim().toUpperCase(), room = rooms.get(code);
      if (!room || room.mode !== 'private' || room.status !== 'waiting' || !room.players.some(player => player.id === userId)) return ack(callback, { ok: true });
      clearRoomTimers(room); rooms.delete(code); roomByUser.delete(userId); socket.leave(channel(code));
      await GameRoom.updateOne({ roomCode: code, status: 'waiting' }, { $set: { status: 'expired' } });
      ack(callback, { ok: true });
    }));

    socket.on('gomoku:room:create', safe(async (payload = {}, callback) => {
      if (roomByUser.has(userId)) return emitError(socket, 'Finish your current game before creating a room.', callback);
      if (!BOARD_SIZES.includes(payload.boardSize) || !Object.hasOwn(TIME_CONTROLS, payload.timeControl)) return emitError(socket, 'Choose valid board and timer settings.', callback);
      const user = await User.findById(userId).select('username'); if (!user) return emitError(socket, 'Player account was not found.', callback);
      let code = uniqueCode(); while (rooms.has(code)) code = uniqueCode();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      const room = { io, code, mode: 'private', status: 'waiting', settings: { boardSize: payload.boardSize, timeControl: payload.timeControl }, gameId: null, players: [{ id: userId, username: user.username, socketId: socket.id }] };
      rooms.set(code, room); roomByUser.set(userId, code); socket.join(channel(code));
      await GameRoom.create({ roomCode: code, host: userId, gameType: 'blind-gomoku', players: [{ user: userId, username: user.username, ready: true }], settings: room.settings, expiresAt });
      const timer = setTimeout(() => { if (room.status === 'waiting') { room.status = 'expired'; emitRoom(room, 'gomoku:room:expired'); rooms.delete(code); roomByUser.delete(userId); GameRoom.updateOne({ roomCode: code, status: 'waiting' }, { $set: { status: 'expired' } }).catch(() => {}); } }, 30 * 60 * 1000);
      timer.unref?.(); privateTimers.set(code, timer);
      const result = { ok: true, room: roomView(room, userId) }; socket.emit('gomoku:room:created', result); ack(callback, result);
    }));

    socket.on('gomoku:room:join', safe(async (payload = {}, callback) => {
      const code = String(payload.code || '').trim().toUpperCase(), room = rooms.get(code);
      if (!room || room.mode !== 'private' || room.status !== 'waiting') return emitError(socket, 'Room not found or already started.', callback);
      if (room.players.some(player => player.id === userId)) { const player = room.players.find(item => item.id === userId); player.socketId = socket.id; socket.join(channel(code)); return ack(callback, { ok: true, match: roomView(room, userId) }); }
      if (roomByUser.has(userId)) return emitError(socket, 'Finish your current game before joining another room.', callback);
      if (room.players.length !== 1) return emitError(socket, 'This room is full.', callback);
      const user = await User.findById(userId).select('username'); if (!user) return emitError(socket, 'Player account was not found.', callback);
      room.players.push({ id: userId, username: user.username, socketId: socket.id }); roomByUser.set(userId, code); socket.join(channel(code));
      await GameRoom.updateOne({ roomCode: code, status: 'waiting' }, { $push: { players: { user: userId, username: user.username, ready: true } } });
      await startMatch(room); ack(callback, { ok: true, match: roomView(room, userId) });
    }));

    socket.on('gomoku:room:rejoin', (payload = {}, callback) => {
      const code = String(payload.code || '').trim().toUpperCase(), room = rooms.get(code), player = room?.players.find(item => item.id === userId);
      if (!room || !player || room.status === 'completed' || room.status === 'expired') return emitError(socket, 'That game is no longer available to reconnect.', callback);
      clearDisconnectTimer(code, userId); player.socketId = socket.id; socket.join(channel(code));
      if (room.match) room.match.players.find(item => item.id === userId).connected = true;
      socket.emit('gomoku:game:updated', roomView(room, userId)); emitOpponent(room, userId, 'gomoku:opponent:reconnected'); ack(callback, { ok: true, match: roomView(room, userId) });
    });

    socket.on('gomoku:move', safe(async (payload = {}, callback) => {
      const code = roomByUser.get(userId), room = rooms.get(code);
      if (!room?.match) return emitError(socket, 'There is no active Gomoku match.', callback);
      if (room.countdownUntil && Date.now() < room.countdownUntil) return emitError(socket, 'The match starts in a moment.', callback);
      if (!Number.isInteger(payload.moveNumber) || payload.moveNumber !== room.match.moveHistory.length + 1) return emitError(socket, 'The board changed. Sync it before moving again.', callback);
      const result = applyMove(room.match, { playerId: userId, row: payload.row, col: payload.col, visibleColor: payload.visibleColor });
      if (!result.ok) { if (result.ended) await finishMatch(room); return emitError(socket, result.error, callback); }
      await persistMatch(room);
      if (room.match.status === 'completed') await finishMatch(room);
      else { emitRoom(room, 'gomoku:move:accepted'); scheduleClock(room); startBotReply(room); }
      ack(callback, { ok: true, match: roomView(room, userId) });
    }));

    socket.on('gomoku:resign', safe(async (_payload, callback) => {
      const code = roomByUser.get(userId), room = rooms.get(code);
      if (!room?.match || !finishByResignation(room.match, userId)) return emitError(socket, 'There is no active match to resign from.', callback);
      await finishMatch(room); ack(callback, { ok: true, match: roomView(room, userId) });
    }));

    socket.on('gomoku:rematch', safe(async (payload = {}, callback) => {
      const room = rooms.get(String(payload.code || '').trim().toUpperCase());
      if (!room || room.status !== 'completed' || !room.players.some(player => player.id === userId)) return emitError(socket, 'This match cannot be restarted.', callback);
      room.rematchVotes ||= new Set(); room.rematchVotes.add(userId);
      if (room.mode === 'bot') room.rematchVotes.add(room.players.find(player => player.id.startsWith('bot:')).id);
      emitRoom(room, 'gomoku:rematch:requested');
      if (room.rematchVotes.size === 2) {
        const players = room.players.map(player => ({ ...player, socketId: player.socketId, connected: Boolean(player.socketId) })).reverse();
        room.players = players; room.status = 'playing'; room.persistedMoveCount = 0;
        await startMatch(room); ack(callback, { ok: true, restarted: true });
      } else ack(callback, { ok: true, waiting: true });
    }));

    socket.on('disconnect', () => {
      cleanUserFromQueue(userId);
      const code = roomByUser.get(userId), room = rooms.get(code);
      if (!room) return;
      const player = room.players.find(item => item.id === userId);
      if (!player || player.socketId !== socket.id) return;
      player.socketId = null;
      if (room.match?.status === 'playing') room.match.players.find(item => item.id === userId).connected = false;
      emitOpponent(room, userId, 'gomoku:opponent:disconnected', { reconnectSeconds: 60 });
      const timer = setTimeout(() => {
        if (player.socketId || !rooms.has(code)) return;
        if (room.match?.status === 'playing') { finishByResignation(room.match, userId); room.match.result = 'disconnect'; finishMatch(room).catch(console.error); }
        else { room.status = 'expired'; rooms.delete(code); roomByUser.delete(userId); }
      }, 60_000);
      timer.unref?.(); disconnectTimers.set(`${code}:${userId}`, timer);
    });
  });
}

