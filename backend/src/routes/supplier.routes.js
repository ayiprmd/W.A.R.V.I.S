import { Router } from 'express';
import {
  deleteSupplier,
  getSuppliers,
  patchSupplier,
  postSupplier,
} from '../controllers/supplier.controller.js';
import { requireAuth, requirePin } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', getSuppliers);
router.post('/', postSupplier);
router.patch('/:id', patchSupplier);
router.delete('/:id', requirePin, deleteSupplier);

export default router;
