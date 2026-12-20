import bcrypt from 'bcryptjs';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  agentAuditLogs,
  stores,
  users,
  waSandboxMessages,
} from '../db/schema.js';
import {
  createHttpError,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  serializeWaSandboxMessage,
} from '../utils/serializers.js';

function formatSettingsPayload(store, owner) {
  const isDemo = Boolean(store.isDemo);
  const authProvider = isDemo
    ? 'demo'
    : owner?.googleId && owner?.passwordHash
      ? 'linked'
      : owner?.googleId
        ? 'google'
        : 'email';

  const ttsProvider = store.ttsProvider || 'elevenlabs';
  const ttsAutoPlay = Boolean(store.ttsAutoPlay);

  return {
    storeId: store.id,
    name: store.name,
    storeName: store.name,
    ownerName: owner?.name || '',
    address: store.address || '',
    phone: store.phone || '',
    adminWaNumber: store.phone || '',
    testWaNumber: '',
    email: owner?.email || '',
    role: isDemo ? 'demo' : 'owner',
    isDemo,
    pinActive: Boolean(store.pinHash),
    waMode: store.waMode || 'sandbox',
    hasWaGatewayToken: Boolean(
      store.waGatewayToken && store.waGatewayToken.trim().length > 0,
    ),
    ttsProvider,
    ttsAutoPlay,
    isMuted: !ttsAutoPlay,
    hasPassword: Boolean(owner?.passwordHash),
    user: owner
      ? {
          id: owner.id,
          name: owner.name,
          email: owner.email || '',
          phone: owner.phone || '',
          isDemo,
          hasPassword: Boolean(owner.passwordHash),
          authProvider,
        }
      : null,
    updatedAt: store.updatedAt,
  };
}

async function loadStoreAndOwner(txOrDb, storeId) {
  const [store] = await txOrDb
    .select()
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1);

  if (!store) {
    throw createHttpError(404, 'STORE_NOT_FOUND', 'Data warung tidak ditemukan.');
  }

  const [owner] = await txOrDb
    .select()
    .from(users)
    .where(eq(users.id, store.ownerId))
    .limit(1);

  return { store, owner: owner || null };
}

export async function getStoreSettings(storeId) {
  const { store, owner } = await loadStoreAndOwner(db, storeId);
  return formatSettingsPayload(store, owner);
}

export async function updateStoreProfile(
  storeId,
  { name, ownerName, address, phone },
) {
  const updated = await db.transaction(async (tx) => {
    const { store, owner } = await loadStoreAndOwner(tx, storeId);
    const now = new Date();
    const storePatch = { updatedAt: now };

    if (name !== undefined) storePatch.name = name;
    if (address !== undefined) storePatch.address = address || null;
    if (phone !== undefined) {
      if (phone === null || phone === '') {
        storePatch.phone = null;
      } else {
        const normalized = normalizeWhatsAppNumber(phone);
        if (!isValidWhatsAppNumber(normalized)) {
          throw createHttpError(
            400,
            'INVALID_PHONE',
            'Format nomor HP/WA warung tidak valid. Gunakan awalan 08... atau 628....',
          );
        }
        storePatch.phone = normalized;
      }
    }

    const [savedStore] = await tx
      .update(stores)
      .set(storePatch)
      .where(eq(stores.id, storeId))
      .returning();

    let savedOwner = owner;
    if (ownerName !== undefined && owner) {
      const [updOwner] = await tx
        .update(users)
        .set({ name: ownerName, updatedAt: now })
        .where(eq(users.id, owner.id))
        .returning();
      savedOwner = updOwner;
    }

    await tx.insert(agentAuditLogs).values({
      storeId,
      actionSummary: `Memperbarui profil warung ${savedStore.name}`,
      toolName: 'updateProfile',
      referenceCode: null,
      inputSource: 'text',
      rawPrompt: 'PATCH /api/settings/store',
      riskLevel: 'low',
      approvalMethod: 'direct_click',
      status: 'approved',
      reasoning: 'Perubahan informasi profil warung oleh pemilik.',
      actionPayload: {
        beforeStoreName: store.name,
        storeName: savedStore.name,
        ownerName: savedOwner?.name || '',
        address: savedStore.address || '',
        phone: savedStore.phone || '',
      },
      payloadBefore: {
        name: store.name,
        address: store.address,
        phone: store.phone,
      },
      payloadAfter: {
        name: savedStore.name,
        address: savedStore.address,
        phone: savedStore.phone,
        executionResult: 'Profil warung tersimpan.',
        relatedEntityType: 'settings',
      },
    });

    return { store: savedStore, owner: savedOwner };
  });

  return formatSettingsPayload(updated.store, updated.owner);
}

