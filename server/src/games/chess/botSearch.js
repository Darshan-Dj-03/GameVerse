import { evaluatePosition } from './botEvaluation.js';

function orderedMoves(chess) {
  return chess.moves({ verbose: true }).sort((a, b) => (b.captured ? 10 : 0) + (b.promotion ? 8 : 0) - ((a.captured ? 10 : 0) + (a.promotion ? 8 : 0)));
}

function search(chess, depth, alpha, beta, maximizing, perspective, deadline) {
  if (depth === 0 || chess.isGameOver() || Date.now() >= deadline) return evaluatePosition(chess, perspective);
  const moves = orderedMoves(chess);
  if (!moves.length) return evaluatePosition(chess, perspective);
  let best = maximizing ? -Infinity : Infinity;
  for (const move of moves) {
    chess.move(move);
    const value = search(chess, depth - 1, alpha, beta, !maximizing, perspective, deadline);
    chess.undo();
    if (maximizing) { best = Math.max(best, value); alpha = Math.max(alpha, best); }
    else { best = Math.min(best, value); beta = Math.min(beta, best); }
    if (beta <= alpha || Date.now() >= deadline) break;
  }
  return best;
}

export function chooseBotMove(chess, { depth = 2, blunderChance = 0, timeLimitMs = 1200 } = {}) {
  const moves = chess.moves({ verbose: true });
  if (!moves.length) return null;
  if (Math.random() < blunderChance) return moves[Math.floor(Math.random() * moves.length)];
  const perspective = chess.turn();
  const deadline = Date.now() + timeLimitMs;
  let bestMove = moves[0];
  let bestScore = -Infinity;
  const sorted = orderedMoves(chess);
  for (const move of sorted) {
    chess.move(move);
    const score = search(chess, depth - 1, -Infinity, Infinity, false, perspective, deadline);
    chess.undo();
    if (score > bestScore) { bestScore = score; bestMove = move; }
    if (Date.now() >= deadline) break;
  }
  return bestMove;
}
