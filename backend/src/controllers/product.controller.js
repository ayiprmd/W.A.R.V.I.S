import { z } from 'zod';
import {
  createProduct,
  findSimilarProducts,
  listProducts,
  softDeleteProduct,
  updateProduct,
} from '../services/product.service.js';
import { parseAliases } from '../utils/serializers.js';

const aliasesInputSchema = z.union([
  z.array(z.string()),
  z.string(),
]);

const optionalNullableString = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed === '' ? null : trimmed;
  });

const createProductSchema = z
  .object({
    sku: z.string().trim().optional(),
    name: z.string().trim().min(1, 'Nama produk wajib diisi.'),
    variant: z.string().trim().optional(),
    aliases: aliasesInputSchema.optional(),
    alias: aliasesInputSchema.optional(),
    category: z.string().trim().min(1).optional(),
    unit: z.string().trim().min(1).optional(),
    sellUnit: z.string().trim().min(1).optional(),
    packUnit: optionalNullableString,
    purchaseUnit: optionalNullableString,
    packConversion: z.coerce.number().int().min(1, 'Isi per kemasan minimal 1.').optional(),
    unitsPerPurchase: z.coerce.number().int().min(1, 'Isi per kemasan minimal 1.').optional(),
    sellPrice: z.coerce.number().int().min(0, 'Harga jual tidak boleh negatif.'),
    costPrice: z.coerce.number().int().min(0, 'Harga modal tidak boleh negatif.').optional(),
    stock: z.coerce.number().int().min(0, 'Stok awal tidak boleh negatif.').optional(),
    minStock: z.coerce.number().int().min(0, 'Batas stok aman tidak boleh negatif.').optional(),
    defaultSupplierId: optionalNullableString,
    supplierId: optionalNullableString,
  })
  .transform((data) => ({
    sku: data.sku,
    name: data.name,
    variant: data.variant || '',
    aliases: parseAliases(data.aliases !== undefined ? data.aliases : data.alias),
    category: data.category || 'Lainnya',
    unit: data.unit || data.sellUnit || 'pcs',
    packUnit: data.packUnit !== undefined ? data.packUnit : data.purchaseUnit ?? null,
    packConversion: data.packConversion ?? data.unitsPerPurchase ?? 1,
    sellPrice: data.sellPrice,
    costPrice: data.costPrice ?? 0,
    stock: data.stock ?? 0,
    minStock: data.minStock ?? 5,
    defaultSupplierId:
      data.defaultSupplierId !== undefined
        ? data.defaultSupplierId
        : data.supplierId ?? null,
  }));

const updateProductSchema = z
  .object({
    sku: z.string().trim().min(1, 'SKU tidak boleh kosong.').optional(),
    name: z.string().trim().min(1, 'Nama produk tidak boleh kosong.').optional(),
    variant: z.union([z.string(), z.null()]).optional(),
    aliases: aliasesInputSchema.optional(),
    alias: aliasesInputSchema.optional(),
    category: z.string().trim().min(1, 'Kategori tidak boleh kosong.').optional(),
    unit: z.string().trim().min(1, 'Satuan jual tidak boleh kosong.').optional(),
    sellUnit: z.string().trim().min(1, 'Satuan jual tidak boleh kosong.').optional(),
    packUnit: optionalNullableString,
    purchaseUnit: optionalNullableString,
    packConversion: z.coerce.number().int().min(1, 'Isi per kemasan minimal 1.').optional(),
    unitsPerPurchase: z.coerce.number().int().min(1, 'Isi per kemasan minimal 1.').optional(),
    sellPrice: z.coerce.number().int().min(0, 'Harga jual tidak boleh negatif.').optional(),
    costPrice: z.coerce.number().int().min(0, 'Harga modal tidak boleh negatif.').optional(),
    minStock: z.coerce.number().int().min(0, 'Batas stok aman tidak boleh negatif.').optional(),
    defaultSupplierId: optionalNullableString,
    supplierId: optionalNullableString,
  })
  .transform((data) => {
    const out = {};
    if (data.sku !== undefined) out.sku = data.sku;
    if (data.name !== undefined) out.name = data.name;
    if (data.variant !== undefined) {
      out.variant = data.variant === null ? null : data.variant.trim();
    }
    if (data.aliases !== undefined || data.alias !== undefined) {
      out.aliases = parseAliases(
        data.aliases !== undefined ? data.aliases : data.alias,
      );
    }
    if (data.category !== undefined) out.category = data.category;
    if (data.unit !== undefined || data.sellUnit !== undefined) {
      out.unit = data.unit || data.sellUnit;
    }
    if (data.packUnit !== undefined || data.purchaseUnit !== undefined) {
      out.packUnit = data.packUnit !== undefined ? data.packUnit : data.purchaseUnit;
    }
    if (data.packConversion !== undefined || data.unitsPerPurchase !== undefined) {
      out.packConversion = data.packConversion ?? data.unitsPerPurchase;
    }
    if (data.sellPrice !== undefined) out.sellPrice = data.sellPrice;
    if (data.costPrice !== undefined) out.costPrice = data.costPrice;
    if (data.minStock !== undefined) out.minStock = data.minStock;
    if (data.defaultSupplierId !== undefined || data.supplierId !== undefined) {
      out.defaultSupplierId =
        data.defaultSupplierId !== undefined
          ? data.defaultSupplierId
          : data.supplierId;
    }
    return out;
  });

export async function getProducts(req, res, next) {
  try {
    const { search = '', category = '', lowStock = '', stockStatus = '' } = req.query;
    const isLowStock =
      String(lowStock).toLowerCase() === 'true' || String(lowStock) === '1';

    const data = await listProducts(req.store.id, {
      search: String(search || ''),
      category: String(category || ''),
      lowStock: isLowStock,
      stockStatus: String(stockStatus || ''),
    });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function getSimilarProducts(req, res, next) {
  try {
    const q = String(req.query.q ?? req.query.search ?? '').trim();
    const limit = req.query.limit ? Number(req.query.limit) : 10;
    const data = await findSimilarProducts(req.store.id, q, { limit });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function postProduct(req, res, next) {
  try {
    const parsed = createProductSchema.parse(req.body ?? {});
    const product = await createProduct(req.store.id, parsed);
    return res.status(201).json(product);
  } catch (err) {
    next(err);
  }
}

export async function patchProduct(req, res, next) {
  try {
    const parsed = updateProductSchema.parse(req.body ?? {});
    if (Object.keys(parsed).length === 0) {
      return res.status(400).json({
        success: false,
        code: 'EMPTY_UPDATE',
        message: 'Tidak ada perubahan produk yang dikirim.',
      });
    }
    const product = await updateProduct(req.store.id, req.params.id, parsed);
    return res.json(product);
  } catch (err) {
    next(err);
  }
}

export async function deleteProduct(req, res, next) {
  try {
    const result = await softDeleteProduct(req.store.id, req.params.id);
    return res.json(result);
  } catch (err) {
    next(err);
  }
}
