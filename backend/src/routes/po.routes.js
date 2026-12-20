import { Router } from 'express';
import {
  getPurchaseOrders,
  patchPurchaseOrder,
  postCancelPurchaseOrder,
  postDirectReceivePurchaseOrder,
  postPurchaseOrder,
  postReceivePurchaseOrder,
  postSendPurchaseOrder,
} from '../controllers/po.controller.js';
import { requireAuth, requirePin } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', getPurchaseOrders);
router.post('/direct-receive', postDirectReceivePurchaseOrder);
router.post('/', postPurchaseOrder);
router.patch('/:id', patchPurchaseOrder);
router.post('/:id/send', requirePin, postSendPurchaseOrder);
router.post('/:id/receive', postReceivePurchaseOrder);
router.post('/:id/cancel', postCancelPurchaseOrder);

export default router;
