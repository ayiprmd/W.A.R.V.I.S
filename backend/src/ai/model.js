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

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3-flash-preview',
];
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_GROQ_FALLBACK_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
];
const DEFAULT_DEEPSEEK_MODEL = 'deepseek-chat';

function parseCsvList(rawValue) {
  return String(rawValue || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function getProviderConfig(provider, env = process.env) {
  if (provider === 'groq') {
    const apiKey = String(env.GROQ_API_KEY || '').trim();
    const modelName = String(
      env.GROQ_CHAT_MODEL || DEFAULT_GROQ_MODEL,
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
    const apiKey = String(env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim();
    const modelName = String(
      env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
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
    const apiKey = String(env.DEEPSEEK_API_KEY || '').trim();
    const modelName = String(
      env.DEEPSEEK_MODEL || DEFAULT_DEEPSEEK_MODEL,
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

export function getActiveAiConfig(env = process.env) {
  const provider = String(env.AI_PROVIDER || 'groq')
    .trim()
    .toLowerCase();
  return getProviderConfig(provider, env);
}

export function getActiveAiInfo(env = process.env) {
  const cfg = getActiveAiConfig(env);
  return {
    provider: cfg.provider,
    modelName: cfg.modelName,
    configured: cfg.configured,
  };
}

export function createAgentModelForConfig(cfg) {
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

/**
 * Mengembalikan daftar kandidat model berurutan:
 * 1. Model utama sesuai AI_PROVIDER di .env
 * 2. Fallback sesama provider (untuk Google Gemini: GEMINI_FALLBACK_MODELS atau default 3.5-flash-lite & 3-flash-preview)
 * 3. Fallback lintas provider yang API key-nya aktif di .env (mis. Groq / DeepSeek)
 *
 * Dapat dimatikan via AI_FALLBACK_ENABLED=false.
 */
export function getAgentModelCandidates(env = process.env) {
  const primary = getActiveAiConfig(env);

  if (primary.invalidProvider) {
    throw createHttpError(
      503,
      'AI_NOT_CONFIGURED',
      `AI_PROVIDER "${primary.provider}" tidak dikenali. Gunakan salah satu: groq, google, atau deepseek.`,
    );
  }

  if (!primary.configured) {
    throw createHttpError(
      503,
      'AI_NOT_CONFIGURED',
      `API key untuk provider AI "${primary.provider}" (${primary.envVar}) belum dikonfigurasi di server.`,
    );
  }

  const candidates = [];
  const seen = new Set();

  const pushCandidate = (cfg, { isFallback = false } = {}) => {
    if (!cfg?.configured || !cfg.modelName) return;
    const key = `${cfg.provider}:${cfg.modelName.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({
      provider: cfg.provider,
      modelName: cfg.modelName,
      isFallback,
      model: createAgentModelForConfig(cfg),
    });
  };

  pushCandidate(primary, { isFallback: false });

  const fallbackEnabled =
    String(env.AI_FALLBACK_ENABLED ?? 'true')
      .trim()
      .toLowerCase() !== 'false';
  if (!fallbackEnabled) {
    return candidates;
  }

  const configuredGeminiFallbacks = parseCsvList(env.GEMINI_FALLBACK_MODELS);
  const geminiFallbackList =
    configuredGeminiFallbacks.length > 0
      ? configuredGeminiFallbacks
      : DEFAULT_GEMINI_FALLBACK_MODELS;

  const configuredGroqFallbacks = parseCsvList(env.GROQ_FALLBACK_MODELS);
  const groqFallbackList =
    configuredGroqFallbacks.length > 0
      ? configuredGroqFallbacks
      : DEFAULT_GROQ_FALLBACK_MODELS;

  const pushGoogleFallbacks = () => {
    const googleCfg = getProviderConfig('google', env);
    if (!googleCfg.configured) return;
    pushCandidate(googleCfg, { isFallback: true });
    for (const modelName of geminiFallbackList) {
      pushCandidate({ ...googleCfg, modelName }, { isFallback: true });
    }
  };

  const pushGroqFallbacks = () => {
    const groqCfg = getProviderConfig('groq', env);
    if (!groqCfg.configured) return;
    pushCandidate(groqCfg, { isFallback: true });
    for (const modelName of groqFallbackList) {
      pushCandidate({ ...groqCfg, modelName }, { isFallback: true });
    }
  };

  if (primary.provider === 'google') {
    pushGoogleFallbacks();
    pushGroqFallbacks();
    pushCandidate(getProviderConfig('deepseek', env), { isFallback: true });
  } else if (primary.provider === 'groq') {
    pushGroqFallbacks();
    pushGoogleFallbacks();
    pushCandidate(getProviderConfig('deepseek', env), { isFallback: true });
  } else if (primary.provider === 'deepseek') {
    pushGoogleFallbacks();
    pushGroqFallbacks();
  }

  return candidates;
}

/**
 * Multi-provider model factory (groq | google | deepseek) untuk Vercel AI SDK v7.
 * Melempar HTTP 503 AI_NOT_CONFIGURED jika API key provider aktif kosong/placeholder.
 */
export function getAgentModel(env = process.env) {
  return getAgentModelCandidates(env)[0].model;
}
