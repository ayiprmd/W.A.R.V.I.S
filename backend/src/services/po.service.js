import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  agentAuditLogs,
  products,
  purchaseOrderItems,
  purchaseOrders,
  stores,
  supplierPriceHistory,
  suppliers,
  waSandboxMessages,
} from '../db/schema.js';
import {
  assertValidUuid,
  buildWhatsAppMeUrl,
  createHttpError,
  formatProductDisplayName,
  formatRupiahPlain,
  isActiveRealSupplier,
  serializePurchaseOrder,
  serializePurchaseOrderItem,
} from '../utils/serializers.js';

export async function generateNextPoCode(tx, storeId) {
  const year = new Date().getFullYear();
  const prefix = `PO-${year}-`;

  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${storeId}:po`}))`);

  const rows = await tx
    .select({ poCode: purchaseOrders.poCode })
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.storeId, storeId),
        sql`${purchaseOrders.poCode} LIKE ${`${prefix}%`}`,
      ),
    );

  let maxSeq = 0;
  for (const row of rows) {
    const suffix = String(row.poCode || '').slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      const num = Number.parseInt(suffix, 10);
      if (num > maxSeq) maxSeq = num;
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

function isSameUnitLabel(a, b) {
  const norm = (val) => {
    const clean = String(val || '').trim().toLowerCase();
    if (clean === 'buah' || clean === 'biji' || clean === 'pc' || clean === 'piece') {
      return 'pcs';
    }
    return clean;
  };
  const na = norm(a);
  const nb = norm(b);
  return Boolean(na && nb && na === nb);
}

function buildWaPoDraftMessage(storeName, supplierName, items, estimatedTotal) {
  const hasMissingPrice = items.some(
    (it) => it.refUnitPrice === null || it.refUnitPrice === undefined,
  );
  const lines = items.map((it) => {
    const showConversion =
      !it.conversionUnknown &&
      Number(it.packConversion || 1) > 1 &&
      !isSameUnitLabel(it.packUnit, it.unit);
    return showConversion
      ? `- ${it.productName}: ${it.qtyPacks} ${it.packUnit} (${it.qtyBaseUnits} ${it.unit})`
      : `- ${it.productName}: ${it.qtyPacks} ${it.packUnit}`;
  });

  const closing = hasMissingPrice
    ? 'Mohon info total harga terbaru dan jadwal kirim ya. Terima kasih.'
    : `Estimasi total sekitar ${formatRupiahPlain(estimatedTotal)}. Mohon konfirmasi ketersediaan dan jadwal kirim ya. Terima kasih.`;

  return `Halo ${supplierName}, saya dari ${storeName} mau pesan:\n${lines.join('\n')}\n${closing}`;
}

function mergePoItems(items = []) {
  const map = new Map();
  for (const item of items) {
    const productId = assertValidUuid(item.productId, 'productId');
    const qtyPacks = Number(item.qtyPacks);
    const requestedPackUnit = item.packUnit ? String(item.packUnit).trim() : null;
    const requestedPackConversion =
      item.packConversion != null && Number(item.packConversion) > 0
        ? Math.floor(Number(item.packConversion))
        : null;
    const prev = map.get(productId);
    map.set(productId, {
      productId,
      qtyPacks: (prev?.qtyPacks || 0) + qtyPacks,
      packUnit: requestedPackUnit || prev?.packUnit || null,
      packConversion: requestedPackConversion || prev?.packConversion || null,
    });
  }
  return [...map.values()];
}

async function getLatestRefPriceMap(tx, storeId, supplierId, productIds) {
  if (!productIds || productIds.length === 0) return new Map();

  const rows = await tx
    .select()
    .from(supplierPriceHistory)
    .where(
      and(
        eq(supplierPriceHistory.storeId, storeId),
        eq(supplierPriceHistory.supplierId, supplierId),
        inArray(supplierPriceHistory.productId, productIds),
      ),
    )
    .orderBy(desc(supplierPriceHistory.recordedAt));

  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.productId)) {
      map.set(row.productId, row);
    }
  }
  return map;
}

function computeRefPackPrice(
  historyEntry,
  product,
  { packUnitOverride = null, packConversionOverride = null, conversionUnknown = false } = {},
) {
  if (!historyEntry) return null;
  const price = Number(historyEntry.unitPrice || 0);
  const effectivePackUnit = packUnitOverride || product.packUnit || product.unit;
  const packConversion = Math.max(
    1,
    Number(packConversionOverride || product.packConversion || 1),
  );
  const entryLabel = String(historyEntry.unitLabel || '').trim().toLowerCase();
  const packLabel = String(effectivePackUnit || '').trim().toLowerCase();
  const baseLabel = String(product.unit || '').trim().toLowerCase();

  if (!packLabel || entryLabel === packLabel) return price;
  if (isSameUnitLabel(entryLabel, baseLabel)) {
    if (isSameUnitLabel(packLabel, baseLabel)) return price;
    if (!conversionUnknown && packConversion > 1) return price * packConversion;
    return null;
  }
  return null;
}

