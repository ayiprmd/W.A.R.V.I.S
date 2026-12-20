import { Router } from 'express';
import { getReports } from '../controllers/report.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);
router.get('/', getReports);

export default router;
