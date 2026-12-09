import { verifyFirebaseIdToken } from '../config/firebaseAdmin.js';
import { User } from '../models/User.js';
import { Achievement } from '../models/Achievement.js';

const publicUser = (user) => ({ id: user.id, username: user.username, email: user.email, avatar: user.avatar, chessRating: user.chessRating, ratedGamesPlayed: user.ratedGamesPlayed || 0, gamesPlayed: user.gamesPlayed, wins: user.wins, losses: user.losses, draws: user.draws, createdAt: user.createdAt });

function usernameBase(name, email, uid) {
  const fromName = String(name || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20);
  const fromEmail = String(email || '').split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20);
  const base = fromName.length >= 3 ? fromName : fromEmail.length >= 3 ? fromEmail : `player_${uid.slice(0, 8)}`;
  return base.slice(0, 24);
}

async function createUniqueUsername(name, email, uid) {
  const base = usernameBase(name, email, uid);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const suffix = attempt === 0 ? '' : `_${uid.slice((attempt - 1) % 20, ((attempt - 1) % 20) + 4)}`;
    const candidate = `${base.slice(0, 24 - suffix.length)}${suffix}`;
    if (!await User.exists({ username: new RegExp(`^${candidate}$`, 'i') })) return candidate;
  }
  return `player_${uid.slice(0, 12)}`;
}

export async function syncFirebaseUser(req, res, next) {
  try {
    const { idToken } = req.body ?? {};
    if (typeof idToken !== 'string' || idToken.length > 8192) return res.status(400).json({ success: false, message: 'A valid Firebase sign-in token is required.' });
    const claims = await verifyFirebaseIdToken(idToken, true);
    if (claims.firebase?.sign_in_provider !== 'google.com' || !claims.email || claims.email_verified !== true) {
      return res.status(403).json({ success: false, message: 'Use a verified Google account to sign in.' });
    }
    const email = claims.email.trim().toLowerCase();
    let user = await User.findOne({ firebaseUid: claims.uid });
    if (!user) {
      user = await User.findOne({ email });
      if (user) {
        if (user.firebaseUid && user.firebaseUid !== claims.uid) return res.status(409).json({ success: false, message: 'This email is already linked to another Google account.' });
        user.firebaseUid = claims.uid;
        let changed = true;
        if (user.email !== email) user.email = email;
        if (!user.avatar && claims.picture) user.avatar = claims.picture;
        if (changed) await user.save();
      } else {
        const username = await createUniqueUsername(claims.name, email, claims.uid);
        user = await User.create({ firebaseUid: claims.uid, username, email, avatar: claims.picture || '' });
      }
    } else {
      let changed = false;
      if (user.email !== email) { user.email = email; changed = true; }
      if (!user.avatar && claims.picture) { user.avatar = claims.picture; changed = true; }
      if (changed) await user.save();
    }
    return res.json({ success: true, data: { user: publicUser(user) } });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ success: false, message: 'This Google account is already linked to another player.' });
    if (error?.code?.startsWith?.('auth/')) return res.status(401).json({ success: false, message: 'Your Google sign-in expired. Sign in again.' });
    return next(error);
  }
}

export async function getProfile(req, res, next) {
  try {
    const [user, achievements] = await Promise.all([User.findById(req.userId), Achievement.find({ userId: req.userId }).sort({ unlockedAt: -1 })]);
    if (!user) return res.status(404).json({ success: false, message: 'Player profile not found.' });
    return res.json({ success: true, data: { user: { ...publicUser(user), achievements } } });
  } catch (error) { return next(error); }
}

export async function updateProfile(req, res, next) {
  try {
    const changes = {};
    if (req.body?.username !== undefined) {
      if (typeof req.body.username !== 'string' || !/^[a-zA-Z0-9_]{3,24}$/.test(req.body.username.trim())) return res.status(400).json({ success: false, message: 'Username must be 3–24 characters using letters, numbers, or underscores.' });
      changes.username = req.body.username.trim();
    }
    if (req.body?.avatar !== undefined) {
      if (typeof req.body.avatar !== 'string' || (req.body.avatar && (!/^https:\/\//i.test(req.body.avatar) || req.body.avatar.length > 500))) return res.status(400).json({ success: false, message: 'Avatar must be a secure image URL under 500 characters.' });
      changes.avatar = req.body.avatar;
    }
    if (!Object.keys(changes).length) return res.status(400).json({ success: false, message: 'Provide a username or avatar to update.' });
    const user = await User.findByIdAndUpdate(req.userId, { $set: changes }, { new: true, runValidators: true });
    if (!user) return res.status(404).json({ success: false, message: 'Player profile not found.' });
    return res.json({ success: true, data: { user: publicUser(user) } });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ success: false, message: 'That username is already in use.' });
    return next(error);
  }
}