async function hydratePurchaseOrders(txOrDb, poRows) {
  if (!poRows || poRows.length === 0) return [];

  const poIds = poRows.map((p) => p.id);
  const supplierIds = [...new Set(poRows.map((p) => p.supplierId).filter(Boolean))];

  const [itemRows, supplierRows] = await Promise.all([
    txOrDb
      .select({
        item: purchaseOrderItems,
        product: products,
      })
      .from(purchaseOrderItems)
      .innerJoin(products, eq(products.id, purchaseOrderItems.productId))
      .where(inArray(purchaseOrderItems.purchaseOrderId, poIds)),
    supplierIds.length > 0
      ? txOrDb
          .select()
          .from(suppliers)
          .where(inArray(suppliers.id, supplierIds))
      : Promise.resolve([]),
  ]);

  const itemsByPo = new Map();
  for (const row of itemRows) {
    const list = itemsByPo.get(row.item.purchaseOrderId) || [];
    list.push(serializePurchaseOrderItem(row.item, row.product));
    itemsByPo.set(row.item.purchaseOrderId, list);
  }

  const supplierMap = new Map(supplierRows.map((s) => [s.id, s]));

  return poRows.map((po) =>
    serializePurchaseOrder(po, {
      supplier: supplierMap.get(po.supplierId) || null,
      items: itemsByPo.get(po.id) || [],
    }),
  );
}

async function preparePoItemsAndTotals(tx, storeId, supplierId, requestedItems) {
  const merged = mergePoItems(requestedItems);
  if (merged.length === 0) {
    throw createHttpError(
      400,
      'ITEMS_REQUIRED',
      'Purchase Order wajib memiliki minimal 1 item produk.',
    );
  }

  const productIds = merged.map((i) => i.productId).sort();
  const [productRows, refPriceMap] = await Promise.all([
    tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.storeId, storeId),
          eq(products.isActive, true),
          inArray(products.id, productIds),
        ),
      ),
    getLatestRefPriceMap(tx, storeId, supplierId, productIds),
  ]);

  const productMap = new Map(productRows.map((p) => [p.id, p]));
  let estimatedTotal = 0;
  let hasAnyRefPrice = false;
  const prepared = [];

  for (const reqItem of merged) {
    const product = productMap.get(reqItem.productId);
    if (!product) {
      throw createHttpError(
        404,
        'PRODUCT_NOT_FOUND',
        `Produk dengan ID ${reqItem.productId} tidak ditemukan atau tidak aktif.`,
      );
    }

    const requestedUnit = reqItem.packUnit ? String(reqItem.packUnit).trim() : null;
    const packUnit = requestedUnit || product.packUnit || product.unit;
    let packConversion = 1;
    if (isSameUnitLabel(packUnit, product.unit)) {
      packConversion = 1;
    } else if (reqItem.packConversion && reqItem.packConversion > 1) {
      packConversion = reqItem.packConversion;
    } else if (
      product.packUnit &&
      isSameUnitLabel(packUnit, product.packUnit) &&
      Number(product.packConversion || 1) > 1
    ) {
      packConversion = Math.max(1, Number(product.packConversion || 1));
    } else {
      packConversion = 1;
    }
    const conversionUnknown =
      !isSameUnitLabel(packUnit, product.unit) && packConversion <= 1;
    const qtyBaseUnits = reqItem.qtyPacks * packConversion;
    const refUnitPrice = computeRefPackPrice(
      refPriceMap.get(product.id),
      product,
      {
        packUnitOverride: packUnit,
        packConversionOverride: packConversion,
        conversionUnknown,
      },
    );

    if (refUnitPrice !== null) {
      estimatedTotal += refUnitPrice * reqItem.qtyPacks;
      hasAnyRefPrice = true;
    }

    prepared.push({
      product,
      productId: product.id,
      productName: formatProductDisplayName(product.name, product.variant),
      unit: product.unit,
      qtyPacks: reqItem.qtyPacks,
      packUnit,
      packConversion,
      conversionUnknown,
      qtyBaseUnits,
      refUnitPrice,
    });
  }

  return {
    prepared,
    estimatedTotal: hasAnyRefPrice ? estimatedTotal : null,
  };
}

export async function listPurchaseOrders(storeId, { status = 'all' } = {}) {
  const poRows = await db
    .select()
    .from(purchaseOrders)
    .where(eq(purchaseOrders.storeId, storeId))
    .orderBy(desc(purchaseOrders.createdAt));

  const hydrated = await hydratePurchaseOrders(db, poRows);
  const statusKey = String(status || 'all').trim().toLowerCase();

  if (!statusKey || statusKey === 'all' || statusKey === 'semua') {
    return hydrated;
  }
  if (statusKey === 'waiting' || statusKey === 'active') {
    return hydrated.filter((po) => po.status === 'sent' || (statusKey === 'active' && po.status === 'draft'));
  }
  if (statusKey === 'partial') {
    return hydrated.filter((po) => po.isPartial);
  }
  if (statusKey === 'completed' || statusKey === 'received') {
    return hydrated.filter((po) => po.status === 'received');
  }
  if (statusKey === 'history') {
    return hydrated.filter(
      (po) => po.status === 'received' || po.status === 'cancelled',
    );
  }
  return hydrated.filter((po) => po.status === statusKey);
}

