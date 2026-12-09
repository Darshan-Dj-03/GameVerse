import mongoose from 'mongoose';

const achievementSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  achievementType: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String, required: true },
  unlockedAt: { type: Date, default: Date.now },
});
achievementSchema.index({ userId: 1, achievementType: 1 }, { unique: true });
export const Achievement = mongoose.model('Achievement', achievementSchema);
