import { parentPort, workerData } from 'node:worker_threads';
import { Chess } from 'chess.js';
import { getBotMove } from './chessBot.js';

try {
  const chess = new Chess(workerData.fen);
  const move = getBotMove(chess, workerData.difficulty);
  parentPort.postMessage(move);
} catch (error) {
  parentPort.postMessage({ error: error.message });
}
