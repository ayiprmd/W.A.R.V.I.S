import { z } from 'zod';
import {
  listStockOpnames,
  recordStockOpname,
} from '../services/opname.service.js';

const sourceSchema = z.enum(['manual', 'voice']).default('manual');

const opnameItemSchema = z.object({
  productId: z.string().trim().min(1, 'productId wajib diisi.'),
  physicalStock: z.coerce
    .number()
    .int('Stok fisik harus berupa bilangan bulat.')
    .min(0, 'Stok fisik tidak boleh negatif.'),
  reason: z.union([z.string(), z.null()]).optional(),
});

const batchOpnameSchema = z.object({
  items: z.array(opnameItemSchema).min(1, 'Minimal satu item opname wajib diisi.'),
  reason: z.union([z.string(), z.null()]).optional(),
  source: sourceSchema.optional(),
});

const singleOpnameSchema = z.object({
  productId: z.string().trim().min(1, 'productId wajib diisi.'),
  physicalStock: z.coerce
    .number()
    .int('Stok fisik harus berupa bilangan bulat.')
    .min(0, 'Stok fisik tidak boleh negatif.'),
  reason: z.union([z.string(), z.null()]).optional(),
  source: sourceSchema.optional(),
});

export async function getStockOpnames(req, res, next) {
  try {
    const productId = String(req.query.productId || '').trim();
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    const data = await listStockOpnames(req.store.id, { productId, limit });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function postStockOpname(req, res, next) {
  try {
    const body = req.body ?? {};
    let items;
    let source = 'manual';

    if (Array.isArray(body.items)) {
      const parsed = batchOpnameSchema.parse(body);
      source = parsed.source || 'manual';
      const fallbackReason =
        typeof parsed.reason === 'string' && parsed.reason.trim()
          ? parsed.reason.trim()
          : null;
      items = parsed.items.map((item) => ({
        productId: item.productId,
        physicalStock: item.physicalStock,
        reason:
          typeof item.reason === 'string' && item.reason.trim()
            ? item.reason.trim()
            : fallbackReason,
      }));
    } else {
      const parsed = singleOpnameSchema.parse(body);
      source = parsed.source || 'manual';
      items = [
        {
          productId: parsed.productId,
          physicalStock: parsed.physicalStock,
          reason:
            typeof parsed.reason === 'string' && parsed.reason.trim()
              ? parsed.reason.trim()
              : null,
        },
      ];
    }

    const result = await recordStockOpname(req.store.id, { items, source });
    return res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}
