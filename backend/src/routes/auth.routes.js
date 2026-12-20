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

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/google', googleAuth);
router.post('/demo', demoLogin);
router.post('/complete-onboarding', requireAuthAllowIncomplete, completeOnboarding);
router.get('/me', requireAuthAllowIncomplete, getMe);

export default router;
