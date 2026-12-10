export const MONTAGE_DIFFICULTIES = Object.freeze({
  beginner: Object.freeze({ label: 'Beginner', uniqueFaces: 10, repeats: 5, totalRounds: 15, displayMs: 3000, responseMs: 4000, summary: '10 faces · 5 repeats · relaxed pace' }),
  intermediate: Object.freeze({ label: 'Intermediate', uniqueFaces: 13, repeats: 10, totalRounds: 23, displayMs: 2000, responseMs: 3000, summary: '13 faces · 10 repeats · quick recognition' }),
  advanced: Object.freeze({ label: 'Advanced', uniqueFaces: 13, repeats: 13, totalRounds: 26, displayMs: 1000, responseMs: 2000, summary: '13 faces · 13 repeats · rapid-fire' }),
});

export const MONTAGE_ROUND_OPTIONS = Object.freeze({ beginner: [15], intermediate: [15, 19, 23], advanced: [18, 22, 26] });
