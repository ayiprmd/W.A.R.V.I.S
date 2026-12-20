import { Router } from 'express';
import multer from 'multer';
import { postTranscribe, postTts } from '../controllers/voice.controller.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
  },
});

function handleAudioUpload(req, res, next) {
  upload.fields([
    { name: 'audio', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ])(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      return res.status(400).json({
        success: false,
        code: 'UPLOAD_ERROR',
        message:
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Ukuran file audio melebihi batas maksimal 10MB.'
            : `Gagal memproses upload audio: ${err.message}`,
      });
    }
    return next(err);
  });
}

router.use(requireAuth);

router.post('/transcribe', handleAudioUpload, postTranscribe);
router.post('/tts', postTts);

export default router;
