import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { asc, desc, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.js';
import { stores, users } from '../db/schema.js';
import { DEMO_ACCOUNT, resetDemoData, seedDemoData } from '../db/seed.js';

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PIN_REGEX = /^\d{6}$/;

let cachedGoogleClient = null;
let cachedGoogleClientId = '';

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

function getGoogleClient() {
  const clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  if (!clientId || clientId.startsWith('your_') || clientId.startsWith('dummy')) {
    return { client: null, clientId: '' };
  }
  if (!cachedGoogleClient || cachedGoogleClientId !== clientId) {
    cachedGoogleClient = new OAuth2Client(clientId);
    cachedGoogleClientId = clientId;
  }
  return { client: cachedGoogleClient, clientId };
}

function signAuthToken(user, store = null) {
  return jwt.sign(
    {
      userId: user.id,
      storeId: store?.id || null,
      isDemo: Boolean(store?.isDemo),
    },
    getJwtSecret(),
    { expiresIn: JWT_EXPIRES_IN },
  );
}

function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function deriveDisplayNameFromEmail(email) {
  const localPart = String(email || '').split('@')[0] || '';
  const withoutPlusTag = localPart.split('+')[0] || localPart;
  const cleaned = withoutPlusTag
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 2) return 'Pemilik Warung';
  return cleaned
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
    .slice(0, 80);
}

function parseIdentifier(rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return { type: null, value: '' };

  if (trimmed.includes('@')) {
    const lower = trimmed.toLowerCase();
    if (!EMAIL_REGEX.test(lower)) {
      return { type: 'invalid', error: 'Format email tidak valid.' };
    }
    return { type: 'email', value: lower };
  }

  const digits = trimmed.replace(/\D/g, '');
  const normalized = normalizePhone(trimmed);
  if (!/^[+\d\s\-()]+$/.test(trimmed) || normalized.length < 9 || normalized.length > 15) {
    return {
      type: 'invalid',
      error: 'Masukkan email yang valid atau nomor HP Indonesia (minimal 9 digit).',
    };
  }
  return { type: 'phone', value: normalized, rawDigits: digits };
}

export function serializeUser(user, store = null) {
  const isDemo = Boolean(store?.isDemo);
  const needsOnboarding = !isDemo && (!user.isOnboardingComplete || !store);
  const authProvider = isDemo
    ? 'demo'
    : user.googleId && user.passwordHash
      ? 'linked'
      : user.googleId
        ? 'google'
        : 'email';

  return {
    id: user.id,
    name: user.name,
    email: user.email || '',
    phone: user.phone || '',
    role: isDemo ? 'demo' : 'owner',
    storeId: needsOnboarding ? null : store?.id || null,
    storeName: needsOnboarding ? '' : store?.name || '',
    isDemo,
    isOnboardingComplete: Boolean(user.isOnboardingComplete),
    needsOnboarding,
    needsStoreSetup: needsOnboarding,
    hasPassword: Boolean(user.passwordHash),
    authProvider,
    createdAt: user.createdAt,
  };
}

export function serializeStore(store, owner = null) {
  if (!store) return null;
  return {
    id: store.id,
    ownerId: store.ownerId,
    name: store.name,
    ownerName: owner?.name || '',
    address: store.address || '',
    phone: store.phone || '',
    adminWaNumber: store.phone || '',
    testWaNumber: '',
    email: owner?.email || '',
    role: store.isDemo ? 'demo' : 'owner',
    isDemo: Boolean(store.isDemo),
    waMode: store.waMode || 'sandbox',
    ttsProvider: store.ttsProvider || 'elevenlabs',
    ttsAutoPlay: Boolean(store.ttsAutoPlay),
    isMuted: !store.ttsAutoPlay,
    hasPassword: owner ? Boolean(owner.passwordHash) : undefined,
    createdAt: store.createdAt,
    updatedAt: store.updatedAt,
  };
}

async function findPrimaryStore(ownerId) {
  const [store] = await db
    .select()
    .from(stores)
    .where(eq(stores.ownerId, ownerId))
    .orderBy(desc(stores.isDemo), asc(stores.createdAt))
    .limit(1);
  return store || null;
}

