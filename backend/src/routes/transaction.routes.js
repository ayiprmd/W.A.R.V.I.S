import { Router } from 'express';
import {
  getTransactions,
  patchCorrectTransaction,
  postCancelTransaction,
  postTransaction,
} from '../controllers/transaction.controller.js';
import { requireAuth, requirePin } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', getTransactions);
router.post('/', postTransaction);
router.patch('/:id/correct', patchCorrectTransaction);
router.post('/:id/cancel', requirePin, postCancelTransaction);

export default router;
