import { Router } from 'express';
import {
  getPending,
  postApproveAction,
  postChat,
  postRejectAction,
} from '../controllers/agent.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);

router.post('/chat', postChat);
router.get('/pending', getPending);
router.post('/actions/:id/approve', postApproveAction);
router.post('/actions/:id/reject', postRejectAction);

export default router;
