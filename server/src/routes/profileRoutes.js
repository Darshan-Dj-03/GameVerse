import { Router } from 'express';
import { getProfile, updateProfile } from '../controllers/authController.js';
import { authenticate } from '../middleware/authenticate.js';

const router = Router();
router.get('/me', authenticate, getProfile);
router.patch('/me', authenticate, updateProfile);
export default router;
