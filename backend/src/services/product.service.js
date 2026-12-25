import { and, asc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  agentAuditLogs,
  products,
  purchaseOrderItems,
  purchaseOrders,
  suppliers,
  transactionItems,
  transactions,
} from '../db/schema.js';
import {
  assertValidUuid,
  createHttpError,
  generateSku,
  isActiveRealSupplier,
  serializeProduct,
} from '../utils/serializers.js';

const FOURTEEN_DAYS_MS = 14 * 24 * 3600 * 1000;

function escapeLikePattern(raw) {
  return String(raw || '').replace(/[\\%_]/g, '\\$&');
}

async function getSales14DaysMap(storeId, productIds = null) {
  const since = new Date(Date.now() - FOURTEEN_DAYS_MS);
  const conditions = [
    eq(transactions.storeId, storeId),
    eq(transactions.type, 'sale'),
    ne(transactions.status, 'dibatalkan'),
    gte(transactions.createdAt, since),
  ];

  if (Array.isArray(productIds) && productIds.length > 0) {
    conditions.push(inArray(transactionItems.productId, productIds));
  }

  const rows = await db
    .select({
      productId: transactionItems.productId,
      totalQty: sql`COALESCE(SUM(${transactionItems.qty}), 0)::int`,
    })
    .from(transactionItems)
    .innerJoin(transactions, eq(transactions.id, transactionItems.transactionId))
    .where(and(...conditions))
    .groupBy(transactionItems.productId);

  const map = new Map();
  for (const row of rows) {
    map.set(row.productId, Number(row.totalQty || 0));
  }
  return map;
}