export async function createPurchaseOrder(
  storeId,
  { supplierId, items, waMessageDraft = '' },
) {
  const safeSupplierId = assertValidUuid(supplierId, 'supplierId');

  const poId = await db.transaction(async (tx) => {
    const [store] = await tx
      .select()
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1);

    if (!store) {
      throw createHttpError(404, 'STORE_NOT_FOUND', 'Data warung tidak ditemukan.');
    }

    const [supplier] = await tx
      .select()
      .from(suppliers)
      .where(
        and(
          eq(suppliers.id, safeSupplierId),
          eq(suppliers.storeId, storeId),
          eq(suppliers.isActive, true),
        ),
      )
      .limit(1);

    if (!supplier || !isActiveRealSupplier(supplier)) {
      throw createHttpError(
        404,
        'SUPPLIER_NOT_FOUND',
        'Supplier tidak ditemukan atau sudah tidak aktif.',
      );
    }

    const { prepared, estimatedTotal } = await preparePoItemsAndTotals(
      tx,
      storeId,
      safeSupplierId,
      items,
    );

    const poCode = await generateNextPoCode(tx, storeId);
    const messageDraft =
      waMessageDraft && waMessageDraft.trim()
        ? waMessageDraft.trim()
        : buildWaPoDraftMessage(
            store.name,
            supplier.name,
            prepared,
            estimatedTotal,
          );

    const [createdPo] = await tx
      .insert(purchaseOrders)
      .values({
        storeId,
        poCode,
        supplierId: safeSupplierId,
        status: 'draft',
        estimatedTotal,
        actualTotal: null,
        waMessageDraft: messageDraft,
        waModeUsed: store.waMode || 'sandbox',
      })
      .returning();

    await tx.insert(purchaseOrderItems).values(
      prepared.map((it) => ({
        purchaseOrderId: createdPo.id,
        productId: it.productId,
        qtyPacks: it.qtyPacks,
        packUnit: it.packUnit,
        qtyBaseUnits: it.qtyBaseUnits,
        receivedQtyPacks: 0,
        refUnitPrice: it.refUnitPrice,
        actualUnitPrice: null,
      })),
    );

    return createdPo.id;
  });

  const [createdRow] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, poId), eq(purchaseOrders.storeId, storeId)))
    .limit(1);
  const [hydrated] = await hydratePurchaseOrders(db, [createdRow]);
  return hydrated;
}

export async function updatePurchaseOrderDraft(
  storeId,
  poId,
  { items, waMessageDraft, notes },
) {
  const safePoId = assertValidUuid(poId, 'purchaseOrderId');

  await db.transaction(async (tx) => {
    const [existingPo] = await tx
      .select()
      .from(purchaseOrders)
      .where(
        and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)),
      )
      .for('update')
      .limit(1);

    if (!existingPo) {
      throw createHttpError(
        404,
        'PO_NOT_FOUND',
        'Purchase Order tidak ditemukan.',
      );
    }

    if (existingPo.status !== 'draft') {
      throw createHttpError(
        409,
        'PO_NOT_EDITABLE',
        'Hanya Purchase Order berstatus draft yang dapat diedit.',
      );
    }

    const patch = { updatedAt: new Date() };
    let nextMessageDraft = existingPo.waMessageDraft;

    if (items !== undefined) {
      const [store] = await tx
        .select()
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1);
      const [supplier] = await tx
        .select()
        .from(suppliers)
        .where(eq(suppliers.id, existingPo.supplierId))
        .limit(1);

      const { prepared, estimatedTotal } = await preparePoItemsAndTotals(
        tx,
        storeId,
        existingPo.supplierId,
        items,
      );

      await tx
        .delete(purchaseOrderItems)
        .where(eq(purchaseOrderItems.purchaseOrderId, safePoId));

      await tx.insert(purchaseOrderItems).values(
        prepared.map((it) => ({
          purchaseOrderId: safePoId,
          productId: it.productId,
          qtyPacks: it.qtyPacks,
          packUnit: it.packUnit,
          qtyBaseUnits: it.qtyBaseUnits,
          receivedQtyPacks: 0,
          refUnitPrice: it.refUnitPrice,
          actualUnitPrice: null,
        })),
      );

      patch.estimatedTotal = estimatedTotal;
      nextMessageDraft = buildWaPoDraftMessage(
        store?.name || 'Warung',
        supplier?.name || 'Supplier',
        prepared,
        estimatedTotal,
      );
    }

    if (waMessageDraft !== undefined && waMessageDraft.trim()) {
      nextMessageDraft = waMessageDraft.trim();
    } else if (notes !== undefined && notes.trim()) {
      const noteLine = `Catatan: ${notes.trim()}`;
      if (!nextMessageDraft.includes(noteLine)) {
        nextMessageDraft = `${nextMessageDraft}\n${noteLine}`;
      }
    }

    patch.waMessageDraft = nextMessageDraft;

    await tx
      .update(purchaseOrders)
      .set(patch)
      .where(
        and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)),
      );
  });

  const [updatedRow] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)))
    .limit(1);
  const [hydrated] = await hydratePurchaseOrders(db, [updatedRow]);
  return hydrated;
}

