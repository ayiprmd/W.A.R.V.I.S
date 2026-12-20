import { z } from 'zod';
import {
  getStoreSettings,
  listWaSandboxMessages,
  updateStorePin,
  updateStoreProfile,
  updateTtsSettings,
  updateWaSettings,
} from '../services/settings.service.js';

const PIN_REGEX = /^\d{6}$/;

const updateStoreSchema = z
  .object({
    name: z.string().trim().min(1, 'Nama warung tidak boleh kosong.').optional(),
    storeName: z.string().trim().min(1, 'Nama warung tidak boleh kosong.').optional(),
    ownerName: z.string().trim().min(1, 'Nama pemilik tidak boleh kosong.').optional(),
    address: z.union([z.string(), z.null()]).optional(),
    phone: z.union([z.string(), z.null()]).optional(),
    adminWaNumber: z.union([z.string(), z.null()]).optional(),
  })
  .transform((data) => {
    const out = {};
    if (data.name !== undefined || data.storeName !== undefined) {
      out.name = data.name ?? data.storeName;
    }
    if (data.ownerName !== undefined) out.ownerName = data.ownerName;
    if (data.address !== undefined) {
      out.address = data.address === null ? null : data.address.trim();
    }
    if (data.phone !== undefined || data.adminWaNumber !== undefined) {
      const raw = data.phone !== undefined ? data.phone : data.adminWaNumber;
      out.phone = raw === null ? null : raw.trim();
    }
    return out;
  });

const updatePinSchema = z
  .object({
    currentPin: z.string().optional(),
    oldPin: z.string().optional(),
    newPin: z.string().regex(PIN_REGEX, 'PIN baru harus berupa tepat 6 digit angka.'),
  })
  .superRefine((data, ctx) => {
    const resolvedCurrent = data.currentPin ?? data.oldPin ?? '';
    if (!PIN_REGEX.test(resolvedCurrent)) {
      ctx.addIssue({
        code: 'custom',
        path: ['currentPin'],
        message: 'PIN saat ini harus berupa tepat 6 digit angka.',
      });
    }
  })
  .transform((data) => ({
    currentPin: data.currentPin ?? data.oldPin,
    newPin: data.newPin,
  }));

const updateWaSchema = z
  .object({
    waMode: z.enum(['sandbox', 'real']).optional(),
    waGatewayToken: z.union([z.string(), z.null()]).optional(),
    phone: z.union([z.string(), z.null()]).optional(),
    adminWaNumber: z.union([z.string(), z.null()]).optional(),
    testWaNumber: z.union([z.string(), z.null()]).optional(),
  })
  .transform((data) => {
    const out = {};
    if (data.waMode !== undefined) out.waMode = data.waMode;
    if (data.waGatewayToken !== undefined) {
      out.waGatewayToken = data.waGatewayToken;
    }
    if (
      data.phone !== undefined ||
      data.adminWaNumber !== undefined ||
      data.testWaNumber !== undefined
    ) {
      const raw =
        data.phone !== undefined
          ? data.phone
          : data.adminWaNumber !== undefined
            ? data.adminWaNumber
            : data.testWaNumber;
      out.phone = raw === null ? null : raw.trim();
    }
    return out;
  });

const updateTtsSchema = z
  .object({
    ttsProvider: z
      .enum(['elevenlabs', 'webspeech', 'browser'])
      .transform((val) => (val === 'browser' ? 'webspeech' : val))
      .optional(),
    ttsAutoPlay: z.boolean().optional(),
    isMuted: z.boolean().optional(),
  })
  .transform((data) => {
    const out = {};
    if (data.ttsProvider !== undefined) out.ttsProvider = data.ttsProvider;
    if (data.ttsAutoPlay !== undefined) {
      out.ttsAutoPlay = data.ttsAutoPlay;
    } else if (data.isMuted !== undefined) {
      out.ttsAutoPlay = !data.isMuted;
    }
    return out;
  });

export async function getSettings(req, res, next) {
  try {
    const data = await getStoreSettings(req.store.id);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function patchStore(req, res, next) {
  try {
    const parsed = updateStoreSchema.parse(req.body ?? {});
    if (Object.keys(parsed).length === 0) {
      return res.status(400).json({
        success: false,
        code: 'EMPTY_UPDATE',
        message: 'Tidak ada perubahan profil warung yang dikirim.',
      });
    }
    const data = await updateStoreProfile(req.store.id, parsed);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function patchPin(req, res, next) {
  try {
    const parsed = updatePinSchema.parse(req.body ?? {});
    const data = await updateStorePin(req.store.id, parsed);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function patchWa(req, res, next) {
  try {
    const parsed = updateWaSchema.parse(req.body ?? {});
    if (Object.keys(parsed).length === 0) {
      return res.status(400).json({
        success: false,
        code: 'EMPTY_UPDATE',
        message: 'Tidak ada perubahan pengaturan WhatsApp yang dikirim.',
      });
    }
    const data = await updateWaSettings(req.store.id, parsed);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function patchTts(req, res, next) {
  try {
    const parsed = updateTtsSchema.parse(req.body ?? {});
    if (Object.keys(parsed).length === 0) {
      return res.status(400).json({
        success: false,
        code: 'EMPTY_UPDATE',
        message: 'Tidak ada perubahan pengaturan suara (TTS) yang dikirim.',
      });
    }
    const data = await updateTtsSettings(req.store.id, parsed);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function getWaSandbox(req, res, next) {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    const data = await listWaSandboxMessages(req.store.id, { limit });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}
