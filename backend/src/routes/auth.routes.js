import { Router } from 'express';
import {
  completeOnboarding,
  demoLogin,
  getMe,
  googleAuth,
  login,
  register,
} from '../controllers/auth.controller.js';
import { requireAuthAllowIncomplete } from '../middlewares/auth.js';
import {
  antiBotHoneypot,
  authGeneralRateLimiter,
  loginRateLimiter,
  registerRateLimiter,
} from '../middlewares/rateLimit.js';

const router = Router();

router.post('/register', ...registerRateLimiter, antiBotHoneypot, register);
router.post('/login', ...loginRateLimiter, antiBotHoneypot, login);
router.post('/google', authGeneralRateLimiter, googleAuth);
router.post('/demo', authGeneralRateLimiter, demoLogin);
router.post(
  '/complete-onboarding',
  authGeneralRateLimiter,
  requireAuthAllowIncomplete,
  completeOnboarding,
);
router.get('/me', requireAuthAllowIncomplete, getMe);

export default router;
