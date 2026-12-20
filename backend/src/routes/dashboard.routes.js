import { Router } from 'express';
import { getSummary } from '../controllers/dashboard.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);
router.get('/summary', getSummary);

export default router;
