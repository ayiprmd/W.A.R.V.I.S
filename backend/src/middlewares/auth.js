import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { stores, users } from '../db/schema.js';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length === 0) {
    const err = new Error('JWT_SECRET belum dikonfigurasi di server.');
    err.status = 500;
    err.code = 'JWT_SECRET_MISSING';
    throw err;
  }
  return secret;
}

async function authenticateBearer(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    const err = new Error('Token autentikasi tidak ditemukan. Silakan masuk terlebih dahulu.');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    const err = new Error('Token autentikasi kosong. Silakan masuk terlebih dahulu.');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }

  let payload;
  try {
    payload = jwt.verify(token, getJwtSecret());
  } catch (jwtErr) {
    const isExpired = jwtErr?.name === 'TokenExpiredError';
    const err = new Error(
      isExpired
        ? 'Sesi login telah berakhir. Silakan masuk kembali.'
        : 'Token autentikasi tidak valid. Silakan masuk kembali.',
    );
    err.status = 401;
    err.code = isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
    throw err;
  }

  if (!payload?.userId) {
    const err = new Error('Payload token tidak valid.');
    err.status = 401;
    err.code = 'INVALID_TOKEN';
    throw err;
  }

  const [user] = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
  if (!user) {
    const err = new Error('Akun pengguna tidak ditemukan. Silakan masuk kembali.');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }

  let store = null;
  if (payload.storeId) {
    const [matchedStore] = await db
      .select()
      .from(stores)
      .where(and(eq(stores.id, payload.storeId), eq(stores.ownerId, user.id)))
      .limit(1);
    store = matchedStore || null;
  }

  if (!store) {
    const [ownedStore] = await db
      .select()
      .from(stores)
      .where(eq(stores.ownerId, user.id))
      .orderBy(desc(stores.isDemo), asc(stores.createdAt))
      .limit(1);
    store = ownedStore || null;
  }

  return { user, store, tokenPayload: payload };
}

/**
 * Verifikasi Bearer JWT dan tetap izinkan user dengan onboarding belum selesai
 * (khusus endpoint /api/auth/me dan /api/auth/complete-onboarding).
 */
export async function requireAuthAllowIncomplete(req, res, next) {
  try {
    const { user, store, tokenPayload } = await authenticateBearer(req);
    req.user = user;
    req.store = store;
    req.auth = tokenPayload;
    next();
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.status(err.status).json({
        success: false,
        code: err.code || 'UNAUTHORIZED',
        message: err.message,
      });
    }
    next(err);
  }
}

/**
 * Verifikasi Bearer JWT dan wajibkan onboarding sudah selesai beserta data toko.
 */
export async function requireAuth(req, res, next) {
  try {
    const { user, store, tokenPayload } = await authenticateBearer(req);
    req.user = user;
    req.store = store;
    req.auth = tokenPayload;

    if (!user.isOnboardingComplete || !store) {
      return res.status(403).json({
        success: false,
        code: 'ONBOARDING_REQUIRED',
        message: 'Harap lengkapi nama warung dan PIN 6 digit terlebih dahulu.',
      });
    }

    next();
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.status(err.status).json({
        success: false,
        code: err.code || 'UNAUTHORIZED',
        message: err.message,
      });
    }
    next(err);
  }
}

/**
 * Verifikasi req.body.pin (string 6 digit angka) terhadap req.store.pinHash via bcrypt.
 * Harus dipasang setelah requireAuth.
 */
export async function requirePin(req, res, next) {
  try {
    if (!req.store || !req.store.pinHash) {
      return res.status(403).json({
        success: false,
        code: 'STORE_REQUIRED',
        message: 'Data warung belum siap untuk verifikasi PIN.',
      });
    }

    const pin = req.body?.pin;
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_PIN_FORMAT',
        message: 'PIN harus berupa string tepat 6 digit angka.',
      });
    }

    const isMatch = await bcrypt.compare(pin, req.store.pinHash);
    if (!isMatch) {
      return res.status(403).json({
        success: false,
        code: 'INVALID_PIN',
        message: 'PIN keamanan tidak sesuai.',
      });
    }

    next();
  } catch (err) {
    next(err);
  }
}