export async function sendPurchaseOrder(storeId, poId) {
  const safePoId = assertValidUuid(poId, 'purchaseOrderId');

  const sendMeta = await db.transaction(async (tx) => {
    const [existingPo] = await tx
      .select()
      .from(purchaseOrders)
      .where(
        and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)),
      )
      .for('update')
      .limit(1);

    if (!existingPo) {
      throw createHttpError(
        404,
        'PO_NOT_FOUND',
        'Purchase Order tidak ditemukan.',
      );
    }

    if (existingPo.status !== 'draft') {
      throw createHttpError(
        409,
        'PO_NOT_DRAFT',
        `Purchase Order ${existingPo.poCode} tidak berstatus draft (status saat ini: ${existingPo.status}).`,
      );
    }

    const [store] = await tx
      .select()
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1);

    const [supplier] = await tx
      .select()
      .from(suppliers)
      .where(
        and(
          eq(suppliers.id, existingPo.supplierId),
          eq(suppliers.storeId, storeId),
        ),
      )
      .limit(1);

    if (!store || !supplier || !isActiveRealSupplier(supplier)) {
      throw createHttpError(
        400,
        'SUPPLIER_INACTIVE',
        'Supplier pada PO ini tidak aktif atau nomor WhatsApp belum tersedia.',
      );
    }

    const waModeUsed = store.waMode === 'real' ? 'real' : 'sandbox';
    const now = new Date();
    let sandboxMessage = null;
    let waUrl = null;
    let deliveryChannel = 'sandbox';

    if (waModeUsed === 'sandbox') {
      const [inserted] = await tx
        .insert(waSandboxMessages)
        .values({
          storeId,
          recipientName: supplier.name,
          recipientPhone: supplier.whatsappNumber,
          messageType: 'restock_po',
          referenceId: existingPo.poCode,
          messageBody: existingPo.waMessageDraft,
          status: 'sent_simulated',
        })
        .returning();
      sandboxMessage = inserted;
    } else {
      waUrl = buildWhatsAppMeUrl(
        supplier.whatsappNumber,
        existingPo.waMessageDraft,
      );
      const gatewayUrl = String(process.env.WA_GATEWAY_URL || '').trim();
      const gatewayToken = String(
        store.waGatewayToken || process.env.WA_GATEWAY_TOKEN || '',
      ).trim();

      if (gatewayUrl && gatewayToken) {
        let response;
        try {
          response = await fetch(gatewayUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: gatewayToken,
            },
            body: JSON.stringify({
              target: supplier.whatsappNumber,
              message: existingPo.waMessageDraft,
            }),
          });
        } catch (networkErr) {
          throw createHttpError(
            502,
            'WA_GATEWAY_UNREACHABLE',
            `Gagal menghubungi WA Gateway: ${networkErr.message}`,
          );
        }

        if (!response.ok) {
          throw createHttpError(
            502,
            'WA_GATEWAY_ERROR',
            `WA Gateway menolak pengiriman (HTTP ${response.status}).`,
          );
        }
        deliveryChannel = 'gateway';
      } else {
        deliveryChannel = 'wa_me';
      }
    }

    await tx
      .update(purchaseOrders)
      .set({
        status: 'sent',
        sentAt: now,
        waModeUsed,
        updatedAt: now,
      })
      .where(
        and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)),
      );

    await tx.insert(agentAuditLogs).values({
      storeId,
      actionSummary: `Mengirim pesan WA pesanan restock ${existingPo.poCode} ke ${supplier.name}`,
      toolName: 'sendPurchaseOrder',
      referenceCode: existingPo.poCode,
      inputSource: 'text',
      rawPrompt: `POST /api/purchase-orders/${safePoId}/send`,
      riskLevel: 'high',
      approvalMethod: 'pin_verified',
      status: 'approved',
      reasoning:
        'Pengiriman Purchase Order ke WhatsApp supplier diverifikasi dengan PIN 6 digit.',
      actionPayload: {
        poCode: existingPo.poCode,
        supplierId: supplier.id,
        supplierName: supplier.name,
        phone: supplier.whatsappNumber,
        estimatedTotal: existingPo.estimatedTotal,
        waMode: waModeUsed,
      },
      payloadBefore: { status: 'draft', sentAt: null },
      payloadAfter: {
        status: 'sent',
        sentAt: now.toISOString(),
        waModeUsed,
        deliveryChannel,
        ...(waUrl ? { waUrl } : {}),
        executionResult:
          waModeUsed === 'sandbox'
            ? 'Pesanan terkirim (Simulasi Inbox WA).'
            : deliveryChannel === 'gateway'
              ? 'Pesanan terkirim melalui WA Gateway.'
              : 'Tautan WhatsApp (wa.me) siap dibuka untuk mengirim pesanan.',
        relatedEntityType: 'purchase_order',
        relatedEntityId: safePoId,
      },
    });

    return { sandboxMessage, waUrl, deliveryChannel };
  });

  const [updatedRow] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)))
    .limit(1);
  const [hydrated] = await hydratePurchaseOrders(db, [updatedRow]);
  return {
    ...hydrated,
    sandboxMessage: sendMeta.sandboxMessage,
    waUrl: sendMeta.waUrl,
    deliveryChannel: sendMeta.deliveryChannel,
  };
}

