import { Chess } from 'chess.js';
import { Game } from '../models/Game.js';
import { GameRoom } from '../models/GameRoom.js';
import { User } from '../models/User.js';
import { Achievement } from '../models/Achievement.js';
import { BOT_DIFFICULTIES } from '../games/chess/chessBot.js';
import { chooseBotMoveAsync } from '../games/chess/botService.js';
import { listGames } from '../games/registry.js';

const cleanGame = (game) => ({ id: game.id, gameType: game.gameType, gameMode: game.gameMode, gameData: game.gameData, players: game.players, status: game.status, currentTurn: game.currentTurn, currentFen: game.currentFen, moveHistory: game.moveHistory, pgn: game.pgn, result: game.result, winner: game.winner, startedAt: game.startedAt, endedAt: game.endedAt });

export async function gamesList(_req, res) { res.json({ success: true, data: { games: listGames() } }); }

export async function startBotGame(req, res, next) {
  try {
    const difficulty = BOT_DIFFICULTIES[req.body?.difficulty] ? req.body.difficulty : 'intermediate';
    const player = await User.findById(req.userId).select('username');
    if (!player) return res.status(404).json({ success: false, message: 'Player account was not found.' });
    const game = await Game.create({ gameMode: 'bot', players: [{ user: req.userId, username: player.username, color: 'w' }], initialFen: new Chess().fen(), currentFen: new Chess().fen() });
    return res.status(201).json({ success: true, data: { game: cleanGame(game), difficulty } });
  } catch (error) { return next(error); }
}

export async function undoBotMoves(req, res, next) {
  try {
    const game = await Game.findOne({ _id: req.params.id, gameMode: 'bot', status: 'active', currentTurn: 'w', 'players.user': req.userId });
    if (!game || game.moveHistory.length < 2) return res.status(409).json({ success: false, message: 'There are no completed bot turns to undo.' });
    const history = game.moveHistory.slice(0, -2);
    const chess = new Chess(game.initialFen);
    for (const item of history) chess.move({ from: item.from, to: item.to, ...(item.promotion ? { promotion: item.promotion } : {}) });
    game.moveHistory = history; game.currentFen = chess.fen(); game.currentTurn = chess.turn(); game.pgn = chess.pgn(); await game.save();
    return res.json({ success: true, data: { game: cleanGame(game) } });
  } catch (error) { return next(error); }
}

export async function botMove(req, res, next) {
  try {
    const game = await Game.findOne({ _id: req.params.id, gameMode: 'bot', status: 'active', 'players.user': req.userId });
    if (!game) return res.status(404).json({ success: false, message: 'Active bot game not found.' });
    const chess = new Chess(game.initialFen);
    for (const item of game.moveHistory) chess.move({ from: item.from, to: item.to, ...(item.promotion ? { promotion: item.promotion } : {}) });
    if (chess.turn() !== 'w') return res.status(409).json({ success: false, message: 'It is not your turn.' });
    if (!Number.isInteger(req.body?.ply) || req.body.ply !== game.moveHistory.length) return res.status(409).json({ success: false, message: 'This move is out of date. Refresh the board and try again.' });
    let humanMove;
    try { humanMove = chess.move({ from: req.body?.from, to: req.body?.to, ...(req.body?.promotion ? { promotion: req.body.promotion } : {}) }); }
    catch { humanMove = null; }
    if (!humanMove) return res.status(400).json({ success: false, message: 'That move is not legal.' });
    const moves = [{ from: humanMove.from, to: humanMove.to, san: humanMove.san, promotion: humanMove.promotion, captured: humanMove.captured, fen: chess.fen() }];
    let result = '*';
    let winner = null;
    const difficulty = BOT_DIFFICULTIES[req.body?.difficulty] ? req.body.difficulty : 'intermediate';
    if (chess.isGameOver()) {
      result = chess.isCheckmate() ? '1-0' : '1/2-1/2';
      winner = result === '1-0' ? req.userId : null;
    } else {
      const reply = await chooseBotMoveAsync(chess, difficulty);
      if (reply) {
        const botMove = chess.move(reply);
        moves.push({ from: botMove.from, to: botMove.to, san: botMove.san, promotion: botMove.promotion, captured: botMove.captured, fen: chess.fen() });
      }
      if (chess.isGameOver()) {
        result = chess.isCheckmate() ? '0-1' : '1/2-1/2';
        winner = null;
      }
    }
    const update = { $set: { currentFen: chess.fen(), currentTurn: chess.turn(), pgn: chess.pgn() }, $push: { moveHistory: { $each: moves.map(move => ({ ...move, at: new Date() })) } } };
    if (result !== '*') { update.$set.status = 'completed'; update.$set.result = result; update.$set.winner = winner; update.$set.endedAt = new Date(); }
    const saved = await Game.updateOne({ _id: game.id, currentFen: game.currentFen, status: 'active' }, update);
    if (!saved.modifiedCount) return res.status(409).json({ success: false, message: 'This game has changed. Refresh and try again.' });
    Object.assign(game, { currentFen: chess.fen(), currentTurn: chess.turn(), pgn: chess.pgn(), moveHistory: [...game.moveHistory, ...moves], status: result !== '*' ? 'completed' : 'active', result, winner, endedAt: result !== '*' ? new Date() : null });
    if (result !== '*') await User.updateOne({ _id: req.userId }, { $inc: { gamesPlayed: 1, wins: result === '1-0' ? 1 : 0, losses: result === '0-1' ? 1 : 0, draws: result === '1/2-1/2' ? 1 : 0 } });
    if (result !== '*') {
      const updatedUser = await User.findById(req.userId).select('gamesPlayed wins');
      const earned = [{ type: 'first_match', title: 'First Match', description: 'Complete your first chess game.' }];
      if (result === '1-0') earned.push({ type: 'first_win', title: 'First Victory', description: 'Win your first chess game.' });
      if (updatedUser?.gamesPlayed >= 10) earned.push({ type: 'ten_matches', title: 'Regular', description: 'Complete ten chess games.' });
      if (updatedUser?.wins >= 10) earned.push({ type: 'ten_wins', title: 'Tactician', description: 'Win ten chess games.' });
      await Promise.all(earned.map(a => Achievement.updateOne({ userId: req.userId, achievementType: a.type }, { $setOnInsert: { title: a.title, description: a.description } }, { upsert: true })));
    }
    return res.json({ success: true, data: { game: cleanGame(game), moves, gameOver: result !== '*', result } });
  } catch (error) { return next(error); }
}

