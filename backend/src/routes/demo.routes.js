import { Router } from 'express';
import { resetDemo } from '../controllers/auth.controller.js';
import { requireAuth, requirePin } from '../middlewares/auth.js';

const router = Router();

router.post('/reset', requireAuth, requirePin, resetDemo);

export default router;
