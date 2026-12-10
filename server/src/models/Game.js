import mongoose from 'mongoose';

const gameSchema = new mongoose.Schema({
  gameType: { type: String, required: true, default: 'chess', index: true },
  gameMode: { type: String, enum: ['bot', 'solo', 'multiplayer', 'private', 'quick'], required: true },
  roomCode: { type: String, index: true, sparse: true },
  players: [{ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, color: { type: String, enum: ['w', 'b'] }, username: String }],
  status: { type: String, enum: ['active', 'completed', 'abandoned'], default: 'active', index: true },
  currentTurn: { type: String, enum: ['w', 'b'], default: 'w' },
  initialFen: { type: String, required: true },
  currentFen: { type: String, required: true },
  moveHistory: [{ from: String, to: String, san: String, promotion: String, captured: String, fen: String, at: { type: Date, default: Date.now } }],
  pgn: { type: String, default: '' },
  gameData: { type: mongoose.Schema.Types.Mixed, default: null },
  result: { type: String, enum: ['1-0', '0-1', '1/2-1/2', '*'], default: '*' },
  winner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  startedAt: { type: Date, default: Date.now },
  endedAt: { type: Date, default: null },
}, { timestamps: true });

gameSchema.index({ 'players.user': 1, startedAt: -1 });
export const Game = mongoose.model('Game', gameSchema);