// ── Zod Schemas ─────────────────────────────────────────────────────────
const registerSchema = z
  .object({
    ownerName: z
      .string()
      .trim()
      .min(2, 'Nama pemilik minimal 2 karakter.')
      .max(100, 'Nama pemilik maksimal 100 karakter.')
      .optional(),
    name: z
      .string()
      .trim()
      .min(2, 'Nama pemilik minimal 2 karakter.')
      .max(100, 'Nama pemilik maksimal 100 karakter.')
      .optional(),
    storeName: z
      .string()
      .trim()
      .min(2, 'Nama warung minimal 2 karakter.')
      .max(100, 'Nama warung maksimal 100 karakter.')
      .optional(),
    email: z.string().trim().max(254, 'Email maksimal 254 karakter.').optional(),
    phone: z.string().trim().max(30, 'Nomor HP maksimal 30 karakter.').optional(),
    identifier: z.string().trim().max(254, 'Email atau nomor HP maksimal 254 karakter.').optional(),
    password: z
      .string()
      .min(8, 'Kata sandi minimal 8 karakter.')
      .max(72, 'Kata sandi maksimal 72 karakter.'),
    pin: z
      .string()
      .regex(PIN_REGEX, 'PIN keamanan harus terdiri dari tepat 6 digit angka.')
      .optional(),
    website_url: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const hasStoreName = Boolean(data.storeName);
    const hasPin = Boolean(data.pin);
    if (hasStoreName && !hasPin) {
      ctx.addIssue({
        code: 'custom',
        path: ['pin'],
        message: 'PIN keamanan harus terdiri dari tepat 6 digit angka.',
      });
    } else if (!hasStoreName && hasPin) {
      ctx.addIssue({
        code: 'custom',
        path: ['storeName'],
        message: 'Nama warung minimal 2 karakter.',
      });
    }

    const rawId = data.identifier || data.email || data.phone;
    if (!rawId) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Email atau nomor HP wajib diisi.',
      });
      return;
    }

    if (data.email && data.phone) {
      if (!EMAIL_REGEX.test(data.email.toLowerCase())) {
        ctx.addIssue({
          code: 'custom',
          path: ['email'],
          message: 'Format email tidak valid.',
        });
      }
      const parsedPhone = parseIdentifier(data.phone);
      if (parsedPhone.type !== 'phone') {
        ctx.addIssue({
          code: 'custom',
          path: ['phone'],
          message: parsedPhone.error || 'Format nomor HP tidak valid.',
        });
      }
    } else {
      const parsed = parseIdentifier(rawId);
      if (parsed.type === 'invalid' || !parsed.type) {
        ctx.addIssue({
          code: 'custom',
          path: [data.phone && !data.email ? 'phone' : 'email'],
          message: parsed.error || 'Format email atau nomor HP tidak valid.',
        });
      }
    }
  });

const loginSchema = z
  .object({
    email: z.string().trim().max(254, 'Email maksimal 254 karakter.').optional(),
    phone: z.string().trim().max(30, 'Nomor HP maksimal 30 karakter.').optional(),
    identifier: z.string().trim().max(254, 'Email atau nomor HP maksimal 254 karakter.').optional(),
    password: z
      .string()
      .min(1, 'Kata sandi wajib diisi.')
      .max(128, 'Kata sandi terlalu panjang.'),
    website_url: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const rawId = data.identifier || data.email || data.phone;
    if (!rawId) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Email atau nomor HP wajib diisi.',
      });
      return;
    }
    const parsed = parseIdentifier(rawId);
    if (parsed.type === 'invalid' || !parsed.type) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: parsed.error || 'Format email atau nomor HP tidak valid.',
      });
    }
  });

const googleSchema = z
  .object({
    idToken: z.string().trim().min(1).optional(),
    credential: z.string().trim().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.idToken && !data.credential) {
      ctx.addIssue({
        code: 'custom',
        path: ['idToken'],
        message: 'Token Google (idToken atau credential) wajib disertakan.',
      });
    }
  });

