import { Chess } from 'chess.js';
import { Game } from '../models/Game.js';
import { User } from '../models/User.js';
import { Achievement } from '../models/Achievement.js';
import { BOT_DIFFICULTIES } from '../games/chess/chessBot.js';
import { chooseBotMoveAsync } from '../games/chess/botService.js';
import { listGames } from '../games/registry.js';

const cleanGame = (game) => ({ id: game.id, gameType: game.gameType, gameMode: game.gameMode, players: game.players, status: game.status, currentTurn: game.currentTurn, currentFen: game.currentFen, moveHistory: game.moveHistory, pgn: game.pgn, result: game.result, winner: game.winner, startedAt: game.startedAt, endedAt: game.endedAt });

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

export async function leaderboard(req, res, next) {
  try {
    if (req.params.gameType !== 'chess') return res.status(404).json({ success: false, message: 'Rankings are not available for this game yet.' });
    const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 25));
    const allowedSort = { chessRating: { chessRating: -1, ratedWins: -1, createdAt: 1 }, wins: { ratedWins: -1, chessRating: -1, createdAt: 1 }, gamesPlayed: { ratedGamesPlayed: -1, chessRating: -1, createdAt: 1 } };
    const sort = allowedSort[req.query.sort] || allowedSort.chessRating;
    const filter = { ratedGamesPlayed: { $gt: 0 }, chessRating: { $ne: null } };
    const [players, total] = await Promise.all([User.find(filter).select('username avatar chessRating ratedGamesPlayed ratedWins ratedLosses ratedDraws').sort(sort).skip((page - 1) * limit).limit(limit), User.countDocuments(filter)]);
    return res.json({ success: true, data: { players: players.map((p, i) => ({ rank: (page - 1) * limit + i + 1, ...p.toJSON(), gamesPlayed:p.ratedGamesPlayed, wins:p.ratedWins, losses:p.ratedLosses, draws:p.ratedDraws, winRate: p.ratedGamesPlayed ? Math.round(p.ratedWins / p.ratedGamesPlayed * 100) : 0 })), page, pages: Math.ceil(total / limit), total } });
  } catch (error) { return next(error); }
}