export async function resignBotGame(req, res, next) {
  try {
    const game = await Game.findOne({ _id: req.params.id, gameMode: 'bot', status: 'active', 'players.user': req.userId });
    if (!game) return res.status(404).json({ success: false, message: 'Active bot game not found.' });
    game.status = 'completed'; game.result = '0-1'; game.endedAt = new Date(); await game.save();
    await User.updateOne({ _id: req.userId }, { $inc: { gamesPlayed: 1, losses: 1 } });
    return res.json({ success: true, data: { game: cleanGame(game) } });
  } catch (error) { return next(error); }
}

export async function gameHistory(req, res, next) {
  try {
    const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 10));
    const filter = { 'players.user': req.userId, status: { $in: ['completed', 'abandoned'] } };
    const [games, total] = await Promise.all([Game.find(filter).sort({ endedAt: -1 }).skip((page - 1) * limit).limit(limit), Game.countDocuments(filter)]);
    return res.json({ success: true, data: { games: games.map(cleanGame), page, pages: Math.ceil(total / limit), total } });
  } catch (error) { return next(error); }
}

export async function multiplayerRoomState(req, res, next) {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const savedRoom = await GameRoom.findOne({ roomCode: code, 'players.user': req.userId }).lean();
    if (!savedRoom) return res.status(404).json({ success: false, message: 'That multiplayer room is unavailable.' });
    if (savedRoom.gameType === 'chess-queue' && savedRoom.status === 'waiting') return res.json({ success: true, data: { status: 'searching', queueCode: code } });
    const matchCode = savedRoom.gameType === 'chess-queue' ? savedRoom.settings?.matchRoomCode : code;
    if (!matchCode || !savedRoom.gameId) return res.json({ success: true, data: { status: savedRoom.gameType === 'chess-queue' ? 'matching' : savedRoom.status, code, players: savedRoom.players.map(player => ({ id: String(player.user), username: player.username })) } });
    const game = await Game.findOne({ _id: savedRoom.gameId, roomCode: matchCode, 'players.user': req.userId }).lean();
    if (!game) return res.status(404).json({ success: false, message: 'The multiplayer match is not available.' });
    const chess = new Chess(game.currentFen);
    const room = { code: matchCode, mode: game.gameMode, status: game.status === 'active' ? 'playing' : game.status, fen: game.currentFen, pgn: game.pgn, turn: game.currentTurn, moves: game.moveHistory.map((move, index) => ({ ...move, color: index % 2 === 0 ? 'w' : 'b' })), players: game.players.map(player => ({ id: String(player.user), username: player.username, color: player.color, connected: true })), check: chess.isCheck(), gameOver: game.status !== 'active', result: game.result === '*' ? null : game.result, countdownUntil: game.gameData?.countdownUntil ? new Date(game.gameData.countdownUntil).getTime() : null };
    return res.json({ success: true, data: { status: game.status, room } });
  } catch (error) { return next(error); }
}

