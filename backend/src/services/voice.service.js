import { and, asc, eq } from 'drizzle-orm';
import Groq, { toFile } from 'groq-sdk';
import { db } from '../db/index.js';
import { products } from '../db/schema.js';
import { isApiKeyMissingOrPlaceholder } from '../ai/model.js';
import { createHttpError } from '../utils/serializers.js';
import { normalizeTextForIndonesianTTS } from '../utils/tts-normalizer.js';

const DEFAULT_ELEVENLABS_VOICE_ID = '21m00Tcm4TlvDq8ikWAM'; // Rachel fallback
const DEFAULT_ELEVENLABS_MODEL = 'eleven_flash_v2_5';
const LANGUAGE_CODE_SUPPORTED_MODELS = new Set([
  'eleven_flash_v2_5',
  'eleven_turbo_v2_5',
]);
const MAX_TTS_CHARS = 650;
const MAX_WHISPER_PROMPT_CHARS = 800;
const WHISPER_FORMAT_SUFFIX =
  ' Contoh format: harga jual Rp5.000, modal Rp4.000. Stok awal 5 pcs, 7 pcs, 10 pcs.';
const NEW_STORE_FALLBACK_TERMS = [
  'Aqua kecil',
  'Aqua sedang',
  'Aqua besar',
  'Indomie',
  'Pocari Sweat',
];

let cachedGroqClient = null;
let cachedGroqKey = '';

function getGroqClient() {
  const apiKey = String(process.env.GROQ_API_KEY || '').trim();
  if (isApiKeyMissingOrPlaceholder(apiKey)) {
    throw createHttpError(
      503,
      'AI_NOT_CONFIGURED',
      'GROQ_API_KEY belum dikonfigurasi untuk layanan transkripsi suara (Whisper).',
    );
  }
  if (!cachedGroqClient || cachedGroqKey !== apiKey) {
    cachedGroqClient = new Groq({ apiKey });
    cachedGroqKey = apiKey;
  }
  return cachedGroqClient;
}

function inferAudioFilename(file) {
  if (file.originalname && /\.(webm|mp3|mp4|m4a|wav|ogg|flac|mpeg)$/i.test(file.originalname)) {
    return file.originalname;
  }
  const mime = String(file.mimetype || '').toLowerCase();
  if (mime.includes('mp4') || mime.includes('m4a')) return 'audio.m4a';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'audio.mp3';
  if (mime.includes('wav')) return 'audio.wav';
  if (mime.includes('ogg')) return 'audio.ogg';
  if (mime.includes('flac')) return 'audio.flac';
  return 'audio.webm';
}

function truncateForSpeech(normalizedText) {
  const cleaned = String(normalizedText || '').trim();
  if (cleaned.length <= MAX_TTS_CHARS) return cleaned;

  const sliced = cleaned.slice(0, MAX_TTS_CHARS);
  const lastBreak = Math.max(
    sliced.lastIndexOf('. '),
    sliced.lastIndexOf(', '),
    sliced.lastIndexOf(' '),
  );
  const safeSlice = lastBreak > MAX_TTS_CHARS * 0.6 ? sliced.slice(0, lastBreak) : sliced;
  return `${safeSlice.trim()}...`;
}

async function requestElevenLabsAudio({ voiceId, apiKey, payload }) {
  return fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    },
  );
}

async function buildStoreVocabularyPrompt(storeId) {
  try {
    const rows = await db
      .select({
        name: products.name,
        aliases: products.aliases,
      })
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.isActive, true)))
      .orderBy(asc(products.name))
      .limit(60);

    const terms = ['warung', 'kasbon', 'opname', 'restock', 'laku', 'tunai', 'batal'];
    const seen = new Set(terms.map((t) => t.toLowerCase()));

    for (const row of rows) {
      const name = String(row.name || '').trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        terms.push(name);
      }
      if (Array.isArray(row.aliases)) {
        for (const alias of row.aliases) {
          const clean = String(alias || '').trim();
          if (clean && !seen.has(clean.toLowerCase())) {
            seen.add(clean.toLowerCase());
            terms.push(clean);
          }
        }
      }
    }

    if (rows.length === 0) {
      for (const fallbackTerm of NEW_STORE_FALLBACK_TERMS) {
        if (!seen.has(fallbackTerm.toLowerCase())) {
          seen.add(fallbackTerm.toLowerCase());
          terms.push(fallbackTerm);
        }
      }
    }

    // Sisakan ruang di akhir untuk WHISPER_FORMAT_SUFFIX agar contoh harga vs jumlah stok
    // selalu berada dalam jendela ~224 token terakhir yang diproses Whisper.
    const vocabBudget = Math.max(
      120,
      MAX_WHISPER_PROMPT_CHARS - WHISPER_FORMAT_SUFFIX.length,
    );
    let prompt = 'Warung sembako Indonesia: ';
    for (const term of terms) {
      const next = `${prompt}${term}, `;
      if (next.length > vocabBudget) break;
      prompt = next;
    }
    return `${prompt.replace(/,\s*$/, '.')}${WHISPER_FORMAT_SUFFIX}`;
  } catch (err) {
    console.warn('Gagal menyusun vocabulary prompt Whisper:', err.message);
    return `Warung sembako Indonesia: catat penjualan, kasbon, stok opname, restock, tunai.${WHISPER_FORMAT_SUFFIX}`;
  }
}

