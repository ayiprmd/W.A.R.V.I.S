import { Router } from 'express';
import {
  getKasbon,
  patchCustomer,
  postKasbonPayment,
  postKasbonRemind,
} from '../controllers/kasbon.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', getKasbon);
router.post('/:customerId/payments', postKasbonPayment);
router.post('/:customerId/remind', postKasbonRemind);

export const customersRouter = Router();
customersRouter.use(requireAuth);
customersRouter.patch('/:id', patchCustomer);

export default router;
