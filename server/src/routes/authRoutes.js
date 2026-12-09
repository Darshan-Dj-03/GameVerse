import { Router } from 'express';
import { syncFirebaseUser } from '../controllers/authController.js';
import { rateLimit } from 'express-rate-limit';

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { success: false, message: 'Too many sign-in attempts. Try again in a few minutes.' } });

router.post('/session', authLimiter, syncFirebaseUser);

export default router;
