import { z } from 'zod';
import {
  createSupplier,
  listSuppliers,
  softDeleteSupplier,
  updateSupplier,
} from '../services/supplier.service.js';
import {
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  parseStringArray,
} from '../utils/serializers.js';

const categoriesInputSchema = z.union([z.array(z.string()), z.string()]);

const createSupplierSchema = z
  .object({
    name: z.string().trim().min(1, 'Nama supplier wajib diisi.'),
    whatsappNumber: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    specialtyCategories: categoriesInputSchema.optional(),
    notes: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    const rawPhone = data.whatsappNumber ?? data.phone ?? '';
    const normalized = normalizeWhatsAppNumber(rawPhone);
    if (!rawPhone || !isValidWhatsAppNumber(normalized)) {
      ctx.addIssue({
        code: 'custom',
        path: ['whatsappNumber'],
        message: 'Format nomor WhatsApp tidak valid. Gunakan awalan 08... atau 628....',
      });
    }
  })
  .transform((data) => ({
    name: data.name,
    whatsappNumber: normalizeWhatsAppNumber(data.whatsappNumber ?? data.phone),
    specialtyCategories: parseStringArray(data.specialtyCategories),
    notes: data.notes || '',
  }));

const updateSupplierSchema = z
  .object({
    name: z.string().trim().min(1, 'Nama supplier tidak boleh kosong.').optional(),
    whatsappNumber: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    specialtyCategories: categoriesInputSchema.optional(),
    notes: z.union([z.string(), z.null()]).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.whatsappNumber !== undefined || data.phone !== undefined) {
      const rawPhone = data.whatsappNumber ?? data.phone ?? '';
      const normalized = normalizeWhatsAppNumber(rawPhone);
      if (!rawPhone || !isValidWhatsAppNumber(normalized)) {
        ctx.addIssue({
          code: 'custom',
          path: ['whatsappNumber'],
          message: 'Format nomor WhatsApp tidak valid. Gunakan awalan 08... atau 628....',
        });
      }
    }
  })
  .transform((data) => {
    const out = {};
    if (data.name !== undefined) out.name = data.name;
    if (data.whatsappNumber !== undefined || data.phone !== undefined) {
      out.whatsappNumber = normalizeWhatsAppNumber(
        data.whatsappNumber ?? data.phone,
      );
    }
    if (data.specialtyCategories !== undefined) {
      out.specialtyCategories = parseStringArray(data.specialtyCategories);
    }
    if (data.notes !== undefined) {
      out.notes = data.notes === null ? null : data.notes.trim();
    }
    return out;
  });

export async function getSuppliers(req, res, next) {
  try {
    const sector = String(req.query.sector || '');
    const data = await listSuppliers(req.store.id, { sector });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function postSupplier(req, res, next) {
  try {
    const parsed = createSupplierSchema.parse(req.body ?? {});
    const supplier = await createSupplier(req.store.id, parsed);
    return res.status(201).json(supplier);
  } catch (err) {
    next(err);
  }
}

export async function patchSupplier(req, res, next) {
  try {
    const parsed = updateSupplierSchema.parse(req.body ?? {});
    if (Object.keys(parsed).length === 0) {
      return res.status(400).json({
        success: false,
        code: 'EMPTY_UPDATE',
        message: 'Tidak ada perubahan supplier yang dikirim.',
      });
    }
    const supplier = await updateSupplier(req.store.id, req.params.id, parsed);
    return res.json(supplier);
  } catch (err) {
    next(err);
  }
}

export async function deleteSupplier(req, res, next) {
  try {
    const result = await softDeleteSupplier(req.store.id, req.params.id);
    return res.json(result);
  } catch (err) {
    next(err);
  }
}
