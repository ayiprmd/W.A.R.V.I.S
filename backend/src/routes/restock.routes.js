import { Router } from 'express';
import { getRecommendations } from '../controllers/restock.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);
router.get('/recommendations', getRecommendations);

export default router;
