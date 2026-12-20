import { createDeepSeek } from '@ai-sdk/deepseek';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createHttpError } from '../utils/serializers.js';

const PLACEHOLDER_EXACT = new Set([
  'xxxx',
  'sk-xxxx',
  'gsk_xxxx',
  'your-api-key',
  'your_api_key',
  'changeme',
  'change_me',
]);

export function isApiKeyMissingOrPlaceholder(rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return true;
  const lower = value.toLowerCase();
  if (PLACEHOLDER_EXACT.has(lower)) return true;
  if (
    lower.startsWith('your_') ||
    lower.startsWith('dummy') ||
    lower.startsWith('ganti_') ||
    lower.includes('xxxx')
  ) {
    return true;
  }
  return false;
}

export function getActiveAiConfig() {
  const provider = String(process.env.AI_PROVIDER || 'groq')
    .trim()
    .toLowerCase();

  if (provider === 'groq') {
    const apiKey = String(process.env.GROQ_API_KEY || '').trim();
    const modelName = String(
      process.env.GROQ_CHAT_MODEL || 'openai/gpt-oss-120b',
    ).trim();
    return {
      provider: 'groq',
      modelName,
      apiKey,
      envVar: 'GROQ_API_KEY',
      configured: !isApiKeyMissingOrPlaceholder(apiKey),
    };
  }

  if (provider === 'google') {
    const apiKey = String(process.env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim();
    const modelName = String(
      process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    ).trim();
    return {
      provider: 'google',
      modelName,
      apiKey,
      envVar: 'GOOGLE_GENERATIVE_AI_API_KEY',
      configured: !isApiKeyMissingOrPlaceholder(apiKey),
    };
  }

  if (provider === 'deepseek') {
    const apiKey = String(process.env.DEEPSEEK_API_KEY || '').trim();
    const modelName = String(
      process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    ).trim();
    return {
      provider: 'deepseek',
      modelName,
      apiKey,
      envVar: 'DEEPSEEK_API_KEY',
      configured: !isApiKeyMissingOrPlaceholder(apiKey),
    };
  }

  return {
    provider,
    modelName: '',
    apiKey: '',
    envVar: '',
    configured: false,
    invalidProvider: true,
  };
}

export function getActiveAiInfo() {
  const cfg = getActiveAiConfig();
  return {
    provider: cfg.provider,
    modelName: cfg.modelName,
    configured: cfg.configured,
  };
}

/**
 * Multi-provider model factory (groq | google | deepseek) untuk Vercel AI SDK v7.
 * Melempar HTTP 503 AI_NOT_CONFIGURED jika API key provider aktif kosong/placeholder.
 */
export function getAgentModel() {
  const cfg = getActiveAiConfig();

  if (cfg.invalidProvider) {
    throw createHttpError(
      503,
      'AI_NOT_CONFIGURED',
      `AI_PROVIDER "${cfg.provider}" tidak dikenali. Gunakan salah satu: groq, google, atau deepseek.`,
    );
  }

  if (!cfg.configured) {
    throw createHttpError(
      503,
      'AI_NOT_CONFIGURED',
      `API key untuk provider AI "${cfg.provider}" (${cfg.envVar}) belum dikonfigurasi di server.`,
    );
  }

  if (cfg.provider === 'groq') {
    const groqProvider = createGroq({ apiKey: cfg.apiKey });
    return groqProvider(cfg.modelName);
  }

  if (cfg.provider === 'google') {
    const googleProvider = createGoogleGenerativeAI({ apiKey: cfg.apiKey });
    return googleProvider(cfg.modelName);
  }

  const deepSeekProvider = createDeepSeek({ apiKey: cfg.apiKey });
  return deepSeekProvider(cfg.modelName);
}