const completeOnboardingSchema = z.object({
  ownerName: z
    .string()
    .trim()
    .min(2, 'Nama pemilik minimal 2 karakter.')
    .max(100, 'Nama pemilik maksimal 100 karakter.')
    .optional(),
  storeName: z
    .string()
    .trim()
    .min(2, 'Nama warung minimal 2 karakter.')
    .max(100, 'Nama warung maksimal 100 karakter.'),
  pin: z.string().regex(PIN_REGEX, 'PIN keamanan harus terdiri dari tepat 6 digit angka.'),
});

// ── Controllers ─────────────────────────────────────────────────────────
export async function register(req, res, next) {
  try {
    const parsed = registerSchema.parse(req.body ?? {});

    let userEmail = null;
    let userPhone = null;

    if (parsed.email && parsed.phone) {
      userEmail = parsed.email.toLowerCase();
      userPhone = normalizePhone(parsed.phone);
    } else {
      const idResult = parseIdentifier(parsed.identifier || parsed.email || parsed.phone);
      if (idResult.type === 'email') userEmail = idResult.value;
      if (idResult.type === 'phone') userPhone = idResult.value;
    }

    const ownerName =
      (parsed.ownerName || parsed.name)?.trim() ||
      (userEmail ? deriveDisplayNameFromEmail(userEmail) : 'Pemilik Warung');
    const hasInitialStoreSetup = Boolean(parsed.storeName && parsed.pin);
    const storeName = parsed.storeName?.trim() || '';

    const duplicateChecks = [];
    if (userEmail) duplicateChecks.push(eq(users.email, userEmail));
    if (userPhone) duplicateChecks.push(eq(users.phone, userPhone));

    if (duplicateChecks.length > 0) {
      const [existing] = await db
        .select({
          id: users.id,
          email: users.email,
          phone: users.phone,
          googleId: users.googleId,
          passwordHash: users.passwordHash,
        })
        .from(users)
        .where(duplicateChecks.length === 1 ? duplicateChecks[0] : or(...duplicateChecks))
        .limit(1);

      if (existing) {
        let message;
        if (userEmail && existing.email === userEmail) {
          message =
            existing.googleId && !existing.passwordHash
              ? 'Email ini sudah terdaftar lewat Google. Silakan masuk menggunakan tombol Google.'
              : 'Email sudah terdaftar. Silakan masuk atau gunakan email lain.';
        } else {
          message = 'Nomor HP sudah terdaftar. Silakan masuk atau gunakan nomor lain.';
        }
        return res.status(409).json({
          success: false,
          code: 'ACCOUNT_EXISTS',
          message,
        });
      }
    }

    if (!hasInitialStoreSetup) {
      // Alur pendaftaran ringkas 2 langkah: buat akun user dulu, lalu lengkapi warung & PIN di /lengkapi-toko
      const passwordHash = await bcrypt.hash(parsed.password, 10);
      const [createdUser] = await db
        .insert(users)
        .values({
          name: ownerName,
          email: userEmail,
          phone: userPhone,
          passwordHash,
          isOnboardingComplete: false,
        })
        .returning();

      const token = signAuthToken(createdUser, null);
      return res.status(201).json({
        token,
        user: serializeUser(createdUser, null),
        store: null,
        needsOnboarding: true,
        needsStoreSetup: true,
      });
    }

    // Alur pendaftaran lengkap 1 langkah (tetap didukung untuk kompatibilitas API)
    const [passwordHash, pinHash] = await Promise.all([
      bcrypt.hash(parsed.password, 10),
      bcrypt.hash(parsed.pin, 10),
    ]);

    const { user, store } = await db.transaction(async (tx) => {
      const [createdUser] = await tx
        .insert(users)
        .values({
          name: ownerName,
          email: userEmail,
          phone: userPhone,
          passwordHash,
          isOnboardingComplete: true,
        })
        .returning();

      const [createdStore] = await tx
        .insert(stores)
        .values({
          ownerId: createdUser.id,
          name: storeName,
          phone: userPhone,
          pinHash,
          isDemo: false,
          waMode: 'sandbox',
          ttsProvider: 'elevenlabs',
          ttsAutoPlay: true,
        })
        .returning();

      return { user: createdUser, store: createdStore };
    });

    const token = signAuthToken(user, store);
    return res.status(201).json({
      token,
      user: serializeUser(user, store),
      store: serializeStore(store, user),
      needsOnboarding: false,
      needsStoreSetup: false,
    });
  } catch (err) {
    if (err?.code === '23505') {
      return res.status(409).json({
        success: false,
        code: 'ACCOUNT_EXISTS',
        message: 'Email atau nomor HP sudah terdaftar.',
      });
    }
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const parsed = loginSchema.parse(req.body ?? {});
    const idResult = parseIdentifier(parsed.identifier || parsed.email || parsed.phone);

    let whereClause;
    if (idResult.type === 'email') {
      whereClause = eq(users.email, idResult.value);
    } else {
      whereClause =
        idResult.rawDigits && idResult.rawDigits !== idResult.value
          ? or(eq(users.phone, idResult.value), eq(users.phone, idResult.rawDigits))
          : eq(users.phone, idResult.value);
    }

    const [user] = await db.select().from(users).where(whereClause).limit(1);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Email/nomor HP atau kata sandi salah.',
      });
    }

    if (user.googleId && !user.passwordHash) {
      return res.status(400).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_ONLY',
        message: 'Akun ini terdaftar lewat Google, silakan gunakan tombol Masuk dengan Google.',
      });
    }

    if (!user.passwordHash) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Email/nomor HP atau kata sandi salah.',
      });
    }

    const isPasswordValid = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Email/nomor HP atau kata sandi salah.',
      });
    }

    const store = await findPrimaryStore(user.id);
    const serializedUser = serializeUser(user, store);
    const needsOnboarding = serializedUser.needsOnboarding;
    const token = signAuthToken(user, needsOnboarding ? null : store);

    return res.json({
      token,
      user: serializedUser,
      store: needsOnboarding ? null : serializeStore(store, user),
      needsOnboarding,
      needsStoreSetup: needsOnboarding,
    });
  } catch (err) {
    next(err);
  }
}