export async function receivePurchaseOrder(
  storeId,
  poId,
  { items = [], actualTotal = undefined },
) {
  const safePoId = assertValidUuid(poId, 'purchaseOrderId');

  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError(
      400,
      'ITEMS_REQUIRED',
      'Minimal 1 item wajib diisi untuk mencatat penerimaan barang.',
    );
  }

  const receiveMeta = await db.transaction(async (tx) => {
    const [existingPo] = await tx
      .select()
      .from(purchaseOrders)
      .where(
        and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)),
      )
      .for('update')
      .limit(1);

    if (!existingPo) {
      throw createHttpError(
        404,
        'PO_NOT_FOUND',
        'Purchase Order tidak ditemukan.',
      );
    }

    if (existingPo.status === 'cancelled') {
      throw createHttpError(
        409,
        'PO_CANCELLED',
        'Purchase Order yang sudah dibatalkan tidak dapat diterima.',
      );
    }
    if (existingPo.status === 'received') {
      throw createHttpError(
        409,
        'PO_ALREADY_RECEIVED',
        'Seluruh barang pada Purchase Order ini sudah diterima.',
      );
    }
    if (existingPo.status === 'draft') {
      throw createHttpError(
        409,
        'PO_NOT_SENT',
        'Purchase Order masih berstatus draft. Kirim pesanan terlebih dahulu sebelum mencatat penerimaan.',
      );
    }

    const poItems = await tx
      .select()
      .from(purchaseOrderItems)
      .where(eq(purchaseOrderItems.purchaseOrderId, safePoId))
      .for('update');

    const poItemByProduct = new Map(poItems.map((it) => [it.productId, it]));
    const productIds = [...new Set(poItems.map((it) => it.productId))].sort();

    const lockedProducts = await tx
      .select()
      .from(products)
      .where(
        and(eq(products.storeId, storeId), inArray(products.id, productIds)),
      )
      .for('update');
    const productMap = new Map(lockedProducts.map((p) => [p.id, p]));

    const now = new Date();
    const priceHistoryInserted = [];
    const stockUpdates = [];

    const incomingWithDelta = items.map((reqItem) => {
      const productId = assertValidUuid(reqItem.productId, 'productId');
      const poItem = poItemByProduct.get(productId);
      if (!poItem) {
        throw createHttpError(
          400,
          'PRODUCT_NOT_IN_PO',
          `Produk ${productId} tidak terdapat pada Purchase Order ${existingPo.poCode}.`,
        );
      }

      const prevReceived = Number(poItem.receivedQtyPacks || 0);
      let nextReceived;
      if (
        reqItem.receivedQtyPacks !== undefined &&
        reqItem.receivedQtyPacks !== null
      ) {
        nextReceived = Number(reqItem.receivedQtyPacks);
      } else {
        nextReceived = prevReceived + Number(reqItem.qtyReceivedNow || 0);
      }

      if (!Number.isInteger(nextReceived) || nextReceived < prevReceived) {
        throw createHttpError(
          400,
          'INVALID_RECEIVED_QTY',
          `Jumlah diterima baru (${nextReceived}) tidak boleh kurang dari yang sudah diterima sebelumnya (${prevReceived}).`,
        );
      }

      const deltaPacks = nextReceived - prevReceived;
      const rawUnitsPerPack =
        reqItem.unitsPerPack !== undefined && reqItem.unitsPerPack !== null
          ? reqItem.unitsPerPack
          : reqItem.unitsPerPurchase;
      const unitsPerPack =
        rawUnitsPerPack !== undefined &&
        rawUnitsPerPack !== null &&
        Number(rawUnitsPerPack) > 0
          ? Math.floor(Number(rawUnitsPerPack))
          : null;
      return {
        productId,
        poItem,
        prevReceived,
        nextReceived,
        deltaPacks,
        unitsPerPack,
        actualUnitPrice: reqItem.actualUnitPrice,
      };
    });

    const singleItemWithActualTotal =
      actualTotal !== undefined &&
      actualTotal !== null &&
      Number(actualTotal) > 0 &&
      incomingWithDelta.filter((it) => it.deltaPacks > 0).length === 1;

    for (const entry of incomingWithDelta) {
      const product = productMap.get(entry.productId);
      if (!product) {
        throw createHttpError(
          404,
          'PRODUCT_NOT_FOUND',
          'Produk terkait pada PO tidak ditemukan.',
        );
      }

      const poPackUnit = entry.poItem.packUnit || product.packUnit || product.unit;
      const derivedPoConversion =
        Number(entry.poItem.qtyPacks || 0) > 0 &&
        Number(entry.poItem.qtyBaseUnits || 0) > 0
          ? Math.max(
              1,
              Math.round(
                Number(entry.poItem.qtyBaseUnits) / Number(entry.poItem.qtyPacks),
              ),
            )
          : 1;
      let packConversion = 1;
      if (isSameUnitLabel(poPackUnit, product.unit)) {
        packConversion = 1;
      } else if (entry.unitsPerPack && entry.unitsPerPack > 1) {
        packConversion = entry.unitsPerPack;
      } else if (derivedPoConversion > 1) {
        packConversion = derivedPoConversion;
      } else if (
        product.packUnit &&
        isSameUnitLabel(poPackUnit, product.packUnit) &&
        Number(product.packConversion || 1) > 1
      ) {
        packConversion = Math.max(1, Number(product.packConversion || 1));
      } else {
        packConversion = 1;
      }

      const productLabel = formatProductDisplayName(product.name, product.variant);
      if (
        entry.deltaPacks > 0 &&
        !isSameUnitLabel(poPackUnit, product.unit) &&
        packConversion <= 1
      ) {
        throw createHttpError(
          400,
          'PACK_CONVERSION_REQUIRED',
          `Isi per ${poPackUnit} untuk ${productLabel} belum diatur. Masukkan jumlah ${product.unit} per 1 ${poPackUnit} (minimal 2) agar penambahan stok akurat.`,
        );
      }

      let effectiveUnitPrice =
        entry.actualUnitPrice !== undefined &&
        entry.actualUnitPrice !== null &&
        Number(entry.actualUnitPrice) > 0
          ? Number(entry.actualUnitPrice)
          : null;

      if (
        effectiveUnitPrice === null &&
        singleItemWithActualTotal &&
        entry.deltaPacks > 0
      ) {
        effectiveUnitPrice = Math.round(Number(actualTotal) / entry.deltaPacks);
      }

      // 1. Update purchase_order_items (termasuk qtyBaseUnits jika konversi baru diisi)
      const nextQtyBaseUnits =
        packConversion > 1 && derivedPoConversion <= 1
          ? Number(entry.poItem.qtyPacks || 0) * packConversion
          : null;
      await tx
        .update(purchaseOrderItems)
        .set({
          receivedQtyPacks: entry.nextReceived,
          ...(nextQtyBaseUnits !== null ? { qtyBaseUnits: nextQtyBaseUnits } : {}),
          ...(effectiveUnitPrice !== null
            ? { actualUnitPrice: effectiveUnitPrice }
            : {}),
        })
        .where(eq(purchaseOrderItems.id, entry.poItem.id));

      entry.poItem.receivedQtyPacks = entry.nextReceived;
      if (effectiveUnitPrice !== null) {
        entry.poItem.actualUnitPrice = effectiveUnitPrice;
      }

      // 2. Tambah stok produk sejumlah deltaPacks * packConversion
      const productPatch = {};
      if (
        entry.unitsPerPack &&
        entry.unitsPerPack > 1 &&
        !isSameUnitLabel(poPackUnit, product.unit) &&
        (!product.packUnit || Number(product.packConversion || 1) <= 1)
      ) {
        productPatch.packUnit = poPackUnit;
        productPatch.packConversion = entry.unitsPerPack;
      }
      if (entry.deltaPacks > 0) {
        const addedBaseUnits = entry.deltaPacks * packConversion;
        const nextStock = Number(product.stock || 0) + addedBaseUnits;
        productPatch.stock = nextStock;
        stockUpdates.push({
          productId: product.id,
          productName: productLabel,
          deltaPacks: entry.deltaPacks,
          addedBaseUnits,
          previousStock: Number(product.stock || 0),
          newStock: nextStock,
        });
      }

      // 3. Perbarui harga modal per satuan dasar & insert supplier_price_history
      if (effectiveUnitPrice !== null) {
        const newCostPerBase = Math.round(effectiveUnitPrice / packConversion);
        productPatch.costPrice = newCostPerBase;

        const [historyRow] = await tx
          .insert(supplierPriceHistory)
          .values({
            storeId,
            supplierId: existingPo.supplierId,
            productId: product.id,
            unitLabel: entry.poItem.packUnit,
            unitPrice: effectiveUnitPrice,
            purchaseOrderId: safePoId,
            recordedAt: now,
          })
          .returning();
        priceHistoryInserted.push(historyRow);
      }

      if (Object.keys(productPatch).length > 0) {
        productPatch.updatedAt = now;
        await tx
          .update(products)
          .set(productPatch)
          .where(and(eq(products.id, product.id), eq(products.storeId, storeId)));
      }
    }

    const allFullyReceived = poItems.every(
      (it) => Number(it.receivedQtyPacks || 0) >= Number(it.qtyPacks || 0),
    );
    const nextStatus = allFullyReceived ? 'received' : 'sent';

    let nextActualTotal = existingPo.actualTotal;
    if (actualTotal !== undefined && actualTotal !== null && Number(actualTotal) > 0) {
      nextActualTotal = Number(actualTotal);
    } else {
      const computedTotal = poItems.reduce((sum, it) => {
        const unitPrice = Number(it.actualUnitPrice ?? it.refUnitPrice ?? 0);
        return sum + Number(it.receivedQtyPacks || 0) * unitPrice;
      }, 0);
      if (computedTotal > 0) nextActualTotal = computedTotal;
    }

    await tx
      .update(purchaseOrders)
      .set({
        status: nextStatus,
        actualTotal: nextActualTotal,
        receivedAt: allFullyReceived ? now : null,
        updatedAt: now,
      })
      .where(
        and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)),
      );

    await tx.insert(agentAuditLogs).values({
      storeId,
      actionSummary: allFullyReceived
        ? `Menerima penuh barang masuk ${existingPo.poCode}`
        : `Menerima sebagian barang masuk ${existingPo.poCode}`,
      toolName: 'receivePurchaseOrder',
      referenceCode: existingPo.poCode,
      inputSource: 'text',
      rawPrompt: `POST /api/purchase-orders/${safePoId}/receive`,
      riskLevel: 'low',
      approvalMethod: 'direct_click',
      status: 'approved',
      reasoning:
        'Stok bertambah sesuai konversi kemasan dan harga referensi dinamis diperbarui bila harga aktual tersedia.',
      actionPayload: {
        poCode: existingPo.poCode,
        stockUpdates,
        actualTotal: nextActualTotal,
        priceHistoryCount: priceHistoryInserted.length,
      },
      payloadBefore: { status: existingPo.status },
      payloadAfter: {
        status: nextStatus,
        actualTotal: nextActualTotal,
        executionResult: allFullyReceived
          ? 'Seluruh barang PO diterima penuh.'
          : 'Penerimaan sebagian tercatat, menunggu sisa kiriman.',
        relatedEntityType: 'purchase_order',
        relatedEntityId: safePoId,
      },
    });

    return { stockUpdates, priceHistoryInserted };
  });

  const [updatedRow] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)))
    .limit(1);
  const [hydrated] = await hydratePurchaseOrders(db, [updatedRow]);
  return {
    ...hydrated,
    stockUpdates: receiveMeta.stockUpdates,
    priceHistoryRecorded: receiveMeta.priceHistoryInserted.length,
  };
}

