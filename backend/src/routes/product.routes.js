import { Router } from 'express';
import {
  deleteProduct,
  getProducts,
  getSimilarProducts,
  patchProduct,
  postProduct,
} from '../controllers/product.controller.js';
import { requireAuth, requirePin } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', getProducts);
router.get('/similar', getSimilarProducts);
router.post('/', postProduct);
router.patch('/:id', patchProduct);
router.delete('/:id', requirePin, deleteProduct);

export default router;
