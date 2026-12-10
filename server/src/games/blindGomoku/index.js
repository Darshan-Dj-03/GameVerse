import { applyMove, createMatch, getPublicState } from './engine.js';
import { registerGame } from '../registry.js';

export const blindGomoku = {
  id: 'blind-gomoku', name: 'Blind Gomoku',
  description: 'Connect five by memory. The stones all look alike.',
  modes: ['bot', 'quick', 'private'], players: { min: 2, max: 2 },
  createState: createMatch,
  validateMove: (state, move) => applyMove(state, move),
  getPublicState,
};

registerGame(blindGomoku);
