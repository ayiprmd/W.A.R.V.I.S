import { Router } from 'express';
import {
  getSettings,
  getWaSandbox,
  patchPin,
  patchStore,
  patchTts,
  patchWa,
} from '../controllers/settings.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', getSettings);
router.patch('/store', patchStore);
router.patch('/pin', patchPin);
router.patch('/wa', patchWa);
router.patch('/tts', patchTts);

export const waSandboxRouter = Router();
waSandboxRouter.use(requireAuth);
waSandboxRouter.get('/', getWaSandbox);

export default router;
