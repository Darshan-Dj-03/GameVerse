import { verifyFirebaseIdToken } from '../config/firebaseAdmin.js';
import { User } from '../models/User.js';

export async function authenticate(req, res, next) {
  const token = req.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return res.status(401).json({ success: false, message: 'Sign in to continue.' });
  try {
    const claims = await verifyFirebaseIdToken(token);
    const user = await User.findOne({ firebaseUid: claims.uid }).select('_id');
    if (!user) return res.status(401).json({ success: false, message: 'Complete Google sign-in before continuing.' });
    req.userId = user.id;
    req.firebaseUid = claims.uid;
    return next();
  } catch {
    return res.status(401).json({ success: false, message: 'Your Google session is invalid or expired. Sign in again.' });
  }
}
