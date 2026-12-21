import { z } from 'zod';
import {
  synthesizeSpeechAudio,
  transcribeAudioBuffer,
} from '../services/voice.service.js';

const ttsBodySchema = z.object({
  text: z.string().trim().min(1, 'Teks suara wajib diisi.').max(2000),
  normalizeOnly: z.boolean().optional(),
});

export async function postTranscribe(req, res, next) {
  try {
    const file =
      req.file ||
      req.files?.audio?.[0] ||
      req.files?.file?.[0] ||
      null;

    const result = await transcribeAudioBuffer(req.store.id, file);
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function postTts(req, res, next) {
  try {
    const parsed = ttsBodySchema.parse(req.body || {});
    const result = await synthesizeSpeechAudio(req.store, parsed.text, {
      normalizeOnly: Boolean(parsed.normalizeOnly),
    });

    if (result.audioBuffer) {
      res.setHeader('Content-Type', result.contentType || 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(result.audioBuffer);
    }

    return res.status(200).json({
      fallback: 'webspeech',
      text: result.text,
      reason: result.reason,
    });
  } catch (err) {
    next(err);
  }
}
