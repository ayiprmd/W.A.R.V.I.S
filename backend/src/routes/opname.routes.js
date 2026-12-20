import { Router } from 'express';
import {
  getStockOpnames,
  postStockOpname,
} from '../controllers/opname.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', getStockOpnames);
router.post('/', postStockOpname);

export default router;
