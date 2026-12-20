import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  agentAuditLogs,
  products,
  supplierPriceHistory,
  suppliers,
} from '../db/schema.js';
import {
  assertValidUuid,
  createHttpError,
  isActiveRealSupplier,
  serializePriceHistoryEntry,
  serializeSupplier,
} from '../utils/serializers.js';

async function loadSupplierMeta(storeId, supplierIds) {
  if (!supplierIds || supplierIds.length === 0) {
    return { productCountMap: new Map(), priceHistoryMap: new Map() };
  }

  const [countRows, historyRows] = await Promise.all([
    db
      .select({
        supplierId: products.defaultSupplierId,
        total: sql`COUNT(*)::int`,
      })
      .from(products)
      .where(
        and(
          eq(products.storeId, storeId),
          eq(products.isActive, true),
          inArray(products.defaultSupplierId, supplierIds),
        ),
      )
      .groupBy(products.defaultSupplierId),
    db
      .select({
        entry: supplierPriceHistory,
        product: products,
      })
      .from(supplierPriceHistory)
      .innerJoin(products, eq(products.id, supplierPriceHistory.productId))
      .where(
        and(
          eq(supplierPriceHistory.storeId, storeId),
          inArray(supplierPriceHistory.supplierId, supplierIds),
        ),
      )
      .orderBy(desc(supplierPriceHistory.recordedAt)),
  ]);

  const productCountMap = new Map();
  for (const row of countRows) {
    if (row.supplierId) {
      productCountMap.set(row.supplierId, Number(row.total || 0));
    }
  }

  // Ambil harga referensi terbaru untuk setiap pasangan (supplierId, productId)
  const priceHistoryMap = new Map();
  const seenPairs = new Set();
  for (const row of historyRows) {
    const pairKey = `${row.entry.supplierId}:${row.entry.productId}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const list = priceHistoryMap.get(row.entry.supplierId) || [];
    list.push(serializePriceHistoryEntry(row.entry, row.product));
    priceHistoryMap.set(row.entry.supplierId, list);
  }

  return { productCountMap, priceHistoryMap };
}

export async function listSuppliers(storeId, { sector = '' } = {}) {
  const rows = await db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.storeId, storeId), eq(suppliers.isActive, true)))
    .orderBy(asc(suppliers.name));

  const normalizedSector = String(sector || '').trim().toLowerCase();

  const visibleSuppliers = rows.filter((sup) => {
    if (!isActiveRealSupplier(sup)) return false;
    if (!normalizedSector || normalizedSector === 'semua' || normalizedSector === 'all') {
      return true;
    }
    const categories = Array.isArray(sup.specialtyCategories)
      ? sup.specialtyCategories
      : [];
    return categories.some((cat) => String(cat).toLowerCase() === normalizedSector);
  });

  if (visibleSuppliers.length === 0) return [];

  const supplierIds = visibleSuppliers.map((s) => s.id);
  const { productCountMap, priceHistoryMap } = await loadSupplierMeta(
    storeId,
    supplierIds,
  );

  return visibleSuppliers.map((sup) =>
    serializeSupplier(sup, {
      productCount: productCountMap.get(sup.id) || 0,
      lastKnownPrices: priceHistoryMap.get(sup.id) || [],
    }),
  );
}

export async function createSupplier(storeId, payload) {
  const [inserted] = await db
    .insert(suppliers)
    .values({
      storeId,
      name: payload.name,
      whatsappNumber: payload.whatsappNumber,
      specialtyCategories: payload.specialtyCategories,
      notes: payload.notes || null,
      isActive: true,
    })
    .returning();

  return serializeSupplier(inserted, {
    productCount: 0,
    lastKnownPrices: [],
  });
}

export async function updateSupplier(storeId, supplierId, updates) {
  const safeId = assertValidUuid(supplierId, 'supplierId');

  const [existing] = await db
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

  if (!existing || !isActiveRealSupplier(existing)) {
    throw createHttpError(404, 'SUPPLIER_NOT_FOUND', 'Supplier tidak ditemukan.');
  }

  const patch = { updatedAt: new Date() };
  if (updates.name !== undefined) patch.name = updates.name;
  if (updates.whatsappNumber !== undefined) {
    patch.whatsappNumber = updates.whatsappNumber;
  }
  if (updates.specialtyCategories !== undefined) {
    patch.specialtyCategories = updates.specialtyCategories;
  }
  if (updates.notes !== undefined) patch.notes = updates.notes || null;

  const [saved] = await db
    .update(suppliers)
    .set(patch)
    .where(and(eq(suppliers.id, safeId), eq(suppliers.storeId, storeId)))
    .returning();

  // Sinkronkan kartu pending draftPurchaseOrder / sendPurchaseOrderWA milik supplier ini
  // agar selalu menampilkan nomor WA & nama supplier terbaru.
  if (updates.whatsappNumber !== undefined || updates.name !== undefined) {
    const pendingPoCards = await db
      .select()
      .from(agentAuditLogs)
      .where(
        and(
          eq(agentAuditLogs.storeId, storeId),
          eq(agentAuditLogs.status, 'pending'),
          inArray(agentAuditLogs.toolName, [
            'draftPurchaseOrder',
            'sendPurchaseOrderWA',
          ]),
        ),
      );

    for (const row of pendingPoCards) {
      const payload =
        row.actionPayload && typeof row.actionPayload === 'object'
          ? row.actionPayload
          : null;
      if (!payload || payload.supplierId !== saved.id) continue;

      const prevCardArgs =
        payload.cardArgs && typeof payload.cardArgs === 'object'
          ? payload.cardArgs
          : {};
      const nextPayload = {
        ...payload,
        supplierName: saved.name,
        ...(row.toolName === 'sendPurchaseOrderWA'
          ? { supplierPhone: saved.whatsappNumber }
          : {}),
        ...(row.toolName === 'draftPurchaseOrder'
          ? { cardTitle: `Draf PO · ${saved.name}` }
          : {}),
        cardArgs: {
          ...prevCardArgs,
          supplierName: saved.name,
          supplierPhone: saved.whatsappNumber,
        },
      };

      await db
        .update(agentAuditLogs)
        .set({ actionPayload: nextPayload })
        .where(
          and(eq(agentAuditLogs.id, row.id), eq(agentAuditLogs.storeId, storeId)),
        );
    }
  }

  const { productCountMap, priceHistoryMap } = await loadSupplierMeta(storeId, [
    saved.id,
  ]);

  return serializeSupplier(saved, {
    productCount: productCountMap.get(saved.id) || 0,
    lastKnownPrices: priceHistoryMap.get(saved.id) || [],
  });
}

export async function softDeleteSupplier(storeId, supplierId) {
  const safeId = assertValidUuid(supplierId, 'supplierId');

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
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

    if (!existing || !isActiveRealSupplier(existing)) {
      throw createHttpError(404, 'SUPPLIER_NOT_FOUND', 'Supplier tidak ditemukan.');
    }

    const detachedProducts = await tx
      .update(products)
      .set({ defaultSupplierId: null, updatedAt: new Date() })
      .where(
        and(
          eq(products.storeId, storeId),
          eq(products.defaultSupplierId, safeId),
        ),
      )
      .returning({ id: products.id });

    const [updated] = await tx
      .update(suppliers)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(suppliers.id, safeId), eq(suppliers.storeId, storeId)))
      .returning();

    await tx.insert(agentAuditLogs).values({
      storeId,
      actionSummary: `Menghapus (nonaktifkan) supplier ${existing.name}`,
      toolName: 'deleteSupplier',
      referenceCode: existing.whatsappNumber,
      inputSource: 'text',
      rawPrompt: `DELETE /api/suppliers/${safeId}`,
      riskLevel: 'high',
      approvalMethod: 'pin_verified',
      status: 'approved',
      reasoning:
        'Soft-delete supplier terverifikasi PIN dan melepaskan referensi supplier default pada produk terkait.',
      actionPayload: {
        supplierId: safeId,
        name: existing.name,
        detachedProductsCount: detachedProducts.length,
      },
      payloadBefore: { isActive: true },
      payloadAfter: {
        isActive: false,
        detachedProductsCount: detachedProducts.length,
      },
    });

    return { updated, detachedProductsCount: detachedProducts.length };
  });

  return {
    ok: true,
    success: true,
    message: `Supplier ${result.updated.name} berhasil dinonaktifkan.`,
    detachedProductsCount: result.detachedProductsCount,
    supplier: serializeSupplier(result.updated),
  };
}
