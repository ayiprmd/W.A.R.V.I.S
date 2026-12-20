import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import { products, stockOpnames } from '../db/schema.js';
import {
  assertValidUuid,
  createHttpError,
  serializeStockOpname,
} from '../utils/serializers.js';

export async function listStockOpnames(storeId, { productId = '', limit = 100 } = {}) {
  const conditions = [eq(stockOpnames.storeId, storeId)];
  if (productId) {
    conditions.push(eq(stockOpnames.productId, assertValidUuid(productId, 'productId')));
  }

  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 100));

  const rows = await db
    .select({
      opname: stockOpnames,
      product: products,
    })
    .from(stockOpnames)
    .innerJoin(products, eq(products.id, stockOpnames.productId))
    .where(and(...conditions))
    .orderBy(desc(stockOpnames.createdAt))
    .limit(safeLimit);

  return rows.map((row) => serializeStockOpname(row.opname, row.product));
}

export async function recordStockOpname(storeId, { items, source = 'manual' }) {
  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError(
      400,
      'EMPTY_OPNAME_ITEMS',
      'Minimal satu produk wajib dikirim untuk stok opname.',
    );
  }

  const normalizedItems = items.map((entry) => ({
    productId: assertValidUuid(entry.productId, 'productId'),
    physicalStock: Number(entry.physicalStock),
    reason: entry.reason ? String(entry.reason).trim() : null,
  }));

  const seenIds = new Set();
  for (const item of normalizedItems) {
    if (seenIds.has(item.productId)) {
      throw createHttpError(
        400,
        'DUPLICATE_PRODUCT_IN_OPNAME',
        'Terdapat produk duplikat dalam satu permintaan stok opname.',
      );
    }
    seenIds.add(item.productId);
  }

  const sortedIds = [...seenIds].sort();

  const created = await db.transaction(async (tx) => {
    const productRows = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.storeId, storeId),
          eq(products.isActive, true),
          inArray(products.id, sortedIds),
        ),
      )
      .for('update');

    const productMap = new Map(productRows.map((p) => [p.id, p]));
    for (const item of normalizedItems) {
      if (!productMap.has(item.productId)) {
        throw createHttpError(
          404,
          'PRODUCT_NOT_FOUND',
          `Produk dengan ID ${item.productId} tidak ditemukan atau tidak aktif.`,
        );
      }
    }

    const savedRows = [];
    const now = new Date();

    for (const item of normalizedItems) {
      const product = productMap.get(item.productId);
      const systemStock = Number(product.stock ?? 0);
      const physicalStock = Math.max(0, Math.floor(item.physicalStock));
      const difference = physicalStock - systemStock;

      const [inserted] = await tx
        .insert(stockOpnames)
        .values({
          storeId,
          productId: product.id,
          systemStock,
          physicalStock,
          difference,
          reason: item.reason || null,
          source,
        })
        .returning();

      await tx
        .update(products)
        .set({ stock: physicalStock, updatedAt: now })
        .where(and(eq(products.id, product.id), eq(products.storeId, storeId)));

      savedRows.push(
        serializeStockOpname(inserted, { ...product, stock: physicalStock }),
      );
    }

    return savedRows;
  });

  return {
    source,
    count: created.length,
    item: created.length === 1 ? created[0] : undefined,
    items: created,
  };
}
