import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { botMove, gamesList, gameHistory, leaderboard, resignBotGame, saveKnightTourResult, startBotGame, undoBotMoves } from '../controllers/gameController.js';
import { getOnlinePlayers } from '../sockets/chessSocket.js';
import { rateLimit } from 'express-rate-limit';

const router = Router();
const botMoveLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false, message: { success: false, message: 'Too many bot moves. Pause briefly and try again.' } });
router.get('/', gamesList);
router.get('/leaderboard/:gameType', leaderboard);
router.get('/online', (_req, res) => res.json({ success: true, data: { players: getOnlinePlayers() } }));
router.use(authenticate);
router.get('/history', gameHistory);
router.post('/knights-tour/result', saveKnightTourResult);
router.post('/chess/bot', startBotGame);
router.post('/chess/bot/:id/move', botMoveLimiter, botMove);
router.post('/chess/bot/:id/resign', resignBotGame);
router.post('/chess/bot/:id/undo', undoBotMoves);
export default router;
