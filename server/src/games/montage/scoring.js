import { POINTS_CORRECT, SPEED_BONUS, STREAK_STEP, STREAK_BONUS } from './config.js';

export function createScoreState(player) {
  return { playerId: player.id, username: player.username, score: 0, correct: 0, incorrect: 0, missed: 0, answered: 0, totalReactionMs: 0, reactionCount: 0, currentStreak: 0, bestStreak: 0 };
}

export function scoreAnswer(state, { answer, expected, reactionMs }) {
  if (!answer) {
    state.missed++;
    state.currentStreak = 0;
    return { correct: false, missed: true, points: 0, speedBonus: 0, streakBonus: 0 };
  }
  state.answered++;
  if (Number.isFinite(reactionMs) && reactionMs >= 0) { state.totalReactionMs += reactionMs; state.reactionCount++; }
  const correct = answer === expected;
  if (!correct) { state.incorrect++; state.currentStreak = 0; return { correct: false, missed: false, points: 0, speedBonus: 0, streakBonus: 0 }; }
  state.correct++; state.currentStreak++; state.bestStreak = Math.max(state.bestStreak, state.currentStreak);
  const speedBonus = reactionMs <= 1000 ? SPEED_BONUS : 0;
  const streakBonus = state.currentStreak % STREAK_STEP === 0 ? STREAK_BONUS : 0;
  const points = POINTS_CORRECT + speedBonus + streakBonus;
  state.score += points;
  return { correct: true, missed: false, points, speedBonus, streakBonus };
}

export function summarizeScore(state, totalRounds) {
  const accuracy = totalRounds ? Math.round(state.correct / totalRounds * 100) : 0;
  return { ...state, accuracy, averageReactionMs: state.reactionCount ? Math.round(state.totalReactionMs / state.reactionCount) : null, totalRounds };
}

export function compareResults(a, b) {
  if (a.score !== b.score) return a.score > b.score ? 1 : -1;
  if (a.accuracy !== b.accuracy) return a.accuracy > b.accuracy ? 1 : -1;
  const reactionA = a.averageReactionMs ?? Infinity, reactionB = b.averageReactionMs ?? Infinity;
  if (reactionA !== reactionB) return reactionA < reactionB ? 1 : -1;
  return 0;
}
