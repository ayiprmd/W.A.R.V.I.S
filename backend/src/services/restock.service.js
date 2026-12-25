import { and, asc, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  products,
  purchaseOrderItems,
  purchaseOrders,
  supplierPriceHistory,
  suppliers,
  transactionItems,
  transactions,
} from '../db/schema.js';
import {
  formatProductDisplayName,
  isActiveRealSupplier,
  serializePriceHistoryEntry,
  serializeSupplierSummary,
} from '../utils/serializers.js';

const FOURTEEN_DAYS_MS = 14 * 24 * 3600 * 1000;

/**
 * Konversi harga referensi dari baris supplier_price_history ke satuan packUnit produk.
 */
function normalizePriceToPackUnit(entry, product) {
  const unitPrice = Number(entry.unitPrice || 0);
  const packConversion = Math.max(1, Number(product.packConversion || 1));
  const entryLabel = String(entry.unitLabel || '').toLowerCase();
  const packLabel = String(product.packUnit || product.unit || '').toLowerCase();
  const baseLabel = String(product.unit || '').toLowerCase();

  if (!packLabel || entryLabel === packLabel) {
    return unitPrice;
  }
  if (entryLabel === baseLabel && packConversion > 1) {
    return unitPrice * packConversion;
  }
  return unitPrice;
}

/**
 * 3-Tier Supplier Matching per produk:
 * - Tier 1: Riwayat harga di supplier_price_history (supplier aktif termurah / terbaru).
 * - Tier 2: defaultSupplierId aktif atau kecocokan kategori dengan specialtyCategories.
 * - Tier 3: Tidak ada supplier cocok (null).
 */
function matchSupplier3Tier(product, activeSuppliers, latestPriceByProduct) {
  // Tier 1: dari riwayat harga terbaru per supplier aktif
  const priceCandidates = (latestPriceByProduct.get(product.id) || []).filter(
    (item) => isActiveRealSupplier(item.supplier),
  );

  if (priceCandidates.length > 0) {
    priceCandidates.sort((a, b) => {
      const priceA = normalizePriceToPackUnit(a.entry, product);
      const priceB = normalizePriceToPackUnit(b.entry, product);
      if (priceA !== priceB) return priceA - priceB;
      return (
        new Date(b.entry.recordedAt).getTime() -
        new Date(a.entry.recordedAt).getTime()
      );
    });

    const winner = priceCandidates[0];
    const refUnitPrice = normalizePriceToPackUnit(winner.entry, product);
    return {
      matchedTier: 1,
      supplier: winner.supplier,
      refUnitPrice,
      referencePrice: serializePriceHistoryEntry(winner.entry, product),
      matchNote: `Riwayat harga terakhir Rp ${refUnitPrice.toLocaleString('id-ID')}/${product.packUnit || product.unit}.`,
    };
  }

  // Tier 2: defaultSupplierId aktif, lalu kecocokan kategori -> specialtyCategories
  if (product.defaultSupplierId) {
    const linked = activeSuppliers.find(
      (sup) => sup.id === product.defaultSupplierId,
    );
    if (linked) {
      return {
        matchedTier: 2,
        supplier: linked,
        refUnitPrice: null,
        referencePrice: null,
        matchNote: `Cocok berdasarkan supplier default ${linked.name} (belum ada riwayat harga).`,
      };
    }
  }

  const productCategory = String(product.category || '').trim().toLowerCase();
  const sectorMatch = activeSuppliers.find((sup) => {
    const categories = Array.isArray(sup.specialtyCategories)
      ? sup.specialtyCategories
      : [];
    return categories.some(
      (cat) => String(cat || '').trim().toLowerCase() === productCategory,
    );
  });

  if (sectorMatch) {
    return {
      matchedTier: 2,
      supplier: sectorMatch,
      refUnitPrice: null,
      referencePrice: null,
      matchNote: `Cocok berdasarkan sektor khusus ${product.category} (belum ada riwayat harga).`,
    };
  }

  // Tier 3: belum ada supplier yang cocok
  return {
    matchedTier: 3,
    supplier: null,
    refUnitPrice: null,
    referencePrice: null,
    matchNote:
      'Belum ada supplier cocok untuk produk ini. Pilih atau tambahkan supplier terlebih dahulu.',
  };
}

