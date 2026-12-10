import mongoose from 'mongoose';

const gameRoomSchema = new mongoose.Schema({
  roomCode: { type: String, unique: true, index: true },
  host: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  players: [{ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, username: String, ready: { type: Boolean, default: false } }],
  gameType: { type: String, default: 'chess' },
  gameId: { type: String, default: null },
  status: { type: String, enum: ['waiting', 'playing', 'completed', 'expired'], default: 'waiting', index: true },
  isPrivate: { type: Boolean, default: true },
  settings: { type: mongoose.Schema.Types.Mixed, default: {} },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });

export const GameRoom = mongoose.model('GameRoom', gameRoomSchema);
