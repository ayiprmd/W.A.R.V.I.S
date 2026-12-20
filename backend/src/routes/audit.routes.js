import { Router } from 'express';
import { getAgentLogs } from '../controllers/audit.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);
router.get('/', getAgentLogs);

export default router;