export async function updateStorePin(storeId, { currentPin, newPin }) {
  if (currentPin === newPin) {
    throw createHttpError(
      400,
      'SAME_PIN',
      'PIN baru harus berbeda dari PIN saat ini.',
    );
  }

  return db.transaction(async (tx) => {
    const [store] = await tx
      .select()
      .from(stores)
      .where(eq(stores.id, storeId))
      .for('update')
      .limit(1);

    if (!store) {
      throw createHttpError(404, 'STORE_NOT_FOUND', 'Data warung tidak ditemukan.');
    }

    const isMatch = await bcrypt.compare(currentPin, store.pinHash);
    if (!isMatch) {
      throw createHttpError(
        403,
        'INVALID_PIN',
        'PIN saat ini tidak sesuai.',
      );
    }

    const nextPinHash = await bcrypt.hash(newPin, 10);
    await tx
      .update(stores)
      .set({ pinHash: nextPinHash, updatedAt: new Date() })
      .where(eq(stores.id, storeId));

    await tx.insert(agentAuditLogs).values({
      storeId,
      actionSummary: 'Mengubah PIN keamanan 6 digit',
      toolName: 'updatePin',
      referenceCode: null,
      inputSource: 'text',
      rawPrompt: 'PATCH /api/settings/pin',
      riskLevel: 'high',
      approvalMethod: 'pin_verified',
      status: 'approved',
      reasoning: 'Pemilik memverifikasi PIN lama sebelum memperbarui PIN keamanan.',
      actionPayload: {},
      payloadBefore: { pinUpdated: false },
      payloadAfter: {
        pinUpdated: true,
        executionResult: 'PIN keamanan 6 digit berhasil diperbarui.',
        relatedEntityType: 'settings',
      },
    });

    return {
      ok: true,
      success: true,
      message: 'PIN keamanan 6 digit berhasil diperbarui.',
      pinActive: true,
    };
  });
}

export async function updateWaSettings(
  storeId,
  { waMode, waGatewayToken, phone },
) {
  const updated = await db.transaction(async (tx) => {
    const { store, owner } = await loadStoreAndOwner(tx, storeId);
    const patch = { updatedAt: new Date() };

    if (waMode !== undefined) {
      patch.waMode = waMode;
    }

    if (waGatewayToken !== undefined) {
      patch.waGatewayToken =
        waGatewayToken === null || String(waGatewayToken).trim() === ''
          ? null
          : String(waGatewayToken).trim();
    }

    if (phone !== undefined) {
      if (phone === null || phone === '') {
        patch.phone = null;
      } else {
        const normalized = normalizeWhatsAppNumber(phone);
        if (!isValidWhatsAppNumber(normalized)) {
          throw createHttpError(
            400,
            'INVALID_PHONE',
            'Format nomor WhatsApp admin tidak valid. Gunakan awalan 08... atau 628....',
          );
        }
        patch.phone = normalized;
      }
    }

    const [savedStore] = await tx
      .update(stores)
      .set(patch)
      .where(eq(stores.id, storeId))
      .returning();

    await tx.insert(agentAuditLogs).values({
      storeId,
      actionSummary: `Mengubah mode WhatsApp ke ${savedStore.waMode === 'real' ? 'WhatsApp Asli' : 'Mode Simulasi (Sandbox)'}`,
      toolName: 'updateWhatsappSettings',
      referenceCode: null,
      inputSource: 'text',
      rawPrompt: 'PATCH /api/settings/wa',
      riskLevel: 'high',
      approvalMethod: 'direct_click',
      status: 'approved',
      reasoning: 'Perubahan konfigurasi jalur pengiriman pesan WhatsApp.',
      actionPayload: {
        waMode: savedStore.waMode,
        hasWaGatewayToken: Boolean(savedStore.waGatewayToken),
        adminWaNumber: savedStore.phone || '',
      },
      payloadBefore: {
        waMode: store.waMode,
        hasWaGatewayToken: Boolean(store.waGatewayToken),
      },
      payloadAfter: {
        waMode: savedStore.waMode,
        hasWaGatewayToken: Boolean(savedStore.waGatewayToken),
        executionResult: 'Pengaturan WhatsApp berhasil disimpan.',
        relatedEntityType: 'settings',
      },
    });

    return { store: savedStore, owner };
  });

  return formatSettingsPayload(updated.store, updated.owner);
}

export async function updateTtsSettings(
  storeId,
  { ttsProvider, ttsAutoPlay },
) {
  const patch = { updatedAt: new Date() };
  if (ttsProvider !== undefined) patch.ttsProvider = ttsProvider;
  if (ttsAutoPlay !== undefined) patch.ttsAutoPlay = Boolean(ttsAutoPlay);

  const [savedStore] = await db
    .update(stores)
    .set(patch)
    .where(eq(stores.id, storeId))
    .returning();

  if (!savedStore) {
    throw createHttpError(404, 'STORE_NOT_FOUND', 'Data warung tidak ditemukan.');
  }

  return {
    ttsProvider: savedStore.ttsProvider,
    ttsAutoPlay: Boolean(savedStore.ttsAutoPlay),
    isMuted: !savedStore.ttsAutoPlay,
  };
}

export async function listWaSandboxMessages(storeId, { limit = 100 } = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 100));
  const rows = await db
    .select()
    .from(waSandboxMessages)
    .where(eq(waSandboxMessages.storeId, storeId))
    .orderBy(desc(waSandboxMessages.createdAt))
    .limit(safeLimit);

  return rows.map(serializeWaSandboxMessage);
}