export async function googleAuth(req, res, next) {
  try {
    const parsed = googleSchema.parse(req.body ?? {});
    const googleToken = parsed.idToken || parsed.credential;

    const { client, clientId } = getGoogleClient();
    if (!client) {
      return res.status(503).json({
        success: false,
        code: 'GOOGLE_AUTH_NOT_CONFIGURED',
        message: 'GOOGLE_CLIENT_ID belum dikonfigurasi di server.',
      });
    }

    let ticket;
    try {
      ticket = await client.verifyIdToken({
        idToken: googleToken,
        audience: clientId,
      });
    } catch {
      return res.status(401).json({
        success: false,
        code: 'INVALID_GOOGLE_TOKEN',
        message: 'Token Google tidak valid atau sudah kedaluwarsa.',
      });
    }

    const payload = ticket.getPayload();
    if (!payload?.sub || !payload?.email || payload.email_verified === false) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_GOOGLE_PROFILE',
        message: 'Profil akun Google tidak lengkap atau email belum terverifikasi.',
      });
    }

    const googleId = payload.sub;
    const normalizedEmail = payload.email.toLowerCase();
    const displayName = String(payload.name || normalizedEmail.split('@')[0]).trim();

    // Skenario 3: User Google existing
    let [user] = await db.select().from(users).where(eq(users.googleId, googleId)).limit(1);
    let authStatus = 'existing_google';

    if (!user) {
      // Skenario 2: Account linking dengan user manual bere-email sama
      const [manualUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (manualUser) {
        if (manualUser.googleId && manualUser.googleId !== googleId) {
          return res.status(409).json({
            success: false,
            code: 'ACCOUNT_LINK_CONFLICT',
            message: 'Email ini sudah terhubung dengan akun Google lain.',
          });
        }

        const [linkedUser] = await db
          .update(users)
          .set({
            googleId,
            updatedAt: new Date(),
          })
          .where(eq(users.id, manualUser.id))
          .returning();
        user = linkedUser;
        authStatus = 'linked';
      } else {
        // Skenario 1: User Google baru -> wajib lengkapi toko & PIN
        const [newUser] = await db
          .insert(users)
          .values({
            name: displayName,
            email: normalizedEmail,
            googleId,
            passwordHash: null,
            isOnboardingComplete: false,
          })
          .returning();
        user = newUser;
        authStatus = 'new_google';
      }
    }

    const store = await findPrimaryStore(user.id);
    const serializedUser = serializeUser(user, store);
    const needsOnboarding = serializedUser.needsOnboarding;
    const token = signAuthToken(user, needsOnboarding ? null : store);

    return res.json({
      token,
      user: serializedUser,
      store: needsOnboarding ? null : serializeStore(store, user),
      needsOnboarding,
      needsStoreSetup: needsOnboarding,
      authStatus,
    });
  } catch (err) {
    next(err);
  }
}

