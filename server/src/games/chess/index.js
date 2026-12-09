import { Chess } from 'chess.js';
import { registerGame } from '../registry.js';

export const chessGame = {
  id: 'chess', name: 'Chess', description: 'Classic strategy, played your way.',
  modes: ['bot', 'multiplayer', 'private', 'quick'], players: { min: 2, max: 2 },
  createState: (fen) => new Chess(fen),
  validateMove: (state, move) => state.move(move),
  getStatus: (state) => ({ fen: state.fen(), turn: state.turn(), pgn: state.pgn(), moves: state.history({ verbose: true }), gameOver: state.isGameOver(), check: state.isCheck(), checkmate: state.isCheckmate(), draw: state.isDraw(), stalemate: state.isStalemate() }),
};
registerGame(chessGame);