export async function saveKnightTourResult(req, res, next) {
  try {
    const { difficulty, boardSize, completionTime, totalMoves, hintsUsed, score, path, targetSquares, completed } = req.body || {};
    const requirements = { beginner: { size: 4, visits: 8 }, intermediate: { size: 5, visits: 25 }, advanced: { size: 6, visits: 36 } };
    const config = requirements[difficulty];
    if (!config || typeof completed !== 'boolean' || boardSize !== config.size || !Array.isArray(path) || path.length < 1 || path.length > boardSize * boardSize || !path.every(square => Number.isInteger(square) && square >= 0 && square < boardSize * boardSize) || new Set(path).size !== path.length || path.length - 1 !== totalMoves || !Number.isFinite(completionTime) || completionTime < 0 || !Number.isInteger(hintsUsed) || hintsUsed < 0 || !Number.isFinite(score) || score < 0 || (difficulty === 'beginner' && (!Array.isArray(targetSquares) || targetSquares.length !== config.visits || new Set(targetSquares).size !== config.visits || !targetSquares.every(square => Number.isInteger(square) && square >= 0 && square < boardSize * boardSize)))) {
      return res.status(400).json({ success: false, message: 'The tour result is invalid.' });
    }
    for (let i = 1; i < path.length; i++) {
      const rowA = Math.floor(path[i - 1] / boardSize), colA = path[i - 1] % boardSize;
      const rowB = Math.floor(path[i] / boardSize), colB = path[i] % boardSize;
      if (!((Math.abs(rowA - rowB) === 1 && Math.abs(colA - colB) === 2) || (Math.abs(rowA - rowB) === 2 && Math.abs(colA - colB) === 1))) return res.status(400).json({ success: false, message: 'The tour contains an illegal knight move.' });
    }
    const objectiveComplete = difficulty === 'beginner'
      ? targetSquares.every(square => path.includes(square))
      : path.length === config.visits;
    if (completed !== objectiveComplete) return res.status(400).json({ success: false, message: 'The tour result does not match its path.' });
    const player = await User.findById(req.userId).select('username');
    if (!player) return res.status(404).json({ success: false, message: 'Player account was not found.' });
    const fen = new Chess().fen();
    const game = await Game.create({ gameType: 'knights-tour', gameMode: 'solo', players: [{ user: req.userId, username: player.username, color: 'w' }], status: completed ? 'completed' : 'abandoned', initialFen: fen, currentFen: fen, result: completed ? '1-0' : '0-1', winner: completed ? req.userId : null, endedAt: new Date(), gameData: { difficulty, boardSize, completed, completionTime, totalMoves, hintsUsed, score, path, targetSquares: difficulty === 'beginner' ? targetSquares : [] } });
    return res.status(201).json({ success: true, data: { game: cleanGame(game) } });
  } catch (error) { return next(error); }
}

