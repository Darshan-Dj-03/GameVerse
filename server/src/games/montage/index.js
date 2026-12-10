import { registerGame } from '../registry.js';
import { createMontageMatch, submitAnswer, publicMatch } from './engine.js';

export const montage = {
  id: 'montage', name: 'Montage Memory',
  description: 'Remember the faces. Name each portrait new or repeated.',
  modes: ['bot', 'quick', 'private'], players: { min: 2, max: 2 },
  createState: createMontageMatch,
  validateMove: (state, answer) => submitAnswer(state, answer),
  getPublicState: publicMatch,
};

registerGame(montage);
