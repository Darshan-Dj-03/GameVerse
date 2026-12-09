import { randomBytes } from 'node:crypto';
import { Chess } from 'chess.js';
import { Game } from '../models/Game.js';
import { GameRoom } from '../models/GameRoom.js';
import { User } from '../models/User.js';
import { Achievement } from '../models/Achievement.js';
import { getBotMove } from '../games/chess/chessBot.js';

const rooms = new Map();
const roomByUser = new Map();
const quickQueue = new Map();
const disconnectTimers = new Map();
const roomExpiryTimers = new Map();
const onlinePlayers = new Map();
const roomExpiryMs = 30 * 60 * 1000;
const ack = (callback, value) => { if (typeof callback === 'function') callback(value); };
const safe = (fn) => async (...args) => { try { await fn(...args); } catch (error) { console.error('Chess socket error:', error.message); const callback = args.at(-1); ack(callback, { ok: false, error: 'The game action could not be completed.' }); } };
const socketRoom = (code) => `chess:${code}`;
export function getOnlinePlayers() { return [...onlinePlayers.values()].map(({ userId, username }) => ({ id: userId, username })).sort((a,b)=>a.username.localeCompare(b.username)); }

function emitError(socket, message, callback) { const result = { ok: false, error: message }; socket.emit('chess:error', result); ack(callback, result); }
function view(room) {
  return { code: room.code, mode: room.mode, status: room.status, fen: room.chess.fen(), pgn: room.chess.pgn(), turn: room.chess.turn(), moves: room.chess.history({ verbose: true }), players: [...room.players.values()].map(p => ({ id: p.userId, username: p.username, color: p.color, connected: Boolean(p.socketId) })), check: room.chess.isCheck(), gameOver: room.chess.isGameOver(), result: room.result || null };
}
function emitUpdate(room, event = 'chess:game:update') { room.players.forEach(p => { if (p.socketId) room.io.to(p.socketId).emit(event, view(room)); }); }
async function persistMove(room, move) {
  if (!room.gameId) return;
  await Game.updateOne({ _id: room.gameId, status: 'active' }, { $set: { currentFen: room.chess.fen(), currentTurn: room.chess.turn(), pgn: room.chess.pgn() }, $push: { moveHistory: { from: move.from, to: move.to, san: move.san, promotion: move.promotion, captured: move.captured, fen: room.chess.fen(), at: new Date() } } });
}
async function finish(room, result, winnerId = null, status = 'completed') {
  if (room.status === 'completed') return;
  room.status = 'completed'; room.result = result;
  for (const p of room.players.values()) { roomByUser.delete(p.userId); const timer=disconnectTimers.get(p.userId); if(timer) clearTimeout(timer); disconnectTimers.delete(p.userId); }
  if (room.gameId) await Game.updateOne({ _id: room.gameId }, { $set: { status, result, winner: winnerId, currentFen: room.chess.fen(), pgn: room.chess.pgn(), endedAt: new Date() } });
  if (room.mode === 'private') await GameRoom.updateOne({ roomCode: room.code }, { $set: { status: 'completed' } });
  for (const p of room.players.values()) {
    if (p.userId.startsWith('bot:')) continue;
    const won = winnerId === p.userId;
    const draw = result === '1/2-1/2';
    const update={$inc:{gamesPlayed:1,wins:won?1:0,losses:!won&&!draw?1:0,draws:draw?1:0}};
    if(room.mode==='quick'){
      const current=await User.findById(p.userId).select('chessRating ratedGamesPlayed');
      const change=won?10:draw?2:-8;
      update.$inc.ratedGamesPlayed=1;update.$inc.ratedWins=won?1:0;update.$inc.ratedLosses=!won&&!draw?1:0;update.$inc.ratedDraws=draw?1:0;
      const initialRating=1000;
      update.$set={chessRating:Math.max(0,(current?.chessRating??initialRating)+change)};
    }
    await User.updateOne({ _id: p.userId }, update);
    const current = await User.findById(p.userId).select('gamesPlayed wins');
    const achievements = [{ type: 'first_match', title: 'First Match', description: 'Complete your first chess game.' }];
    if (won) achievements.push({ type: 'first_win', title: 'First Victory', description: 'Win your first chess game.' });
    if (current?.gamesPlayed >= 10) achievements.push({ type: 'ten_matches', title: 'Regular', description: 'Complete ten chess games.' });
    if (current?.wins >= 10) achievements.push({ type: 'ten_wins', title: 'Tactician', description: 'Win ten chess games.' });
    await Promise.all(achievements.map(a => Achievement.updateOne({ userId:p.userId, achievementType:a.type }, { $setOnInsert:{ title:a.title, description:a.description } }, { upsert:true })));
  }
  emitUpdate(room, 'chess:game:ended');
  const timer=setTimeout(()=>rooms.delete(room.code),5*60*1000); timer.unref?.();
}
async function startGame(room) {
  if (room.status !== 'waiting' || room.players.size < 2) return;
  if ([...room.players.values()].some(p => !p.ready)) return;
  room.status = 'playing';
  const expiryTimer=roomExpiryTimers.get(room.code); if(expiryTimer) clearTimeout(expiryTimer); roomExpiryTimers.delete(room.code);
  const players = [...room.players.values()];
  const game = await Game.create({ gameMode: room.mode, roomCode: room.code, players: players.filter(p => !p.userId.startsWith('bot:')).map(p => ({ user: p.userId, username: p.username, color: p.color })), initialFen: room.chess.fen(), currentFen: room.chess.fen() });
  room.gameId = game.id;
  if (room.mode === 'private') await GameRoom.updateOne({ roomCode: room.code }, { $set: { status: 'playing' } });
  players.forEach(p => { if (p.socketId) room.io.to(p.socketId).emit('chess:game:start', view(room)); });
}
function cleanupRoom(room) { const expiry=roomExpiryTimers.get(room.code);if(expiry)clearTimeout(expiry);roomExpiryTimers.delete(room.code);for (const p of room.players.values()) roomByUser.delete(p.userId); rooms.delete(room.code); }
function code() { return randomBytes(4).toString('hex').toUpperCase(); }