async function getActiveSuppliersMap(storeId, supplierIds = []) {
  const uniqueIds = [...new Set(supplierIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Map();

  const rows = await db
    .select()
    .from(suppliers)
    .where(
      and(
        eq(suppliers.storeId, storeId),
        eq(suppliers.isActive, true),
        inArray(suppliers.id, uniqueIds),
      ),
    );

  const map = new Map();
  for (const sup of rows) {
    if (isActiveRealSupplier(sup)) {
      map.set(sup.id, sup);
    }
  }
  return map;
}

async function ensureActiveSupplier(tx, storeId, supplierId) {
  if (!supplierId) return null;
  const safeId = assertValidUuid(supplierId, 'defaultSupplierId');
  const [supplier] = await tx
    .select()
    .from(suppliers)
    .where(
      and(
        eq(suppliers.id, safeId),
        eq(suppliers.storeId, storeId),
        eq(suppliers.isActive, true),
      ),
    )
    .limit(1);

  if (!supplier || !isActiveRealSupplier(supplier)) {
    throw createHttpError(
      400,
      'INVALID_SUPPLIER',
      'Supplier default tidak ditemukan atau sudah tidak aktif.',
    );
  }
  return supplier;
}

async function ensureUniqueSku(tx, storeId, candidateName, requestedSku) {
  if (requestedSku && requestedSku.trim()) {
    return requestedSku.trim().toUpperCase();
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = generateSku(candidateName);
    const [existing] = await tx
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.sku, candidate)))
      .limit(1);
    if (!existing) return candidate;
  }

  return `SKU-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export async function listProducts(
  storeId,
  { search = '', category = '', lowStock = false, stockStatus = '' } = {},
) {
  const conditions = [eq(products.storeId, storeId), eq(products.isActive, true)];

  const normalizedCategory = String(category || '').trim();
  const categoryKey = normalizedCategory.toLowerCase();
  if (categoryKey && categoryKey !== 'semua' && categoryKey !== 'all') {
    if (categoryKey === 'minuman') {
      conditions.push(
        sql`LOWER(${products.category}) IN ('air mineral', 'minuman kemasan', 'minuman')`,
      );
    } else {
      conditions.push(
        sql`LOWER(${products.category}) = LOWER(${normalizedCategory})`,
      );
    }
  }

  const normalizedSearch = String(search || '').trim();
  if (normalizedSearch) {
    const pattern = `%${escapeLikePattern(normalizedSearch)}%`;
    conditions.push(
      sql`(
        ${products.name} ILIKE ${pattern} ESCAPE '\\'
        OR COALESCE(${products.variant}, '') ILIKE ${pattern} ESCAPE '\\'
        OR TRIM(CONCAT_WS(' ', ${products.name}, NULLIF(${products.variant}, ''))) ILIKE ${pattern} ESCAPE '\\'
        OR ${products.sku} ILIKE ${pattern} ESCAPE '\\'
        OR EXISTS (
          SELECT 1
          FROM jsonb_array_elements_text(${products.aliases}) AS alias_item
          WHERE alias_item ILIKE ${pattern} ESCAPE '\\'
        )
      )`,
    );
  }

  if (lowStock) {
    conditions.push(sql`${products.stock} <= ${products.minStock}`);
  } else {
    const statusKey = String(stockStatus || '').trim().toLowerCase();
    if (statusKey === 'habis') {
      conditions.push(sql`${products.stock} <= 0`);
    } else if (statusKey === 'menipis') {
      conditions.push(
        sql`${products.stock} > 0 AND ${products.stock} <= ${products.minStock}`,
      );
    } else if (statusKey === 'aman') {
      conditions.push(sql`${products.stock} > ${products.minStock}`);
    }
  }

  const rows = await db
    .select()
    .from(products)
    .where(and(...conditions))
    .orderBy(asc(products.name));

  if (rows.length === 0) return [];

  const productIds = rows.map((p) => p.id);
  const supplierIds = rows.map((p) => p.defaultSupplierId).filter(Boolean);

  const [salesMap, supplierMap] = await Promise.all([
    getSales14DaysMap(storeId, productIds),
    getActiveSuppliersMap(storeId, supplierIds),
  ]);

  return rows.map((product) => {
    const sold14Days = salesMap.get(product.id) || 0;
    const supplier = product.defaultSupplierId
      ? supplierMap.get(product.defaultSupplierId) || null
      : null;
    return serializeProduct(product, { supplier, sold14Days });
  });
}

export async function findSimilarProducts(storeId, query, { limit = 10 } = {}) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];

  const lowerQ = q.toLowerCase();
  const likePattern = `%${escapeLikePattern(lowerQ)}%`;
  const safeLimit = Math.min(20, Math.max(1, Number(limit) || 10));

  const fullNameExpr = sql`TRIM(CONCAT_WS(' ', ${products.name}, NULLIF(${products.variant}, '')))`;
  const fullNameSimExpr = sql`similarity(LOWER(${fullNameExpr}), ${lowerQ})`;
  const nameSimExpr = sql`similarity(LOWER(${products.name}), ${lowerQ})`;
  const aliasSimExpr = sql`COALESCE((
    SELECT MAX(similarity(LOWER(a), ${lowerQ}))
    FROM jsonb_array_elements_text(${products.aliases}) AS a
  ), 0)`;
  const fullNameExactExpr = sql`(LOWER(${fullNameExpr}) = ${lowerQ})`;
  const fullNameContainsExpr = sql`(LOWER(${fullNameExpr}) LIKE ${likePattern} ESCAPE '\\')`;
  const nameContainsExpr = sql`(LOWER(${products.name}) LIKE ${likePattern} ESCAPE '\\')`;
  const aliasContainsExpr = sql`EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(${products.aliases}) AS a
    WHERE LOWER(a) LIKE ${likePattern} ESCAPE '\\'
  )`;
  const bestSimExpr = sql`GREATEST(
    ${fullNameSimExpr},
    ${nameSimExpr},
    ${aliasSimExpr},
    CASE
      WHEN ${fullNameExactExpr} THEN 1.0
      WHEN ${fullNameContainsExpr} THEN 0.80
      WHEN ${nameContainsExpr} THEN 0.72
      WHEN ${aliasContainsExpr} THEN 0.70
      ELSE 0
    END
  )`;

  const rows = await db
    .select({
      product: products,
      similarity: bestSimExpr,
    })
    .from(products)
    .where(
      and(
        eq(products.storeId, storeId),
        eq(products.isActive, true),
        sql`(
          ${fullNameSimExpr} >= 0.25
          OR ${nameSimExpr} >= 0.25
          OR ${aliasSimExpr} >= 0.25
          OR ${fullNameContainsExpr}
          OR ${nameContainsExpr}
          OR ${aliasContainsExpr}
        )`,
      ),
    )
    .orderBy(sql`${bestSimExpr} DESC`, asc(products.name), asc(products.variant))
    .limit(safeLimit);

  if (rows.length === 0) return [];

  const productIds = rows.map((r) => r.product.id);
  const supplierIds = rows.map((r) => r.product.defaultSupplierId).filter(Boolean);

  const [salesMap, supplierMap] = await Promise.all([
    getSales14DaysMap(storeId, productIds),
    getActiveSuppliersMap(storeId, supplierIds),
  ]);

  return rows.map(({ product, similarity }) =>
    serializeProduct(product, {
      supplier: product.defaultSupplierId
        ? supplierMap.get(product.defaultSupplierId) || null
        : null,
      sold14Days: salesMap.get(product.id) || 0,
      similarity: Number(similarity || 0),
    }),
  );
}

export async function getProductById(storeId, productId) {
  const safeId = assertValidUuid(productId, 'productId');
  const [product] = await db
    .select()
    .from(products)
    .where(
      and(
        eq(products.id, safeId),
        eq(products.storeId, storeId),
        eq(products.isActive, true),
      ),
    )
    .limit(1);

  if (!product) {
    throw createHttpError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan.');
  }

  const [salesMap, supplierMap] = await Promise.all([
    getSales14DaysMap(storeId, [product.id]),
    getActiveSuppliersMap(storeId, [product.defaultSupplierId]),
  ]);

  return serializeProduct(product, {
    supplier: product.defaultSupplierId
      ? supplierMap.get(product.defaultSupplierId) || null
      : null,
    sold14Days: salesMap.get(product.id) || 0,
  });
}

export async function createProduct(storeId, payload) {
  const created = await db.transaction(async (tx) => {
    const supplier = payload.defaultSupplierId
      ? await ensureActiveSupplier(tx, storeId, payload.defaultSupplierId)
      : null;

    const sku = await ensureUniqueSku(tx, storeId, payload.name, payload.sku);

    const [inserted] = await tx
      .insert(products)
      .values({
        storeId,
        defaultSupplierId: supplier ? supplier.id : null,
        sku,
        name: payload.name,
        variant: payload.variant || null,
        aliases: payload.aliases,
        category: payload.category,
        unit: payload.unit,
        packUnit: payload.packUnit || null,
        packConversion: payload.packConversion,
        sellPrice: payload.sellPrice,
        costPrice: payload.costPrice,
        stock: payload.stock,
        minStock: payload.minStock,
        isActive: true,
      })
      .returning();

    return { product: inserted, supplier };
  });

  return serializeProduct(created.product, {
    supplier: created.supplier,
    sold14Days: 0,
  });
}

export async function updateProduct(storeId, productId, updates) {
  const safeId = assertValidUuid(productId, 'productId');

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, safeId),
          eq(products.storeId, storeId),
          eq(products.isActive, true),
        ),
      )
      .limit(1);

    if (!existing) {
      throw createHttpError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan.');
    }

    const patch = { updatedAt: new Date() };

    if (updates.sku !== undefined && updates.sku.trim()) {
      patch.sku = updates.sku.trim().toUpperCase();
    }
    if (updates.name !== undefined) patch.name = updates.name;
    if (updates.variant !== undefined) patch.variant = updates.variant || null;
    if (updates.aliases !== undefined) patch.aliases = updates.aliases;
    if (updates.category !== undefined) patch.category = updates.category;
    if (updates.unit !== undefined) patch.unit = updates.unit;
    if (updates.packUnit !== undefined) patch.packUnit = updates.packUnit || null;
    if (updates.packConversion !== undefined) {
      patch.packConversion = updates.packConversion;
    }
    if (updates.sellPrice !== undefined) patch.sellPrice = updates.sellPrice;
    if (updates.costPrice !== undefined) patch.costPrice = updates.costPrice;
    if (updates.minStock !== undefined) patch.minStock = updates.minStock;

    let supplierIdToResolve = existing.defaultSupplierId;
    if (updates.defaultSupplierId !== undefined) {
      if (updates.defaultSupplierId === null) {
        patch.defaultSupplierId = null;
        supplierIdToResolve = null;
      } else {
        const supplier = await ensureActiveSupplier(
          tx,
          storeId,
          updates.defaultSupplierId,
        );
        patch.defaultSupplierId = supplier.id;
        supplierIdToResolve = supplier.id;
      }
    }

    const [saved] = await tx
      .update(products)
      .set(patch)
      .where(and(eq(products.id, safeId), eq(products.storeId, storeId)))
      .returning();

    let supplier = null;
    if (supplierIdToResolve) {
      const [supRow] = await tx
        .select()
        .from(suppliers)
        .where(
          and(
            eq(suppliers.id, supplierIdToResolve),
            eq(suppliers.storeId, storeId),
            eq(suppliers.isActive, true),
          ),
        )
        .limit(1);
      supplier = isActiveRealSupplier(supRow) ? supRow : null;
    }

    return { product: saved, supplier };
  });

  const salesMap = await getSales14DaysMap(storeId, [updated.product.id]);
  return serializeProduct(updated.product, {
    supplier: updated.supplier,
    sold14Days: salesMap.get(updated.product.id) || 0,
  });
}

export async function softDeleteProduct(storeId, productId) {
  const safeId = assertValidUuid(productId, 'productId');

  const deleted = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, safeId),
          eq(products.storeId, storeId),
          eq(products.isActive, true),
        ),
      )
      .limit(1);

    if (!existing) {
      throw createHttpError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan.');
    }

    const activePoItems = await tx
      .select({ poCode: purchaseOrders.poCode })
      .from(purchaseOrderItems)
      .innerJoin(
        purchaseOrders,
        eq(purchaseOrders.id, purchaseOrderItems.purchaseOrderId),
      )
      .where(
        and(
          eq(purchaseOrders.storeId, storeId),
          eq(purchaseOrders.status, 'sent'),
          eq(purchaseOrderItems.productId, safeId),
        ),
      )
      .limit(1);

    if (activePoItems.length > 0) {
      throw createHttpError(
        409,
        'PRODUCT_IN_ACTIVE_PO',
        `Produk masih ada di pesanan aktif ${activePoItems[0].poCode} yang menunggu barang. Selesaikan atau batalkan PO terlebih dahulu.`,
      );
    }

    const [updated] = await tx
      .update(products)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(products.id, safeId), eq(products.storeId, storeId)))
      .returning();

    await tx.insert(agentAuditLogs).values({
      storeId,
      actionSummary: `Menghapus (nonaktifkan) produk ${existing.name}`,
      toolName: 'deleteProduct',
      referenceCode: existing.sku,
      inputSource: 'text',
      rawPrompt: `DELETE /api/products/${safeId}`,
      riskLevel: 'high',
      approvalMethod: 'pin_verified',
      status: 'approved',
      reasoning: 'Soft-delete produk terverifikasi PIN agar histori transaksi tetap utuh.',
      actionPayload: {
        productId: safeId,
        sku: existing.sku,
        name: existing.name,
      },
      payloadBefore: { isActive: true, stock: existing.stock },
      payloadAfter: { isActive: false, stock: updated.stock },
    });

    return updated;
  });

  return {
    ok: true,
    success: true,
    message: `Produk ${deleted.name} berhasil dinonaktifkan.`,
    product: serializeProduct(deleted),
  };
}
