import { z } from 'zod';
import {
  cancelTransaction,
  correctTransaction,
  createTransaction,
  listTransactions,
} from '../services/transaction.service.js';

const paymentMethodSchema = z
  .enum(['tunai', 'kasbon', 'cash'])
  .transform((val) => (val === 'cash' ? 'tunai' : val));

const sourceSchema = z.enum(['manual', 'voice']).default('manual');

const createItemSchema = z.object({
  productId: z.string().trim().min(1, 'productId wajib diisi.'),
  qty: z.coerce
    .number()
    .int('Jumlah item harus berupa bilangan bulat.')
    .min(1, 'Jumlah item minimal 1.'),
});

const correctItemSchema = z.object({
  productId: z.string().trim().min(1, 'productId wajib diisi.'),
  qty: z.coerce
    .number()
    .int('Jumlah item harus berupa bilangan bulat.')
    .min(0, 'Jumlah item tidak boleh negatif.'),
});

const optionalDateString = z
  .union([z.string(), z.null()])
  .optional()
  .superRefine((val, ctx) => {
    if (val && Number.isNaN(new Date(val).getTime())) {
      ctx.addIssue({
        code: 'custom',
        message: 'Format tanggal jatuh tempo (dueDate) tidak valid.',
      });
    }
  });

const createTransactionSchema = z
  .object({
    paymentMethod: paymentMethodSchema.default('tunai'),
    items: z.array(createItemSchema).optional().default([]),
    amount: z.coerce.number().int().min(0).optional(),
    customerId: z.union([z.string().trim(), z.null()]).optional(),
    customerName: z.string().trim().optional(),
    customerPhone: z.string().trim().optional(),
    dueDate: optionalDateString,
    source: sourceSchema.optional(),
    notes: z.string().trim().optional(),
    note: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.paymentMethod === 'kasbon' &&
      !data.customerId &&
      !data.customerName
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['customerName'],
        message: 'Transaksi kasbon wajib menyertakan customerId atau customerName.',
      });
    }
    if (data.paymentMethod === 'tunai' && data.items.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['items'],
        message: 'Minimal 1 item produk wajib diisi untuk transaksi tunai.',
      });
    }
    if (
      data.paymentMethod === 'kasbon' &&
      data.items.length === 0 &&
      !(data.amount && data.amount > 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['items'],
        message: 'Minimal 1 item produk atau nominal kasbon wajib diisi.',
      });
    }
  })
  .transform((data) => ({
    paymentMethod: data.paymentMethod,
    items: data.items,
    amount: data.amount ?? 0,
    customerId: data.customerId || null,
    customerName: data.customerName || '',
    customerPhone: data.customerPhone || '',
    dueDate: data.dueDate || null,
    source: data.source || 'manual',
    notes: data.notes ?? data.note ?? '',
  }));

const correctTransactionSchema = z
  .object({
    items: z.array(correctItemSchema).optional(),
    paymentMethod: paymentMethodSchema.optional(),
    amount: z.coerce.number().int().min(1, 'Nominal koreksi minimal Rp 1.').optional(),
    customerId: z.union([z.string().trim(), z.null()]).optional(),
    customerName: z.string().trim().optional(),
    customerPhone: z.string().trim().optional(),
    dueDate: optionalDateString,
    reason: z.string().trim().optional(),
    notes: z.string().trim().optional(),
    note: z.string().trim().optional(),
  })
  .transform((data) => ({
    items: data.items,
    paymentMethod: data.paymentMethod,
    amount: data.amount,
    customerId: data.customerId || null,
    customerName: data.customerName || '',
    customerPhone: data.customerPhone || '',
    dueDate: data.dueDate || null,
    reason: data.reason ?? data.notes ?? data.note ?? '',
  }));

const cancelTransactionSchema = z.object({
  reason: z.string().trim().optional(),
});

export async function getTransactions(req, res, next) {
  try {
    const period = String(req.query.period || 'all');
    const filter = String(req.query.filter ?? req.query.type ?? 'all');
    const search = String(req.query.search || '');

    const data = await listTransactions(req.store.id, {
      period,
      filter,
      search,
    });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function postTransaction(req, res, next) {
  try {
    const parsed = createTransactionSchema.parse(req.body ?? {});
    const trx = await createTransaction(req.store.id, parsed);
    return res.status(201).json(trx);
  } catch (err) {
    next(err);
  }
}

export async function patchCorrectTransaction(req, res, next) {
  try {
    const parsed = correctTransactionSchema.parse(req.body ?? {});
    const hasChanges =
      parsed.items !== undefined ||
      parsed.paymentMethod !== undefined ||
      parsed.amount !== undefined ||
      parsed.customerId !== null ||
      Boolean(parsed.customerName) ||
      Boolean(parsed.dueDate) ||
      Boolean(parsed.reason);

    if (!hasChanges) {
      return res.status(400).json({
        success: false,
        code: 'EMPTY_CORRECTION',
        message: 'Tidak ada data koreksi yang dikirim.',
      });
    }

    const trx = await correctTransaction(req.store.id, req.params.id, parsed);
    return res.json(trx);
  } catch (err) {
    next(err);
  }
}

export async function postCancelTransaction(req, res, next) {
  try {
    const parsed = cancelTransactionSchema.parse(req.body ?? {});
    const trx = await cancelTransaction(req.store.id, req.params.id, parsed);
    return res.json(trx);
  } catch (err) {
    next(err);
  }
}