export function attachChessSockets(io) {
  io.on('connection', (socket) => {
    const userId = String(socket.userId);
    User.findById(userId).select('username').then(user => {
      if (!user || !socket.connected) return;
      const entry = onlinePlayers.get(userId) || { userId, username: user.username, sockets: new Set() };
      entry.sockets.add(socket.id); onlinePlayers.set(userId, entry);
    }).catch(() => {});
    socket.on('chess:room:create', safe(async (payload = {}, callback) => {
      if (roomByUser.has(userId)) return emitError(socket, 'You are already in a game room.', callback);
      const user = await User.findById(userId).select('username chessRating');
      if (!user) return emitError(socket, 'Player account was not found.', callback);
      let roomCode = code(); while (rooms.has(roomCode)) roomCode = code();
      const expiresAt=new Date(Date.now()+roomExpiryMs);
      const room = { io, code: roomCode, mode: 'private', status: 'waiting', chess: new Chess(), players: new Map(), hostId: userId, gameId: null, drawOffer: null, expiresAt };
      room.players.set(userId, { userId, username: user.username, color: 'w', socketId: socket.id, ready: true });
      rooms.set(roomCode, room); roomByUser.set(userId, roomCode); socket.join(socketRoom(roomCode));
      await GameRoom.create({ roomCode, host: userId, players: [{ user: userId, username: user.username, ready: true }], expiresAt });
      const expiryTimer=setTimeout(async()=>{if(room.status==='waiting'){room.status='completed';emitUpdate(room,'chess:room:expired');cleanupRoom(room);await GameRoom.updateOne({roomCode,status:'waiting'},{$set:{status:'expired'}});}},roomExpiryMs); expiryTimer.unref?.(); roomExpiryTimers.set(roomCode,expiryTimer);
      const result = { ok: true, room: view(room), code: roomCode };
      socket.emit('chess:room:created', result); ack(callback, result);
    }));

    socket.on('chess:room:join', safe(async (payload = {}, callback) => {
      const roomCode = String(payload.code || '').trim().toUpperCase();
      let room = rooms.get(roomCode);
      if (!room) {
        const saved = await GameRoom.findOne({ roomCode, status: 'waiting', expiresAt: { $gt: new Date() } }).lean();
        if (saved) {
          const host = saved.players.find(p => String(p.user) === String(saved.host)) || saved.players[0];
          room = { io, code: roomCode, mode: 'private', status: 'waiting', chess: new Chess(), players: new Map(), hostId: String(saved.host), gameId: null, drawOffer: null, expiresAt:saved.expiresAt };
          for (const p of saved.players) { const id = String(p.user); room.players.set(id, { userId:id, username:p.username, color:id===room.hostId?'w':'b', socketId:null, ready:Boolean(p.ready) }); roomByUser.set(id,roomCode); }
          rooms.set(roomCode,room);
        }
      }
      if (room?.expiresAt && room.expiresAt <= new Date() && room.status==='waiting') { room.status='completed';cleanupRoom(room);await GameRoom.updateOne({roomCode},{$set:{status:'expired'}});return emitError(socket,'This room has expired.',callback); }
      if (!room || room.status !== 'waiting') return emitError(socket, 'Room not found or already started.', callback);
      if (room.players.has(userId)) { const p = room.players.get(userId); p.socketId = socket.id; socket.join(socketRoom(roomCode)); ack(callback, { ok: true, room: view(room) }); return; }
      if (roomByUser.has(userId)) return emitError(socket, 'You are already in a game room.', callback);
      if (room.players.size >= 2) return emitError(socket, 'This room is full.', callback);
      const user = await User.findById(userId).select('username');
      if (!user) return emitError(socket, 'Player account was not found.', callback);
      room.players.set(userId, { userId, username: user.username, color: 'b', socketId: socket.id, ready: false });
      roomByUser.set(userId, roomCode); socket.join(socketRoom(roomCode));
      await GameRoom.updateOne({ roomCode }, { $push: { players: { user: userId, username: user.username, ready: false } } });
      emitUpdate(room, 'chess:room:joined'); ack(callback, { ok: true, room: view(room) });
    }));

    socket.on('chess:room:ready', safe(async (_payload, callback) => {
      const room = rooms.get(roomByUser.get(userId));
      if (!room || room.status !== 'waiting' || !room.players.has(userId)) return emitError(socket, 'You are not in a waiting room.', callback);
      room.players.get(userId).ready = true;
      await GameRoom.updateOne({ roomCode: room.code, 'players.user': userId }, { $set: { 'players.$.ready': true } });
      await startGame(room); emitUpdate(room); ack(callback, { ok: true, room: view(room) });
    }));

    socket.on('chess:move', safe(async (payload = {}, callback) => {
      const room = rooms.get(roomByUser.get(userId));
      if (!room || room.status !== 'playing') return emitError(socket, 'There is no active game.', callback);
      const player = room.players.get(userId);
      if (!player || player.color !== room.chess.turn()) return emitError(socket, 'It is not your turn.', callback);
      if (!Number.isInteger(payload.ply) || payload.ply !== room.chess.history().length) return emitError(socket, 'This move is out of date. Sync the board and try again.', callback);
      let move;
      try { move = room.chess.move({ from: payload.from, to: payload.to, ...(payload.promotion ? { promotion: payload.promotion } : {}) }); }
      catch { return emitError(socket, 'That move is not legal.', callback); }
      if (!move) return emitError(socket, 'That move is not legal.', callback);
      await persistMove(room, move);
      if (room.chess.isGameOver()) {
        const result = room.chess.isCheckmate() ? (room.chess.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2';
        const winner = result === '1-0' ? [...room.players.values()].find(p => p.color === 'w')?.userId : result === '0-1' ? [...room.players.values()].find(p => p.color === 'b')?.userId : null;
        await finish(room, result, winner);
      } else emitUpdate(room, 'chess:move:accepted');
      ack(callback, { ok: true, room: view(room) });
    }));

    socket.on('chess:draw:offer', (_payload, callback) => {
      const room = rooms.get(roomByUser.get(userId));
      if (!room || room.status !== 'playing') return emitError(socket, 'There is no active game.', callback);
      room.drawOffer = userId;
      [...room.players.values()].filter(p => p.userId !== userId && p.socketId).forEach(p => io.to(p.socketId).emit('chess:draw:offered'));
      ack(callback, { ok: true });
    });
    socket.on('chess:draw:respond', safe(async ({ accept } = {}, callback) => {
      const room = rooms.get(roomByUser.get(userId));
      if (!room?.drawOffer || room.drawOffer === userId) return emitError(socket, 'There is no draw offer to respond to.', callback);
      if (accept) await finish(room, '1/2-1/2'); else { room.drawOffer = null; emitUpdate(room); }
      ack(callback, { ok: true });
    }));
    socket.on('chess:resign', safe(async (_payload, callback) => {
      const room = rooms.get(roomByUser.get(userId));
      if (!room || room.status !== 'playing') return emitError(socket, 'There is no active game.', callback);
      const player = room.players.get(userId);
      const winner = [...room.players.values()].find(p => p.userId !== userId)?.userId || null;
      await finish(room, player.color === 'w' ? '0-1' : '1-0', winner);
      ack(callback, { ok: true });
    }));

    socket.on('chess:queue:join', safe(async (payload = {}, callback) => {
      if (roomByUser.has(userId)) return emitError(socket, 'Leave your current game before matchmaking.', callback);
      const user = await User.findById(userId).select('username chessRating');
      if (!user) return emitError(socket, 'Player account was not found.', callback);
      const rating = user.chessRating ?? 1000;
      const candidates = [...quickQueue.values()].filter(entry => entry.userId !== userId && Date.now()-entry.joinedAt < 120000 && Math.abs(entry.rating-rating) <= Math.min(400, 100 + Math.floor((Date.now()-entry.joinedAt)/1000)*25));
      candidates.sort((a,b) => Math.abs(a.rating-rating)-Math.abs(b.rating-rating));
      if (!candidates.length) {
        quickQueue.set(userId, { userId, username: user.username, rating, socketId: socket.id, joinedAt: Date.now() });
        socket.emit('chess:queue:status', { status: 'searching', waitingSeconds: 0 }); ack(callback, { ok: true, status: 'searching' }); return;
      }
      const opponent = candidates[0]; quickQueue.delete(opponent.userId); quickQueue.delete(userId);
      const roomCode = `Q${code()}`;
      const room = { io, code: roomCode, mode: 'quick', status: 'waiting', chess: new Chess(), players: new Map(), hostId: opponent.userId, gameId: null, drawOffer: null };
      const white = Math.random() < .5 ? opponent : { userId, username: user.username, rating, socketId: socket.id };
      const black = white.userId === userId ? opponent : { userId, username: user.username, rating, socketId: socket.id };
      room.players.set(white.userId,{ ...white, color:'w', ready:true }); room.players.set(black.userId,{ ...black, color:'b', ready:true });
      rooms.set(roomCode,room); roomByUser.set(white.userId,roomCode); roomByUser.set(black.userId,roomCode);
      await startGame(room); ack(callback,{ ok:true,status:'matched',room:view(room) });
    }));
    socket.on('chess:queue:leave', (_payload, callback) => { quickQueue.delete(userId); ack(callback,{ ok:true,status:'cancelled' }); });

    socket.on('chess:reconnect', (_payload, callback) => {
      const room = rooms.get(roomByUser.get(userId));
      if (!room) return recoverActiveGame(io, socket, userId, callback);
      const player = room.players.get(userId); player.socketId = socket.id;
      const timer = disconnectTimers.get(userId); if (timer) clearTimeout(timer); disconnectTimers.delete(userId);
      socket.join(socketRoom(room.code));
      [...room.players.values()].filter(p => p.userId !== userId && p.socketId).forEach(p => io.to(p.socketId).emit('chess:player:reconnected',{ username:player.username }));
      ack(callback,{ ok:true, room:view(room) });
    });

    socket.on('disconnect', () => {
      const presence = onlinePlayers.get(userId);
      if (presence) { presence.sockets.delete(socket.id); if (!presence.sockets.size) onlinePlayers.delete(userId); }
      quickQueue.delete(userId);
      const room = rooms.get(roomByUser.get(userId));
      if (!room) return;
      const player = room.players.get(userId); if (player) player.socketId = null;
      emitUpdate(room,'chess:player:disconnected');
      if (disconnectTimers.has(userId)) clearTimeout(disconnectTimers.get(userId));
      const timer = setTimeout(() => { if (room.status === 'playing') { const winner = [...room.players.values()].find(p => p.userId !== userId)?.userId || null; finish(room, winner ? (room.players.get(userId)?.color === 'w' ? '0-1' : '1-0') : '1/2-1/2', winner, 'abandoned').catch(console.error); } cleanupRoom(room); }, 60000);
      disconnectTimers.set(userId,timer);
    });
  });
}

async function recoverActiveGame(io, socket, userId, callback) {
  const game = await Game.findOne({ 'players.user': userId, status: 'active', gameMode: { $in: ['private', 'quick', 'multiplayer'] } }).sort({ startedAt: -1 });
  if (!game?.roomCode) return ack(callback, { ok: false, error: 'No game is available to reconnect to.' });
  let room = rooms.get(game.roomCode);
  if (!room) {
    const chess = new Chess(game.initialFen);
    for (const move of game.moveHistory) chess.move({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) });
    room = { io, code: game.roomCode, mode: game.gameMode, status: 'playing', chess, players: new Map(), hostId: String(game.players[0]?.user), gameId: game.id, drawOffer: null };
    for (const p of game.players) { const id = String(p.user); room.players.set(id, { userId:id, username:p.username, color:p.color, socketId:null, ready:true }); roomByUser.set(id,game.roomCode); }
    rooms.set(game.roomCode, room);
  }
  const player = room.players.get(userId);
  if (!player) return ack(callback, { ok:false, error:'You are not a player in that game.' });
  player.socketId = socket.id; roomByUser.set(userId,room.code); socket.join(socketRoom(room.code));
  const timer=disconnectTimers.get(userId); if(timer) clearTimeout(timer); disconnectTimers.delete(userId);
  [...room.players.values()].filter(p=>p.userId!==userId&&p.socketId).forEach(p=>io.to(p.socketId).emit('chess:player:reconnected',{username:player.username}));
  ack(callback,{ok:true,room:view(room)});
}