export async function getRestockRecommendations(storeId) {
  const since14d = new Date(Date.now() - FOURTEEN_DAYS_MS);

  const [activeProducts, supplierRows, salesRows, openPoRows, priceHistoryRows] =
    await Promise.all([
      db
        .select()
        .from(products)
        .where(and(eq(products.storeId, storeId), eq(products.isActive, true)))
        .orderBy(asc(products.name)),
      db
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.storeId, storeId), eq(suppliers.isActive, true)))
        .orderBy(asc(suppliers.name)),
      db
        .select({
          productId: transactionItems.productId,
          totalQty: sql`COALESCE(SUM(${transactionItems.qty}), 0)::int`,
        })
        .from(transactionItems)
        .innerJoin(transactions, eq(transactions.id, transactionItems.transactionId))
        .where(
          and(
            eq(transactions.storeId, storeId),
            eq(transactions.type, 'sale'),
            ne(transactions.status, 'dibatalkan'),
            gte(transactions.createdAt, since14d),
          ),
        )
        .groupBy(transactionItems.productId),
      db
        .select({
          poId: purchaseOrders.id,
          poCode: purchaseOrders.poCode,
          poStatus: purchaseOrders.status,
          poCreatedAt: purchaseOrders.createdAt,
          supplierId: purchaseOrders.supplierId,
          productId: purchaseOrderItems.productId,
          qtyPacks: purchaseOrderItems.qtyPacks,
          receivedQtyPacks: purchaseOrderItems.receivedQtyPacks,
        })
        .from(purchaseOrders)
        .innerJoin(
          purchaseOrderItems,
          eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id),
        )
        .where(
          and(
            eq(purchaseOrders.storeId, storeId),
            eq(purchaseOrders.status, 'sent'),
          ),
        )
        .orderBy(desc(purchaseOrders.createdAt)),
      db
        .select()
        .from(supplierPriceHistory)
        .where(eq(supplierPriceHistory.storeId, storeId))
        .orderBy(desc(supplierPriceHistory.recordedAt)),
    ]);

  const activeSuppliers = supplierRows.filter(isActiveRealSupplier);
  const supplierById = new Map(supplierRows.map((s) => [s.id, s]));

  const salesMap = new Map();
  for (const row of salesRows) {
    salesMap.set(row.productId, Number(row.totalQty || 0));
  }

  // Simpan riwayat harga terbaru per (productId, supplierId)
  const latestPriceByProduct = new Map();
  const seenPairs = new Set();
  for (const entry of priceHistoryRows) {
    const supplier = supplierById.get(entry.supplierId);
    if (!isActiveRealSupplier(supplier)) continue;
    const pairKey = `${entry.productId}:${entry.supplierId}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const list = latestPriceByProduct.get(entry.productId) || [];
    list.push({ entry, supplier });
    latestPriceByProduct.set(entry.productId, list);
  }

  // Peta produk yang sudah memiliki PO aktif (status 'sent')
  const openPoByProduct = new Map();
  for (const row of openPoRows) {
    if (!openPoByProduct.has(row.productId)) {
      const sup = supplierById.get(row.supplierId);
      const isPartial =
        Number(row.receivedQtyPacks || 0) > 0 &&
        Number(row.receivedQtyPacks || 0) < Number(row.qtyPacks || 0);
      openPoByProduct.set(row.productId, {
        poId: row.poId,
        poCode: row.poCode,
        supplierName: sup?.name || '',
        createdAt: row.poCreatedAt,
        status: row.poStatus,
        displayStatus: isPartial ? 'partial' : 'waiting',
      });
    }
  }

  const recommendations = [];
  const alreadyOrdered = [];
  let lowStockTotalCount = 0;

  for (const product of activeProducts) {
    const stock = Number(product.stock || 0);
    const minStock = Number(product.minStock || 0);
    const sold14Days = salesMap.get(product.id) || 0;
    const salesVelocityPerDay = Number((sold14Days / 14).toFixed(2));
    const daysUntilOut =
      salesVelocityPerDay > 0
        ? Math.max(0, Math.floor(stock / salesVelocityPerDay))
        : null;

    const isCritical =
      stock <= 0 || stock <= minStock || (daysUntilOut !== null && daysUntilOut <= 3);

    if (!isCritical) continue;
    lowStockTotalCount += 1;

    const displayName = formatProductDisplayName(product.name, product.variant);
    const existingPo = openPoByProduct.get(product.id);
    if (existingPo) {
      alreadyOrdered.push({
        productId: product.id,
        sku: product.sku,
        productName: displayName,
        variant: product.variant || '',
        category: product.category,
        stock,
        minStock,
        unit: product.unit,
        sellUnit: product.unit,
        salesVelocityPerDay,
        daysUntilOut,
        ...existingPo,
      });
      continue;
    }

    const packUnit = product.packUnit || product.unit;
    const packConversion = Math.max(1, Number(product.packConversion || 1));
    const targetUnits = Math.max(
      minStock * 2 - stock,
      Math.ceil(salesVelocityPerDay * 5),
      packConversion,
    );
    const suggestedPurchaseQty = Math.max(
      1,
      Math.ceil(targetUnits / packConversion),
    );
    const suggestedBaseUnits = suggestedPurchaseQty * packConversion;

    const match = matchSupplier3Tier(
      product,
      activeSuppliers,
      latestPriceByProduct,
    );
    const supplierSummary = match.supplier
      ? serializeSupplierSummary(match.supplier)
      : null;

    const estimatedSubtotal =
      match.refUnitPrice !== null
        ? match.refUnitPrice * suggestedPurchaseQty
        : null;

    recommendations.push({
      productId: product.id,
      sku: product.sku,
      productName: displayName,
      variant: product.variant || '',
      category: product.category,
      stock,
      minStock,
      stockStatus: stock <= 0 ? 'habis' : 'menipis',
      unit: product.unit,
      sellUnit: product.unit,
      packUnit,
      purchaseUnit: packUnit,
      packConversion,
      unitsPerPurchase: packConversion,
      sold14Days,
      salesVelocityPerDay,
      daysUntilOut,
      estDaysLeft: daysUntilOut ?? 0,
      suggestedPackQty: suggestedPurchaseQty,
      suggestedPurchaseQty,
      suggestedBaseUnits,
      matchedTier: match.matchedTier,
      matchTier: match.matchedTier,
      matchNote: match.matchNote,
      noSupplier: match.matchedTier === 3,
      recommendedSupplier: supplierSummary,
      supplier: supplierSummary,
      refUnitPrice: match.refUnitPrice,
      referencePrice: match.referencePrice,
      estimatedSubtotal,
    });
  }

  // Urutkan: stok habis dulu, lalu estimasi hari paling sedikit, lalu tier
  recommendations.sort((a, b) => {
    if ((a.stock <= 0) !== (b.stock <= 0)) return a.stock <= 0 ? -1 : 1;
    const daysA = a.daysUntilOut ?? 999;
    const daysB = b.daysUntilOut ?? 999;
    if (daysA !== daysB) return daysA - daysB;
    return a.productName.localeCompare(b.productName, 'id');
  });

  return {
    summary: {
      lowStockTotalCount,
      recommendationCount: recommendations.length,
      alreadyOrderedCount: alreadyOrdered.length,
      tier1Count: recommendations.filter((r) => r.matchedTier === 1).length,
      tier2Count: recommendations.filter((r) => r.matchedTier === 2).length,
      tier3Count: recommendations.filter((r) => r.matchedTier === 3).length,
    },
    recommendations,
    alreadyOrdered,
  };
}
