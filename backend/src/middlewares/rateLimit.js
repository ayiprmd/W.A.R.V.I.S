import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

const HONEYPOT_FIELDS = ['website_url', 'website', 'hp_field', 'honeypot'];

function parsePositiveInt(rawValue, fallback) {
  const num = Number(rawValue);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback;
}

function formatWaitDuration(seconds) {
  if (seconds < 60) {
    return `${Math.max(1, seconds)} detik`;
  }
  if (seconds < 3600) {
    return `${Math.ceil(seconds / 60)} menit`;
  }
  return `${Math.ceil(seconds / 3600)} jam`;
}

/**
 * Normalisasi identifier (email / nomor HP) khusus untuk kunci rate-limit bucket.
 * Untuk Gmail/Googlemail, titik & tag `+alias` dinormalisasi pada kunci limiter saja
 * agar bot tidak bisa melewati batas dengan variasi seperti `bot+1@gmail.com`, `b.o.t@gmail.com`.
 */
function extractRateLimitIdentifier(req) {
  const raw = req.body?.email || req.body?.identifier || req.body?.phone;
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';

  if (trimmed.includes('@')) {
    const [localPart = '', domainPart = ''] = trimmed.split('@');
    if (!localPart || !domainPart) return trimmed.slice(0, 120);
    if (domainPart === 'gmail.com' || domainPart === 'googlemail.com') {
      const baseLocal = localPart.split('+')[0].replace(/\./g, '');
      return `gmail:${baseLocal}@gmail.com`.slice(0, 120);
    }
    return `email:${localPart}@${domainPart}`.slice(0, 120);
  }

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `phone:62${digits.slice(1)}`.slice(0, 40);
  if (digits.startsWith('8')) return `phone:62${digits}`.slice(0, 40);
  return `phone:${digits}`.slice(0, 40);
}

function buildRateLimitHandler(actionLabel) {
  return (req, res, _next, options) => {
    const resetTime = req.rateLimit?.resetTime;
    const retryAfterSeconds = resetTime
      ? Math.max(1, Math.ceil((new Date(resetTime).getTime() - Date.now()) / 1000))
      : Math.max(1, Math.ceil((options.windowMs || 60_000) / 1000));

    res.set('Retry-After', String(retryAfterSeconds));

    return res.status(options.statusCode || 429).json({
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      message: `Terlalu banyak percobaan ${actionLabel}. Silakan coba lagi dalam ${formatWaitDuration(retryAfterSeconds)}.`,
      retryAfterSeconds,
    });
  };
}

function createIpLimiter({
  policyName,
  windowMs,
  limit,
  actionLabel,
  skipSuccessfulRequests = false,
}) {
  return rateLimit({
    identifier: policyName,
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests,
    keyGenerator: (req) => `${policyName}:${ipKeyGenerator(req.ip || '127.0.0.1')}`,
    handler: buildRateLimitHandler(actionLabel),
  });
}

function createIdentifierLimiter({
  policyName,
  prefix,
  windowMs,
  limit,
  actionLabel,
  skipSuccessfulRequests = false,
}) {
  return rateLimit({
    identifier: policyName,
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests,
    skip: (req) => !extractRateLimitIdentifier(req),
    keyGenerator: (req) => `${prefix}:${extractRateLimitIdentifier(req)}`,
    handler: buildRateLimitHandler(actionLabel),
  });
}

/**
 * Middleware anti-bot honeypot di sisi server (pasangan HoneypotField di frontend).
 * Jika bot mengisi field tersembunyi (mis. `website_url`), request langsung ditolak
 * sebelum menyentuh database maupun bcrypt.
 */
export function antiBotHoneypot(req, res, next) {
  const body = req.body;
  if (body && typeof body === 'object') {
    for (const field of HONEYPOT_FIELDS) {
      const val = body[field];
      if (typeof val === 'string' && val.trim().length > 0) {
        console.warn(`[anti-bot] Honeypot "${field}" terisi dari IP ${req.ip}`);
        return res.status(400).json({
          success: false,
          code: 'REQUEST_REJECTED',
          message: 'Permintaan tidak dapat diproses saat ini. Silakan coba lagi.',
        });
      }
    }
  }
  return next();
}

/**
 * Factory untuk membuat rangkaian rate limiter auth (memudahkan pengujian terisolasi).
 */
