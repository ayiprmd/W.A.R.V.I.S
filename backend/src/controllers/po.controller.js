import { z } from 'zod';
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  directReceivePurchaseOrder,
  listPurchaseOrders,
  receivePurchaseOrder,
  sendPurchaseOrder,
  updatePurchaseOrderDraft,
} from '../services/po.service.js';

const poItemSchema = z.object({
  productId: z.string().trim().min(1, 'productId wajib diisi.'),
  qtyPacks: z.coerce
    .number()
    .int('Jumlah pesanan harus berupa bilangan bulat.')
    .min(1, 'Jumlah pesanan minimal 1 kemasan.'),
  packUnit: z.string().trim().min(1).optional(),
  packConversion: z.coerce.number().int().min(1).optional(),
});

const createPoSchema = z.object({
  supplierId: z.string().trim().min(1, 'supplierId wajib diisi.'),
  items: z.array(poItemSchema).min(1, 'Minimal 1 item produk wajib diisi.'),
  waMessageDraft: z.string().trim().optional(),
  waMessage: z.string().trim().optional(),
});

const updatePoSchema = z.object({
  items: z.array(poItemSchema).min(1, 'Minimal 1 item produk wajib diisi.').optional(),
  waMessageDraft: z.string().trim().optional(),
  waMessage: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

const receiveItemSchema = z
  .object({
    productId: z.string().trim().min(1, 'productId wajib diisi.'),
    receivedQtyPacks: z.coerce
      .number()
      .int('Jumlah diterima harus berupa bilangan bulat.')
      .min(0, 'Jumlah diterima tidak boleh negatif.')
      .optional(),
    qtyReceivedNow: z.coerce
      .number()
      .int('Jumlah diterima harus berupa bilangan bulat.')
      .min(0, 'Jumlah diterima tidak boleh negatif.')
      .optional(),
    actualUnitPrice: z.coerce
      .number()
      .int('Harga beli aktual harus berupa bilangan bulat.')
      .min(0, 'Harga beli aktual tidak boleh negatif.')
      .nullable()
      .optional(),
    pricePerPurchaseUnit: z.coerce
      .number()
      .int('Harga beli aktual harus berupa bilangan bulat.')
      .min(0, 'Harga beli aktual tidak boleh negatif.')
      .nullable()
      .optional(),
    unitsPerPack: z.coerce.number().int().min(1).nullable().optional(),
    unitsPerPurchase: z.coerce.number().int().min(1).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.receivedQtyPacks === undefined &&
      data.qtyReceivedNow === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['receivedQtyPacks'],
        message: 'receivedQtyPacks atau qtyReceivedNow wajib diisi.',
      });
    }
  })
  .transform((data) => ({
    productId: data.productId,
    receivedQtyPacks: data.receivedQtyPacks,
    qtyReceivedNow: data.qtyReceivedNow,
    unitsPerPack:
      data.unitsPerPack !== undefined && data.unitsPerPack !== null
        ? data.unitsPerPack
        : data.unitsPerPurchase ?? null,
    actualUnitPrice:
      data.actualUnitPrice !== undefined
        ? data.actualUnitPrice
        : data.pricePerPurchaseUnit ?? null,
  }));

const receivePoSchema = z.object({
  items: z
    .array(receiveItemSchema)
    .min(1, 'Minimal 1 item diterima wajib dikirim.'),
  actualTotal: z.coerce
    .number()
    .int('Total aktual harus berupa bilangan bulat.')
    .min(0, 'Total aktual tidak boleh negatif.')
    .nullable()
    .optional(),
});

