import { chooseBotMove } from './botSearch.js';

export const BOT_DIFFICULTIES = {
  beginner: { depth: 1, blunderChance: 0.38, timeLimitMs: 300 },
  intermediate: { depth: 2, blunderChance: 0.12, timeLimitMs: 700 },
  advanced: { depth: 3, blunderChance: 0.02, timeLimitMs: 1400 },
  expert: { depth: 4, blunderChance: 0, timeLimitMs: 2200 },
};

export function getBotMove(chess, difficulty = 'intermediate') {
  return chooseBotMove(chess, BOT_DIFFICULTIES[difficulty] || BOT_DIFFICULTIES.intermediate);
}