export async function cancelPurchaseOrder(storeId, poId) {
  const safePoId = assertValidUuid(poId, 'purchaseOrderId');

  await db.transaction(async (tx) => {
    const [existingPo] = await tx
      .select()
      .from(purchaseOrders)
      .where(
        and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)),
      )
      .for('update')
      .limit(1);

    if (!existingPo) {
      throw createHttpError(
        404,
        'PO_NOT_FOUND',
        'Purchase Order tidak ditemukan.',
      );
    }

    if (existingPo.status === 'received') {
      throw createHttpError(
        409,
        'PO_ALREADY_RECEIVED',
        'Purchase Order yang sudah diterima penuh tidak dapat dibatalkan.',
      );
    }
    if (existingPo.status === 'cancelled') {
      throw createHttpError(
        409,
        'PO_ALREADY_CANCELLED',
        'Purchase Order ini sudah dibatalkan sebelumnya.',
      );
    }

    await tx
      .update(purchaseOrders)
      .set({
        status: 'cancelled',
        updatedAt: new Date(),
      })
      .where(
        and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)),
      );

    await tx.insert(agentAuditLogs).values({
      storeId,
      actionSummary: `Membatalkan Purchase Order ${existingPo.poCode}`,
      toolName: 'cancelPurchaseOrder',
      referenceCode: existingPo.poCode,
      inputSource: 'text',
      rawPrompt: `POST /api/purchase-orders/${safePoId}/cancel`,
      riskLevel: 'medium',
      approvalMethod: 'direct_click',
      status: 'approved',
      reasoning: 'Pembatalan PO sebelum barang diterima penuh.',
      actionPayload: { poCode: existingPo.poCode },
      payloadBefore: { status: existingPo.status },
      payloadAfter: {
        status: 'cancelled',
        executionResult: `Pesanan ${existingPo.poCode} dibatalkan.`,
        relatedEntityType: 'purchase_order',
        relatedEntityId: safePoId,
      },
    });
  });

  const [updatedRow] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, safePoId), eq(purchaseOrders.storeId, storeId)))
    .limit(1);
  const [hydrated] = await hydratePurchaseOrders(db, [updatedRow]);
  return hydrated;
}