export async function completeOnboarding(req, res, next) {
  try {
    const parsed = completeOnboardingSchema.parse(req.body ?? {});
    const pinHash = await bcrypt.hash(parsed.pin, 10);

    const result = await db.transaction(async (tx) => {
      const [currentUser] = await tx
        .select()
        .from(users)
        .where(eq(users.id, req.user.id))
        .limit(1);

      if (!currentUser) {
        const err = new Error('Akun pengguna tidak ditemukan.');
        err.status = 404;
        err.code = 'USER_NOT_FOUND';
        throw err;
      }

      const [existingStore] = await tx
        .select()
        .from(stores)
        .where(eq(stores.ownerId, currentUser.id))
        .orderBy(asc(stores.createdAt))
        .limit(1);

      if (currentUser.isOnboardingComplete && existingStore) {
        const err = new Error('Onboarding warung sudah selesai sebelumnya.');
        err.status = 409;
        err.code = 'ALREADY_ONBOARDED';
        throw err;
      }

      let savedStore;
      if (existingStore) {
        [savedStore] = await tx
          .update(stores)
          .set({
            name: parsed.storeName,
            pinHash,
            updatedAt: new Date(),
          })
          .where(eq(stores.id, existingStore.id))
          .returning();
      } else {
        [savedStore] = await tx
          .insert(stores)
          .values({
            ownerId: currentUser.id,
            name: parsed.storeName,
            phone: currentUser.phone || null,
            pinHash,
            isDemo: false,
            waMode: 'sandbox',
            ttsProvider: 'elevenlabs',
            ttsAutoPlay: true,
          })
          .returning();
      }

      const [updatedUser] = await tx
        .update(users)
        .set({
          ...(parsed.ownerName ? { name: parsed.ownerName } : {}),
          isOnboardingComplete: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, currentUser.id))
        .returning();

      return { user: updatedUser, store: savedStore };
    });

    const token = signAuthToken(result.user, result.store);
    return res.json({
      token,
      user: serializeUser(result.user, result.store),
      store: serializeStore(result.store, result.user),
      needsOnboarding: false,
      needsStoreSetup: false,
    });
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.status(err.status).json({
        success: false,
        code: err.code,
        message: err.message,
      });
    }
    next(err);
  }
}

export async function demoLogin(req, res, next) {
  try {
    const { user, store } = await seedDemoData();
    const token = signAuthToken(user, store);

    return res.json({
      token,
      user: serializeUser(user, store),
      store: serializeStore(store, user),
      demoPin: DEMO_ACCOUNT.pin,
      needsOnboarding: false,
      needsStoreSetup: false,
    });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req, res, next) {
  try {
    const serializedUser = serializeUser(req.user, req.store);
    const needsOnboarding = serializedUser.needsOnboarding;

    return res.json({
      user: serializedUser,
      store: needsOnboarding ? null : serializeStore(req.store, req.user),
      needsOnboarding,
      needsStoreSetup: needsOnboarding,
    });
  } catch (err) {
    next(err);
  }
}

export async function resetDemo(req, res, next) {
  try {
    if (!req.store?.isDemo) {
      return res.status(403).json({
        success: false,
        code: 'NOT_DEMO_STORE',
        message: 'Reset data demo hanya dapat dilakukan pada akun demo.',
      });
    }

    const { user, store } = await resetDemoData();
    return res.json({
      ok: true,
      message: 'Data demo berhasil direset ke kondisi awal.',
      user: serializeUser(user, store),
      store: serializeStore(store, user),
    });
  } catch (err) {
    next(err);
  }
}