const directReceiveItemSchema = z
  .object({
    productId: z.string().trim().min(1, 'productId wajib diisi.'),
    qty: z.coerce.number().int('Jumlah barang harus bilangan bulat.').min(1, 'Jumlah minimal 1.').optional(),
    qtyPacks: z.coerce.number().int('Jumlah barang harus bilangan bulat.').min(1, 'Jumlah minimal 1.').optional(),
    usePurchaseUnit: z.boolean().optional().default(true),
    packUnit: z.string().trim().min(1).nullable().optional(),
    unitsPerPack: z.coerce.number().int().min(1).nullable().optional(),
    unitsPerPurchase: z.coerce.number().int().min(1).nullable().optional(),
    pricePerUnit: z.coerce.number().int().min(0).nullable().optional(),
    pricePerPurchaseUnit: z.coerce.number().int().min(0).nullable().optional(),
    actualUnitPrice: z.coerce.number().int().min(0).nullable().optional(),
    newCostPerSellUnit: z.coerce.number().int().min(0).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.qty === undefined && data.qtyPacks === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['qty'],
        message: 'Jumlah barang masuk (qty) wajib diisi.',
      });
    }
  })
  .transform((data) => ({
    productId: data.productId,
    qty: data.qty ?? data.qtyPacks,
    usePurchaseUnit: data.usePurchaseUnit,
    packUnit: data.packUnit ? data.packUnit.trim() : null,
    unitsPerPack:
      data.unitsPerPack !== undefined && data.unitsPerPack !== null
        ? data.unitsPerPack
        : data.unitsPerPurchase ?? null,
    pricePerUnit:
      data.pricePerUnit !== undefined
        ? data.pricePerUnit
        : data.pricePerPurchaseUnit !== undefined
          ? data.pricePerPurchaseUnit
          : data.actualUnitPrice ?? null,
    newCostPerSellUnit: data.newCostPerSellUnit ?? null,
  }));

const directReceivePoSchema = z.object({
  supplierId: z.union([z.string().trim(), z.null()]).optional(),
  items: z
    .array(directReceiveItemSchema)
    .min(1, 'Minimal 1 barang masuk wajib diisi.'),
  actualTotal: z.coerce
    .number()
    .int('Total aktual harus berupa bilangan bulat.')
    .min(0, 'Total aktual tidak boleh negatif.')
    .nullable()
    .optional(),
  notes: z.string().trim().optional(),
});

export async function getPurchaseOrders(req, res, next) {
  try {
    const status = String(req.query.status || 'all');
    const data = await listPurchaseOrders(req.store.id, { status });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function postPurchaseOrder(req, res, next) {
  try {
    const parsed = createPoSchema.parse(req.body ?? {});
    const po = await createPurchaseOrder(req.store.id, {
      supplierId: parsed.supplierId,
      items: parsed.items,
      waMessageDraft: parsed.waMessageDraft ?? parsed.waMessage ?? '',
    });
    return res.status(201).json(po);
  } catch (err) {
    next(err);
  }
}

export async function patchPurchaseOrder(req, res, next) {
  try {
    const parsed = updatePoSchema.parse(req.body ?? {});
    const waMessageDraft = parsed.waMessageDraft ?? parsed.waMessage;
    if (
      parsed.items === undefined &&
      waMessageDraft === undefined &&
      parsed.notes === undefined
    ) {
      return res.status(400).json({
        success: false,
        code: 'EMPTY_UPDATE',
        message: 'Tidak ada perubahan PO yang dikirim.',
      });
    }

    const po = await updatePurchaseOrderDraft(req.store.id, req.params.id, {
      items: parsed.items,
      waMessageDraft,
      notes: parsed.notes,
    });
    return res.json(po);
  } catch (err) {
    next(err);
  }
}

export async function postSendPurchaseOrder(req, res, next) {
  try {
    const po = await sendPurchaseOrder(req.store.id, req.params.id);
    return res.json(po);
  } catch (err) {
    next(err);
  }
}

export async function postReceivePurchaseOrder(req, res, next) {
  try {
    const parsed = receivePoSchema.parse(req.body ?? {});
    const po = await receivePurchaseOrder(req.store.id, req.params.id, {
      items: parsed.items,
      actualTotal: parsed.actualTotal ?? undefined,
    });
    return res.json(po);
  } catch (err) {
    next(err);
  }
}

export async function postCancelPurchaseOrder(req, res, next) {
  try {
    const po = await cancelPurchaseOrder(req.store.id, req.params.id);
    return res.json(po);
  } catch (err) {
    next(err);
  }
}

export async function postDirectReceivePurchaseOrder(req, res, next) {
  try {
    const parsed = directReceivePoSchema.parse(req.body ?? {});
    const po = await directReceivePurchaseOrder(req.store.id, {
      supplierId: parsed.supplierId || null,
      items: parsed.items,
      actualTotal: parsed.actualTotal ?? 0,
      notes: parsed.notes || '',
    });
    return res.status(201).json(po);
  } catch (err) {
    next(err);
  }
}