const DIRECT_MARKET_SUPPLIER_NAME = 'Beli di pasar / toko';

export async function directReceivePurchaseOrder(
  storeId,
  { supplierId = null, items = [], actualTotal = 0, notes = '' },
) {
  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError(
      400,
      'ITEMS_REQUIRED',
      'Minimal 1 barang masuk wajib diisi.',
    );
  }

  const poId = await db.transaction(async (tx) => {
    const [store] = await tx
      .select()
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1);

    if (!store) {
      throw createHttpError(404, 'STORE_NOT_FOUND', 'Data warung tidak ditemukan.');
    }

    let supplier = null;
    let isRealSupplier = false;

    if (supplierId) {
      const safeSupplierId = assertValidUuid(supplierId, 'supplierId');
      const [found] = await tx
        .select()
        .from(suppliers)
        .where(
          and(
            eq(suppliers.id, safeSupplierId),
            eq(suppliers.storeId, storeId),
            eq(suppliers.isActive, true),
          ),
        )
        .limit(1);

      if (!found || !isActiveRealSupplier(found)) {
        throw createHttpError(
          404,
          'SUPPLIER_NOT_FOUND',
          'Supplier tidak ditemukan atau sudah tidak aktif.',
        );
      }
      supplier = found;
      isRealSupplier = true;
    } else {
      const [sentinel] = await tx
        .select()
        .from(suppliers)
        .where(
          and(
            eq(suppliers.storeId, storeId),
            eq(suppliers.name, DIRECT_MARKET_SUPPLIER_NAME),
          ),
        )
        .limit(1);

      if (sentinel) {
        supplier = sentinel;
      } else {
        const [createdSentinel] = await tx
          .insert(suppliers)
          .values({
            storeId,
            name: DIRECT_MARKET_SUPPLIER_NAME,
            whatsappNumber: '-',
            specialtyCategories: [],
            notes:
              'Entitas sistem untuk pembelian langsung di pasar/toko tanpa pesanan WA.',
            isActive: false,
          })
          .returning();
        supplier = createdSentinel;
      }
    }

    const mergedItems = [];
    for (const rawItem of items) {
      const productId = assertValidUuid(rawItem.productId, 'productId');
      const qty = Number(rawItem.qty ?? rawItem.qtyPacks ?? 0);
      if (!Number.isInteger(qty) || qty <= 0) {
        throw createHttpError(
          400,
          'INVALID_QTY',
          'Jumlah barang masuk harus berupa bilangan bulat lebih dari 0.',
        );
      }
      mergedItems.push({
        productId,
        qty,
        usePurchaseUnit: rawItem.usePurchaseUnit !== false,
        packUnit: rawItem.packUnit ? String(rawItem.packUnit).trim() : null,
        unitsPerPack:
          rawItem.unitsPerPack !== undefined &&
          rawItem.unitsPerPack !== null &&
          Number(rawItem.unitsPerPack) > 0
            ? Math.floor(Number(rawItem.unitsPerPack))
            : null,
        pricePerUnit:
          rawItem.pricePerUnit !== undefined &&
          rawItem.pricePerUnit !== null &&
          Number(rawItem.pricePerUnit) > 0
            ? Number(rawItem.pricePerUnit)
            : null,
        newCostPerSellUnit:
          rawItem.newCostPerSellUnit !== undefined &&
          rawItem.newCostPerSellUnit !== null &&
          Number(rawItem.newCostPerSellUnit) > 0
            ? Math.round(Number(rawItem.newCostPerSellUnit))
            : null,
      });
    }

    const sortedProductIds = [
      ...new Set(mergedItems.map((it) => it.productId)),
    ].sort();
    const lockedProducts = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.storeId, storeId),
          eq(products.isActive, true),
          inArray(products.id, sortedProductIds),
        ),
      )
      .for('update');
    const productMap = new Map(lockedProducts.map((p) => [p.id, p]));

    for (const entry of mergedItems) {
      if (!productMap.has(entry.productId)) {
        throw createHttpError(
          404,
          'PRODUCT_NOT_FOUND',
          `Produk dengan ID ${entry.productId} tidak ditemukan atau tidak aktif.`,
        );
      }
    }

    const now = new Date();
    const poCode = await generateNextPoCode(tx, storeId);
    const singleItemFallbackPrice =
      mergedItems.length === 1 && Number(actualTotal) > 0;

    let computedTotal = 0;
    const preparedPoItems = [];
    const stockUpdates = [];

    for (const entry of mergedItems) {
      const product = productMap.get(entry.productId);
      const productLabel = formatProductDisplayName(product.name, product.variant);
      const customPackUnit =
        entry.usePurchaseUnit && entry.packUnit && !isSameUnitLabel(entry.packUnit, product.unit)
          ? entry.packUnit
          : null;
      const effectivePackUnit = customPackUnit || (entry.usePurchaseUnit ? product.packUnit : null);
      const usePack = Boolean(entry.usePurchaseUnit && effectivePackUnit);
      const savedConversion = Math.max(1, Number(product.packConversion || 1));
      const unitsPerPack = usePack
        ? entry.unitsPerPack && entry.unitsPerPack > 1
          ? entry.unitsPerPack
          : savedConversion
        : 1;
      const packUnitLabel = usePack ? effectivePackUnit : product.unit;
      const addedBaseUnits = entry.qty * unitsPerPack;

      const effectiveUnitPrice =
        entry.pricePerUnit ??
        (singleItemFallbackPrice
          ? Math.round(Number(actualTotal) / entry.qty)
          : null);

      const newCostPerBase =
        entry.newCostPerSellUnit ??
        (effectiveUnitPrice !== null && unitsPerPack > 0
          ? Math.round(effectiveUnitPrice / unitsPerPack)
          : null);

      const nextStock = Number(product.stock || 0) + addedBaseUnits;
      const productPatch = { stock: nextStock, updatedAt: now };
      if (newCostPerBase !== null && newCostPerBase > 0) {
        productPatch.costPrice = newCostPerBase;
      }
      if (
        usePack &&
        unitsPerPack > 1 &&
        !isSameUnitLabel(packUnitLabel, product.unit) &&
        (!product.packUnit || Number(product.packConversion || 1) <= 1)
      ) {
        productPatch.packUnit = packUnitLabel;
        productPatch.packConversion = unitsPerPack;
      }

      await tx
        .update(products)
        .set(productPatch)
        .where(and(eq(products.id, product.id), eq(products.storeId, storeId)));

      product.stock = nextStock;
      if (newCostPerBase !== null && newCostPerBase > 0) {
        product.costPrice = newCostPerBase;
      }

      if (effectiveUnitPrice !== null) {
        computedTotal += effectiveUnitPrice * entry.qty;
      }

      preparedPoItems.push({
        productId: product.id,
        qtyPacks: entry.qty,
        packUnit: packUnitLabel,
        qtyBaseUnits: addedBaseUnits,
        receivedQtyPacks: entry.qty,
        refUnitPrice: effectiveUnitPrice,
        actualUnitPrice: effectiveUnitPrice,
      });

      stockUpdates.push({
        productId: product.id,
        productName: productLabel,
        addedBaseUnits,
        newStock: nextStock,
      });
    }

    const finalTotal =
      Number(actualTotal) > 0
        ? Math.round(Number(actualTotal))
        : computedTotal > 0
          ? Math.round(computedTotal)
          : null;

    const [createdPo] = await tx
      .insert(purchaseOrders)
      .values({
        storeId,
        poCode,
        supplierId: supplier.id,
        status: 'received',
        estimatedTotal: finalTotal,
        actualTotal: finalTotal,
        waMessageDraft:
          notes && notes.trim()
            ? notes.trim()
            : 'Barang masuk langsung tanpa PO.',
        waModeUsed: store.waMode || 'sandbox',
        sentAt: now,
        receivedAt: now,
      })
      .returning();

    await tx.insert(purchaseOrderItems).values(
      preparedPoItems.map((it) => ({
        purchaseOrderId: createdPo.id,
        ...it,
      })),
    );

    if (isRealSupplier) {
      const historyRows = preparedPoItems
        .filter((it) => it.actualUnitPrice !== null && it.actualUnitPrice > 0)
        .map((it) => ({
          storeId,
          supplierId: supplier.id,
          productId: it.productId,
          unitLabel: it.packUnit,
          unitPrice: it.actualUnitPrice,
          purchaseOrderId: createdPo.id,
          recordedAt: now,
        }));
      if (historyRows.length > 0) {
        await tx.insert(supplierPriceHistory).values(historyRows);
      }
    }

    await tx.insert(agentAuditLogs).values({
      storeId,
      actionSummary: `Mencatat barang masuk langsung ${poCode} (${supplier.name})`,
      toolName: 'directReceive',
      referenceCode: poCode,
      inputSource: 'text',
      rawPrompt: 'POST /api/purchase-orders/direct-receive',
      riskLevel: 'low',
      approvalMethod: 'direct_click',
      status: 'approved',
      reasoning: 'Barang masuk langsung tanpa Purchase Order WhatsApp.',
      actionPayload: {
        poCode,
        supplierId: supplier.id,
        supplierName: supplier.name,
        actualTotal: finalTotal,
        stockUpdates,
      },
      payloadBefore: null,
      payloadAfter: {
        status: 'received',
        actualTotal: finalTotal,
        executionResult: `Stok bertambah dari barang masuk langsung ${poCode}.`,
        relatedEntityType: 'purchase_order',
        relatedEntityId: createdPo.id,
      },
    });

    return createdPo.id;
  });

  const [createdRow] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, poId), eq(purchaseOrders.storeId, storeId)))
    .limit(1);
  const [hydrated] = await hydratePurchaseOrders(db, [createdRow]);
  return hydrated;
}
