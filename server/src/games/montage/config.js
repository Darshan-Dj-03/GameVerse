export const FACE_IDS = Object.freeze(Array.from({ length: 13 }, (_, index) => `face-${String(index + 1).padStart(2, '0')}`));

export const DIFFICULTIES = Object.freeze({
  beginner: Object.freeze({ id: 'beginner', label: 'Beginner', uniqueFaces: 10, repeats: 5, displayMs: 3000, responseMs: 4000, botCapacity: 5, recallChance: 0.66, falseAlarmChance: 0.025, botReactionMs: [850, 1650] }),
  intermediate: Object.freeze({ id: 'intermediate', label: 'Intermediate', uniqueFaces: 13, repeats: 10, displayMs: 2000, responseMs: 3000, botCapacity: 9, recallChance: 0.84, falseAlarmChance: 0.015, botReactionMs: [600, 1250] }),
  advanced: Object.freeze({ id: 'advanced', label: 'Advanced', uniqueFaces: 13, repeats: 13, displayMs: 1000, responseMs: 2000, botCapacity: 13, recallChance: 0.96, falseAlarmChance: 0.008, botReactionMs: [300, 800] }),
});

export const ANSWERS = Object.freeze(['new', 'repeated']);
export const POINTS_CORRECT = 100;
export const SPEED_BONUS = 25;
export const STREAK_STEP = 3;
export const STREAK_BONUS = 25;

export function configFor(difficulty, faceIds = FACE_IDS) {
  const preset = DIFFICULTIES[difficulty];
  if (!preset) throw new RangeError('Choose a valid Montage difficulty.');
  const uniqueFaces = Math.min(preset.uniqueFaces, faceIds.length);
  const repeats = Math.min(preset.repeats, uniqueFaces);
  return { ...preset, uniqueFaces, repeats, totalRounds: uniqueFaces + repeats };
}