export async function transcribeAudioBuffer(storeId, file) {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw createHttpError(
      400,
      'AUDIO_REQUIRED',
      'File audio wajib dikirim dengan field "audio" atau "file".',
    );
  }

  const groq = getGroqClient();
  const prompt = await buildStoreVocabularyPrompt(storeId);
  const filename = inferAudioFilename(file);
  const mimeType = file.mimetype || 'audio/webm';
  const startedAt = Date.now();

  try {
    const uploadable = await toFile(file.buffer, filename, { type: mimeType });
    const transcription = await groq.audio.transcriptions.create({
      file: uploadable,
      model: 'whisper-large-v3-turbo',
      language: 'id',
      prompt,
      response_format: 'json',
    });

    const text = String(transcription?.text || '').trim();
    const durationMs = Date.now() - startedAt;

    return {
      text,
      transcript: text,
      durationMs,
    };
  } catch (err) {
    if (err.status === 503 && err.code === 'AI_NOT_CONFIGURED') throw err;
    console.error('Groq Whisper STT gagal:', err?.message || err);
    throw createHttpError(
      502,
      'STT_FAILED',
      'Gagal mengubah suara menjadi teks. Silakan ulangi atau ketik perintah.',
    );
  }
}

/**
 * Mengubah teks balasan menjadi audio ElevenLabs (audio/mpeg),
 * atau mengembalikan fallback 'webspeech' secara aman tanpa crash/500.
 */
export async function synthesizeSpeechAudio(
  store,
  rawText,
  { normalizeOnly = false } = {},
) {
  if (!String(rawText || '').trim()) {
    throw createHttpError(400, 'TEXT_REQUIRED', 'Teks suara tidak boleh kosong.');
  }

  const normalizedText = normalizeTextForIndonesianTTS(rawText);
  const text = truncateForSpeech(normalizedText);
  if (!text) {
    return {
      fallback: 'webspeech',
      text: '',
      reason: 'empty_after_normalization',
    };
  }

  if (normalizeOnly) {
    return {
      fallback: 'webspeech',
      text,
      reason: 'normalize_only',
    };
  }

  const ttsProvider = String(store?.ttsProvider || 'elevenlabs').toLowerCase();
  const ttsAutoPlay = store?.ttsAutoPlay !== false;

  if (ttsProvider === 'webspeech' || ttsProvider === 'browser') {
    return {
      fallback: 'webspeech',
      text,
      reason: 'store_preference',
    };
  }

  if (!ttsAutoPlay) {
    return {
      fallback: 'webspeech',
      text,
      reason: 'autoplay_disabled',
    };
  }

  const apiKey = String(process.env.ELEVENLABS_API_KEY || '').trim();
  if (isApiKeyMissingOrPlaceholder(apiKey)) {
    return {
      fallback: 'webspeech',
      text,
      reason: 'elevenlabs_not_configured',
    };
  }

  const voiceIdRaw = String(process.env.ELEVENLABS_VOICE_ID || '').trim();
  const voiceId = isApiKeyMissingOrPlaceholder(voiceIdRaw)
    ? DEFAULT_ELEVENLABS_VOICE_ID
    : voiceIdRaw;
  const modelIdRaw = String(process.env.ELEVENLABS_MODEL_ID || '').trim();
  const modelId = isApiKeyMissingOrPlaceholder(modelIdRaw)
    ? DEFAULT_ELEVENLABS_MODEL
    : modelIdRaw;
  const shouldSendLanguageCode = LANGUAGE_CODE_SUPPORTED_MODELS.has(
    modelId.toLowerCase(),
  );

  const basePayload = {
    text,
    model_id: modelId,
    voice_settings: {
      stability: 0.5,
      similarity_boost: 0.75,
    },
  };

  try {
    let response = await requestElevenLabsAudio({
      voiceId,
      apiKey,
      payload: shouldSendLanguageCode
        ? { ...basePayload, language_code: 'id' }
        : basePayload,
    });

    if (!response.ok) {
      let errDetail = await response.text().catch(() => '');
      const isLanguageCodeError =
        shouldSendLanguageCode &&
        (response.status === 400 || response.status === 422) &&
        /language_code|language/i.test(errDetail);

      if (isLanguageCodeError) {
        console.warn(
          `ElevenLabs menolak language_code untuk model "${modelId}" (HTTP ${response.status}), retry sekali tanpa language_code.`,
        );
        response = await requestElevenLabsAudio({
          voiceId,
          apiKey,
          payload: basePayload,
        });
        if (!response.ok) {
          errDetail = await response.text().catch(() => '');
        }
      }

      if (!response.ok) {
        console.warn(
          `ElevenLabs TTS fallback ke webspeech (HTTP ${response.status}): ${errDetail.slice(0, 180)}`,
        );
        return {
          fallback: 'webspeech',
          text,
          reason: `elevenlabs_http_${response.status}`,
        };
      }
    }

    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);
    if (audioBuffer.length === 0) {
      return {
        fallback: 'webspeech',
        text,
        reason: 'elevenlabs_empty_audio',
      };
    }

    return {
      audioBuffer,
      contentType: 'audio/mpeg',
    };
  } catch (err) {
    console.warn('ElevenLabs TTS gagal, fallback ke webspeech:', err?.message || err);
    return {
      fallback: 'webspeech',
      text,
      reason: 'elevenlabs_error',
    };
  }
}