export async function leaderboard(req, res, next) {
  try {
    const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 25));
    if (req.params.gameType === 'knights-tour') {
      const difficulty = req.query.difficulty || 'beginner';
      if (!['beginner', 'intermediate', 'advanced'].includes(difficulty)) return res.status(400).json({ success: false, message: 'Choose a valid Knight’s Tour difficulty.' });
      const results = await Game.aggregate([
        { $match: { gameType: 'knights-tour', status: 'completed', result: '1-0', 'gameData.completed': true, 'gameData.difficulty': difficulty } },
        { $unwind: '$players' },
        { $match: { 'players.user': { $ne: null } } },
        { $group: { _id: '$players.user', username: { $first: '$players.username' }, wins: { $sum: 1 } } },
        { $sort: { wins: -1, username: 1, _id: 1 } },
        { $facet: {
          players: [
            { $skip: (page - 1) * limit }, { $limit: limit },
            { $lookup: { from: User.collection.name, localField: '_id', foreignField: '_id', as: 'profile' } },
            { $set: { avatar: { $arrayElemAt: ['$profile.avatar', 0] } } },
            { $project: { username: 1, wins: 1, avatar: 1 } },
          ],
          metadata: [{ $count: 'total' }],
        } },
      ]);
      const rows = results[0]?.players || [];
      const total = results[0]?.metadata?.[0]?.total || 0;
      return res.json({ success: true, data: { players: rows.map((player, index) => ({ id: String(player._id), username: player.username || 'Player', avatar: player.avatar || null, wins: player.wins, rank: (page - 1) * limit + index + 1 })), difficulty, page, pages: Math.ceil(total / limit), total } });
    }
    if (req.params.gameType === 'montage') {
      const difficulty = req.query.difficulty || 'beginner';
      if (!['beginner', 'intermediate', 'advanced'].includes(difficulty)) return res.status(400).json({ success: false, message: 'Choose a valid Montage difficulty.' });
      const results = await Game.aggregate([
        { $match: { gameType: 'montage', status: 'completed', 'gameData.difficulty': difficulty } },
        { $unwind: '$players' },
        { $match: { 'players.user': { $ne: null } } },
        { $group: { _id: '$players.user', username: { $first: '$players.username' }, matches: { $sum: 1 }, wins: { $sum: { $cond: [{ $eq: ['$players.user', '$winner'] }, 1, 0] } } } },
        { $sort: { wins: -1, matches: -1, username: 1, _id: 1 } },
        { $facet: {
          players: [
            { $skip: (page - 1) * limit }, { $limit: limit },
            { $lookup: { from: User.collection.name, localField: '_id', foreignField: '_id', as: 'profile' } },
            { $set: { avatar: { $arrayElemAt: ['$profile.avatar', 0] } } },
            { $project: { username: 1, matches: 1, wins: 1, avatar: 1 } },
          ],
          metadata: [{ $count: 'total' }],
        } },
      ]);
      const rows = results[0]?.players || [], total = results[0]?.metadata?.[0]?.total || 0;
      return res.json({ success: true, data: { players: rows.map((player, index) => ({ id: String(player._id), username: player.username || 'Player', avatar: player.avatar || null, wins: player.wins, matches: player.matches, winRate: player.matches ? Math.round(player.wins / player.matches * 100) : 0, rank: (page - 1) * limit + index + 1 })), difficulty, page, pages: Math.ceil(total / limit), total } });
    }
    if (req.params.gameType === 'blind-gomoku') {
      const boardSize = Number.parseInt(req.query.boardSize, 10) || 13;
      if (![9, 13, 15].includes(boardSize)) return res.status(400).json({ success: false, message: 'Choose a supported Blind Gomoku board size.' });
      const results = await Game.aggregate([
        { $match: { gameType: 'blind-gomoku', status: 'completed', result: { $in: ['1-0', '0-1'] }, winner: { $ne: null }, 'gameData.status': 'completed', 'gameData.boardSize': boardSize } },
        { $unwind: '$players' },
        { $match: { $expr: { $eq: ['$players.user', '$winner'] } } },
        { $group: { _id: '$players.user', username: { $first: '$players.username' }, wins: { $sum: 1 } } },
        { $sort: { wins: -1, username: 1, _id: 1 } },
        { $facet: {
          players: [
            { $skip: (page - 1) * limit }, { $limit: limit },
            { $lookup: { from: User.collection.name, localField: '_id', foreignField: '_id', as: 'profile' } },
            { $set: { avatar: { $arrayElemAt: ['$profile.avatar', 0] } } },
            { $project: { username: 1, wins: 1, avatar: 1 } },
          ],
          metadata: [{ $count: 'total' }],
        } },
      ]);
      const rows = results[0]?.players || [], total = results[0]?.metadata?.[0]?.total || 0;
      return res.json({ success: true, data: { players: rows.map((player, index) => ({ id: String(player._id), username: player.username || 'Player', avatar: player.avatar || null, wins: player.wins, rank: (page - 1) * limit + index + 1 })), boardSize, page, pages: Math.ceil(total / limit), total } });
    }
    if (req.params.gameType !== 'chess') return res.status(404).json({ success: false, message: 'Rankings are not available for this game yet.' });
    const allowedSort = { chessRating: { chessRating: -1, ratedWins: -1, createdAt: 1 }, wins: { ratedWins: -1, chessRating: -1, createdAt: 1 }, gamesPlayed: { ratedGamesPlayed: -1, chessRating: -1, createdAt: 1 } };
    const sort = allowedSort[req.query.sort] || allowedSort.chessRating;
    const filter = { ratedGamesPlayed: { $gt: 0 }, chessRating: { $ne: null } };
    const [players, total] = await Promise.all([User.find(filter).select('username avatar chessRating ratedGamesPlayed ratedWins ratedLosses ratedDraws').sort(sort).skip((page - 1) * limit).limit(limit), User.countDocuments(filter)]);
    return res.json({ success: true, data: { players: players.map((p, i) => ({ rank: (page - 1) * limit + i + 1, ...p.toJSON(), gamesPlayed:p.ratedGamesPlayed, wins:p.ratedWins, losses:p.ratedLosses, draws:p.ratedDraws, winRate: p.ratedGamesPlayed ? Math.round(p.ratedWins / p.ratedGamesPlayed * 100) : 0 })), page, pages: Math.ceil(total / limit), total } });
  } catch (error) { return next(error); }
}
