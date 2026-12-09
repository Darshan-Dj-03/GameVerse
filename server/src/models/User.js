import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  firebaseUid: { type: String, required: true, unique: true, sparse: true },
  username: { type: String, required: true, trim: true, minlength: 3, maxlength: 24, unique: true, index: true },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true, index: true },
  avatar: { type: String, default: '' },
  chessRating: { type: Number, default: null, min: 0 },
  ratedGamesPlayed: { type: Number, default: 0, min: 0 },
  ratedWins: { type: Number, default: 0, min: 0 },
  ratedLosses: { type: Number, default: 0, min: 0 },
  ratedDraws: { type: Number, default: 0, min: 0 },
  gamesPlayed: { type: Number, default: 0, min: 0 },
  wins: { type: Number, default: 0, min: 0 },
  losses: { type: Number, default: 0, min: 0 },
  draws: { type: Number, default: 0, min: 0 },
}, { timestamps: true, toJSON: { transform(_doc, ret) { delete ret.passwordHash; delete ret.__v; return ret; } } });

export const User = mongoose.model('User', userSchema);