export function createAuthRateLimiters(overrides = {}) {
  const registerBurstWindowMs = parsePositiveInt(
    overrides.registerBurstWindowMs ?? process.env.REGISTER_BURST_WINDOW_MS,
    60 * 1000, // 1 menit
  );
  const registerBurstMax = parsePositiveInt(
    overrides.registerBurstMax ?? process.env.REGISTER_BURST_MAX,
    3,
  );

  const registerWindowMs = parsePositiveInt(
    overrides.registerWindowMs ?? process.env.REGISTER_RATE_LIMIT_WINDOW_MS,
    15 * 60 * 1000, // 15 menit
  );
  const registerWindowMax = parsePositiveInt(
    overrides.registerWindowMax ?? process.env.REGISTER_RATE_LIMIT_MAX,
    5,
  );

  const registerDailyWindowMs = parsePositiveInt(
    overrides.registerDailyWindowMs ?? process.env.REGISTER_DAILY_WINDOW_MS,
    24 * 60 * 60 * 1000, // 24 jam
  );
  const registerDailyMax = parsePositiveInt(
    overrides.registerDailyMax ?? process.env.REGISTER_DAILY_MAX,
    15,
  );

  const loginWindowMs = parsePositiveInt(
    overrides.loginWindowMs ?? process.env.LOGIN_RATE_LIMIT_WINDOW_MS,
    15 * 60 * 1000, // 15 menit
  );
  const loginMax = parsePositiveInt(
    overrides.loginMax ?? process.env.LOGIN_RATE_LIMIT_MAX,
    10,
  );

  // Rangkaian limiter berlapis khusus POST /api/auth/register:
  // 1. Burst 3 req / 1 menit per IP (cegah serangan skrip cepat)
  // 2. Window 5 req / 15 menit per IP (cegah spam pendaftaran berulang)
  // 3. Harian 15 req / 24 jam per IP (cegah spam lambat terus-menerus)
  // 4. Per-email 5 req / 15 menit (cegah botnet IP acak & trik alias +/titik Gmail)
  const registerRateLimiter = [
    createIpLimiter({
      policyName: 'register-burst',
      windowMs: registerBurstWindowMs,
      limit: registerBurstMax,
      actionLabel: 'pendaftaran akun',
    }),
    createIpLimiter({
      policyName: 'register-window',
      windowMs: registerWindowMs,
      limit: registerWindowMax,
      actionLabel: 'pendaftaran akun',
    }),
    createIpLimiter({
      policyName: 'register-daily',
      windowMs: registerDailyWindowMs,
      limit: registerDailyMax,
      actionLabel: 'pendaftaran akun hari ini',
    }),
    createIdentifierLimiter({
      policyName: 'register-identifier',
      prefix: 'register',
      windowMs: registerWindowMs,
      limit: registerWindowMax,
      actionLabel: 'pendaftaran dengan email ini',
    }),
  ];

  // Limiter untuk POST /api/auth/login (cegah brute-force & credential stuffing):
  // - Maks 15 req / 1 menit per IP (anti-hammering)
  // - Maks 10 gagal login / 15 menit per IP
  // - Maks 10 gagal login / 15 menit per email/identifier
  const loginRateLimiter = [
    createIpLimiter({
      policyName: 'login-burst',
      windowMs: 60 * 1000,
      limit: 15,
      actionLabel: 'masuk ke akun',
    }),
    createIpLimiter({
      policyName: 'login-window',
      windowMs: loginWindowMs,
      limit: loginMax,
      actionLabel: 'masuk ke akun',
      skipSuccessfulRequests: true,
    }),
    createIdentifierLimiter({
      policyName: 'login-identifier',
      prefix: 'login',
      windowMs: loginWindowMs,
      limit: loginMax,
      actionLabel: 'masuk ke akun ini',
      skipSuccessfulRequests: true,
    }),
  ];

  // Limiter umum untuk endpoint auth lainnya (/google, /demo, /complete-onboarding)
  const authGeneralRateLimiter = createIpLimiter({
    policyName: 'auth-general',
    windowMs: 15 * 60 * 1000,
    limit: 25,
    actionLabel: 'autentikasi',
  });

  return {
    registerRateLimiter,
    loginRateLimiter,
    authGeneralRateLimiter,
  };
}

export const { registerRateLimiter, loginRateLimiter, authGeneralRateLimiter } =
  createAuthRateLimiters();
