import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.get('/github', authLimiter, auth.startGithubLogin);
router.get('/github/callback', authLimiter, asyncHandler(auth.githubCallback));
router.get('/me', requireAuth, asyncHandler(auth.getMe));
router.post('/logout', auth.logout);

export default router;
