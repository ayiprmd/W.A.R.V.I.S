import { z } from 'zod';
import {
  getKasbonSummary,
  recordKasbonPayment,
  sendKasbonReminder,
  updateCustomer,
} from '../services/kasbon.service.js';

const paymentSchema = z
  .object({
    amount: z.coerce
      .number()
      .int('Nominal pembayaran harus berupa bilangan bulat.')
      .min(1, 'Nominal pembayaran minimal Rp 1.'),
    source: z.enum(['manual', 'voice']).default('manual'),
    notes: z.string().trim().optional(),
    note: z.string().trim().optional(),
  })
  .transform((data) => ({
    amount: data.amount,
    source: data.source,
    notes: data.notes ?? data.note ?? '',
  }));

const remindSchema = z
  .object({
    message: z.string().trim().optional(),
  })
  .transform((data) => ({
    customMessage: data.message || '',
  }));

const updateCustomerSchema = z
  .object({
    name: z.string().trim().min(1, 'Nama pelanggan tidak boleh kosong.').optional(),
    phone: z.union([z.string(), z.null()]).optional(),
    whatsappNumber: z.union([z.string(), z.null()]).optional(),
    notes: z.union([z.string(), z.null()]).optional(),
  })
  .transform((data) => {
    const out = {};
    if (data.name !== undefined) out.name = data.name;
    if (data.phone !== undefined || data.whatsappNumber !== undefined) {
      out.phone = data.phone !== undefined ? data.phone : data.whatsappNumber;
    }
    if (data.notes !== undefined) out.notes = data.notes;
    return out;
  });

export async function getKasbon(req, res, next) {
  try {
    const filter = String(req.query.filter || 'all');
    const data = await getKasbonSummary(req.store.id, { filter });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function postKasbonPayment(req, res, next) {
  try {
    const parsed = paymentSchema.parse(req.body ?? {});
    const result = await recordKasbonPayment(
      req.store.id,
      req.params.customerId,
      parsed,
    );
    return res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function postKasbonRemind(req, res, next) {
  try {
    const parsed = remindSchema.parse(req.body ?? {});
    const result = await sendKasbonReminder(
      req.store.id,
      req.params.customerId,
      parsed,
    );
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function patchCustomer(req, res, next) {
  try {
    const parsed = updateCustomerSchema.parse(req.body ?? {});
    if (Object.keys(parsed).length === 0) {
      return res.status(400).json({
        success: false,
        code: 'EMPTY_UPDATE',
        message: 'Tidak ada perubahan data pelanggan yang dikirim.',
      });
    }
    const customer = await updateCustomer(
      req.store.id,
      req.params.id,
      parsed,
    );
    return res.json(customer);
  } catch (err) {
    next(err);
  }
}
