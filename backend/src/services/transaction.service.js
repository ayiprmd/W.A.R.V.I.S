import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  customers,
  products,
  transactionItems,
  transactions,
} from '../db/schema.js';
import {
  assertValidUuid,
  createHttpError,
  formatProductDisplayName,
  formatRupiahPlain,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  resolvePeriodStart,
  serializeTransaction,
} from '../utils/serializers.js';

const SEVEN_DAYS_MS = 7 * 24 * 3600 * 1000;

export async function generateNextTransactionCode(tx, storeId) {
  const year = new Date().getFullYear();
  const prefix = `TRX-${year}-`;

  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${storeId}))`);

  const rows = await tx
    .select({ transactionCode: transactions.transactionCode })
    .from(transactions)
    .where(
      and(
        eq(transactions.storeId, storeId),
        sql`${transactions.transactionCode} LIKE ${`${prefix}%`}`,
      ),
    );

  let maxSeq = 0;
  for (const row of rows) {
    const suffix = String(row.transactionCode || '').slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      const num = Number.parseInt(suffix, 10);
      if (num > maxSeq) maxSeq = num;
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

async function resolveOrCreateCustomer(
  tx,
  storeId,
  { customerId, customerName, customerPhone },
) {
  const normalizedPhone = customerPhone
    ? normalizeWhatsAppNumber(customerPhone)
    : '';
  if (normalizedPhone && !isValidWhatsAppNumber(normalizedPhone)) {
    throw createHttpError(
      400,
      'INVALID_PHONE',
      'Format nomor WhatsApp pelanggan tidak valid.',
    );
  }

  if (customerId) {
    const safeCustomerId = assertValidUuid(customerId, 'customerId');
    const [existing] = await tx
      .select()
      .from(customers)
      .where(
        and(eq(customers.id, safeCustomerId), eq(customers.storeId, storeId)),
      )
      .limit(1);

    if (!existing) {
      throw createHttpError(
        404,
        'CUSTOMER_NOT_FOUND',
        'Pelanggan kasbon tidak ditemukan.',
      );
    }

    if (normalizedPhone && !existing.phone) {
      const [updated] = await tx
        .update(customers)
        .set({ phone: normalizedPhone, updatedAt: new Date() })
        .where(
          and(eq(customers.id, existing.id), eq(customers.storeId, storeId)),
        )
        .returning();
      return updated;
    }
    return existing;
  }

  const trimmedName = String(customerName || '').trim();
  if (!trimmedName) {
    throw createHttpError(
      400,
      'CUSTOMER_REQUIRED',
      'Transaksi kasbon wajib menyertakan customerId atau customerName.',
    );
  }

  const [matched] = await tx
    .select()
    .from(customers)
    .where(
      and(
        eq(customers.storeId, storeId),
        sql`LOWER(${customers.name}) = LOWER(${trimmedName})`,
      ),
    )
    .limit(1);

  if (matched) {
    if (normalizedPhone && !matched.phone) {
      const [updated] = await tx
        .update(customers)
        .set({ phone: normalizedPhone, updatedAt: new Date() })
        .where(
          and(eq(customers.id, matched.id), eq(customers.storeId, storeId)),
        )
        .returning();
      return updated;
    }
    return matched;
  }

  const [created] = await tx
    .insert(customers)
    .values({
      storeId,
      name: trimmedName,
      phone: normalizedPhone || null,
    })
    .returning();

  return created;
}

function mergeRequestedItems(items = []) {
  const merged = new Map();
  for (const item of items) {
    const productId = assertValidUuid(item.productId, 'productId');
    const qty = Number(item.qty);
    merged.set(productId, (merged.get(productId) || 0) + qty);
  }
  return [...merged.entries()].map(([productId, qty]) => ({ productId, qty }));
}

async function hydrateTransactions(txOrDb, trxRows) {
  if (!trxRows || trxRows.length === 0) return [];

  const trxIds = trxRows.map((t) => t.id);
  const customerIds = [...new Set(trxRows.map((t) => t.customerId).filter(Boolean))];

  const [itemRows, customerRows] = await Promise.all([
    txOrDb
      .select()
      .from(transactionItems)
      .where(inArray(transactionItems.transactionId, trxIds)),
    customerIds.length > 0
      ? txOrDb
          .select()
          .from(customers)
          .where(inArray(customers.id, customerIds))
      : Promise.resolve([]),
  ]);

  const itemsByTrx = new Map();
  for (const item of itemRows) {
    const list = itemsByTrx.get(item.transactionId) || [];
    list.push(item);
    itemsByTrx.set(item.transactionId, list);
  }

  const customerMap = new Map(customerRows.map((c) => [c.id, c]));

  return trxRows.map((trx) =>
    serializeTransaction(trx, {
      items: itemsByTrx.get(trx.id) || [],
      customer: trx.customerId ? customerMap.get(trx.customerId) || null : null,
    }),
  );
}

export async function listTransactions(
  storeId,
  { period = 'all', filter = 'all', search = '' } = {},
) {
  const conditions = [eq(transactions.storeId, storeId)];
  const periodStart = resolvePeriodStart(period);
  if (periodStart) {
    conditions.push(gte(transactions.createdAt, periodStart));
  }

  const filterKey = String(filter || 'all').trim().toLowerCase();
  if (filterKey === 'tunai' || filterKey === 'cash') {
    conditions.push(
      sql`${transactions.type} = 'sale' AND ${transactions.paymentMethod} = 'tunai' AND ${transactions.status} <> 'dibatalkan'`,
    );
  } else if (filterKey === 'kasbon') {
    conditions.push(
      sql`${transactions.type} = 'sale' AND ${transactions.paymentMethod} = 'kasbon' AND ${transactions.status} <> 'dibatalkan'`,
    );
  } else if (filterKey === 'pelunasan' || filterKey === 'kasbon_payment') {
    conditions.push(
      sql`${transactions.type} = 'kasbon_payment' AND ${transactions.status} <> 'dibatalkan'`,
    );
  } else if (filterKey === 'dibatalkan' || filterKey === 'cancelled') {
    conditions.push(eq(transactions.status, 'dibatalkan'));
  }

  const trxRows = await db
    .select()
    .from(transactions)
    .where(and(...conditions))
    .orderBy(desc(transactions.createdAt));

  const hydrated = await hydrateTransactions(db, trxRows);

  const q = String(search || '').trim().toLowerCase();
  if (!q) return hydrated;

  return hydrated.filter((trx) => {
    const codeMatch = String(trx.transactionCode || '').toLowerCase().includes(q);
    const noteMatch = String(trx.notes || '').toLowerCase().includes(q);
    const customerMatch = String(trx.customerName || '').toLowerCase().includes(q);
    const itemMatch = (trx.items || []).some((it) =>
      String(it.productNameSnapshot || '').toLowerCase().includes(q),
    );
    return codeMatch || noteMatch || customerMatch || itemMatch;
  });
}

export async function createTransaction(storeId, payload) {
  const {
    paymentMethod = 'tunai',
    items = [],
    amount = 0,
    customerId = null,
    customerName = '',
    customerPhone = '',
    dueDate = null,
    source = 'manual',
    notes = '',
  } = payload;

  const isKasbon = paymentMethod === 'kasbon';
  const mergedItems = mergeRequestedItems(items);

  if (!isKasbon && mergedItems.length === 0) {
    throw createHttpError(
      400,
      'ITEMS_REQUIRED',
      'Transaksi penjualan tunai wajib memiliki minimal 1 item produk.',
    );
  }
  if (isKasbon && mergedItems.length === 0 && Number(amount) <= 0) {
    throw createHttpError(
      400,
      'ITEMS_OR_AMOUNT_REQUIRED',
      'Transaksi kasbon wajib menyertakan minimal 1 item produk atau nominal kasbon.',
    );
  }

  const result = await db.transaction(async (tx) => {
    let customer = null;
    if (isKasbon) {
      customer = await resolveOrCreateCustomer(tx, storeId, {
        customerId,
        customerName,
        customerPhone,
      });
    }

    let totalAmount = 0;
    let totalCost = 0;
    const preparedItems = [];
    const now = new Date();

    if (mergedItems.length > 0) {
      const sortedIds = mergedItems.map((i) => i.productId).sort();
      const lockedProducts = await tx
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

      const productMap = new Map(lockedProducts.map((p) => [p.id, p]));

      for (const reqItem of mergedItems) {
        const product = productMap.get(reqItem.productId);
        if (!product) {
          throw createHttpError(
            404,
            'PRODUCT_NOT_FOUND',
            `Produk dengan ID ${reqItem.productId} tidak ditemukan atau tidak aktif.`,
          );
        }
        const productLabel = formatProductDisplayName(product.name, product.variant);
        if (product.stock < reqItem.qty) {
          throw createHttpError(
            409,
            'INSUFFICIENT_STOCK',
            `Stok ${productLabel} tidak mencukupi (tersedia ${product.stock} ${product.unit}, diminta ${reqItem.qty}).`,
          );
        }

        const subtotal = reqItem.qty * Number(product.sellPrice);
        const itemCost = reqItem.qty * Number(product.costPrice);
        totalAmount += subtotal;
        totalCost += itemCost;

        preparedItems.push({
          productId: product.id,
          productNameSnapshot: productLabel,
          unitSnapshot: product.unit,
          qty: reqItem.qty,
          sellPrice: Number(product.sellPrice),
          costPrice: Number(product.costPrice),
          subtotal,
        });
      }

      for (const item of preparedItems) {
        const product = productMap.get(item.productId);
        await tx
          .update(products)
          .set({
            stock: Number(product.stock) - item.qty,
            updatedAt: now,
          })
          .where(and(eq(products.id, item.productId), eq(products.storeId, storeId)));
      }
    } else {
      totalAmount = Number(amount);
      totalCost = 0;
    }

    const transactionCode = await generateNextTransactionCode(tx, storeId);
    const resolvedDueDate = isKasbon
      ? dueDate
        ? new Date(dueDate)
        : new Date(now.getTime() + SEVEN_DAYS_MS)
      : null;

    const [createdTrx] = await tx
      .insert(transactions)
      .values({
        storeId,
        transactionCode,
        customerId: customer ? customer.id : null,
        type: 'sale',
        paymentMethod,
        status: isKasbon ? 'kasbon' : 'lunas',
        totalAmount,
        totalCost,
        paidAmount: isKasbon ? 0 : totalAmount,
        dueDate: resolvedDueDate,
        isCorrected: false,
        source,
        notes: notes ? notes.trim() : null,
      })
      .returning();

    let insertedItems = [];
    if (preparedItems.length > 0) {
      insertedItems = await tx
        .insert(transactionItems)
        .values(
          preparedItems.map((item) => ({
            transactionId: createdTrx.id,
            ...item,
          })),
        )
        .returning();
    }

    return serializeTransaction(createdTrx, {
      items: insertedItems,
      customer,
    });
  });

  return result;
}

export async function correctTransaction(storeId, transactionId, payload) {
  const safeId = assertValidUuid(transactionId, 'transactionId');

  const result = await db.transaction(async (tx) => {
    const [existingTrx] = await tx
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, safeId), eq(transactions.storeId, storeId)))
      .for('update')
      .limit(1);

    if (!existingTrx) {
      throw createHttpError(
        404,
        'TRANSACTION_NOT_FOUND',
        'Transaksi tidak ditemukan.',
      );
    }

    if (existingTrx.status === 'dibatalkan') {
      throw createHttpError(
        409,
        'TRANSACTION_ALREADY_CANCELLED',
        'Transaksi yang sudah dibatalkan tidak dapat dikoreksi.',
      );
    }

    const existingItems = await tx
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.transactionId, safeId));

    const existingItemMap = new Map(
      existingItems.map((item) => [item.productId, item]),
    );
    const beforeTotal = Number(existingTrx.totalAmount);
    const now = new Date();

    const isKasbonPaymentRecord = existingTrx.type === 'kasbon_payment';
    if (
      isKasbonPaymentRecord &&
      (payload.items !== undefined || payload.paymentMethod !== undefined)
    ) {
      throw createHttpError(
        400,
        'INVALID_CORRECTION_FOR_PAYMENT',
        'Koreksi item atau metode bayar tidak berlaku untuk catatan pelunasan kasbon.',
      );
    }

    let nextItems = existingItems;
    let nextTotalAmount = beforeTotal;
    let nextTotalCost = Number(existingTrx.totalCost);
    let itemsChanged = false;

    if (payload.items !== undefined) {
      const mergedNew = mergeRequestedItems(payload.items).filter(
        (item) => item.qty > 0,
      );

      if (existingItems.length > 0 && mergedNew.length === 0) {
        throw createHttpError(
          400,
          'ITEMS_CANNOT_BE_EMPTY',
          'Koreksi harus menyisakan minimal 1 item. Gunakan endpoint batalkan jika transaksi dibatalkan.',
        );
      }

      const newQtyMap = new Map(mergedNew.map((i) => [i.productId, i.qty]));
      const allProductIds = [
        ...new Set([...existingItemMap.keys(), ...newQtyMap.keys()]),
      ].sort();

      const lockedProducts =
        allProductIds.length > 0
          ? await tx
              .select()
              .from(products)
              .where(
                and(
                  eq(products.storeId, storeId),
                  inArray(products.id, allProductIds),
                ),
              )
              .for('update')
          : [];

      const productMap = new Map(lockedProducts.map((p) => [p.id, p]));

      // Hitung delta stok: oldQty - newQty (>0 kembali ke stok, <0 potong stok lagi)
      const stockUpdates = [];
      for (const productId of allProductIds) {
        const oldItem = existingItemMap.get(productId);
        const oldQty = oldItem ? Number(oldItem.qty) : 0;
        const newQty = newQtyMap.get(productId) || 0;
        const stockDelta = oldQty - newQty;

        const product = productMap.get(productId);
        if (!oldItem && (!product || !product.isActive)) {
          throw createHttpError(
            404,
            'PRODUCT_NOT_FOUND',
            `Produk baru dengan ID ${productId} tidak ditemukan atau tidak aktif.`,
          );
        }

        if (stockDelta !== 0 && product) {
          const nextStock = Number(product.stock) + stockDelta;
          if (nextStock < 0) {
            throw createHttpError(
              409,
              'INSUFFICIENT_STOCK',
              `Stok ${product.name} tidak mencukupi untuk koreksi (tersedia ${product.stock} ${product.unit}, tambahan dibutuhkan ${Math.abs(stockDelta)}).`,
            );
          }
          stockUpdates.push({ productId, nextStock });
        }
      }

      for (const upd of stockUpdates) {
        await tx
          .update(products)
          .set({ stock: upd.nextStock, updatedAt: now })
          .where(and(eq(products.id, upd.productId), eq(products.storeId, storeId)));
      }

      const rebuiltItems = [];
      nextTotalAmount = 0;
      nextTotalCost = 0;

      for (const entry of mergedNew) {
        const oldItem = existingItemMap.get(entry.productId);
        const product = productMap.get(entry.productId);
        const sellPrice = oldItem
          ? Number(oldItem.sellPrice)
          : Number(product.sellPrice);
        const costPrice = oldItem
          ? Number(oldItem.costPrice)
          : Number(product.costPrice);
        const subtotal = entry.qty * sellPrice;

        nextTotalAmount += subtotal;
        nextTotalCost += entry.qty * costPrice;

        rebuiltItems.push({
          transactionId: safeId,
          productId: entry.productId,
          productNameSnapshot: oldItem
            ? oldItem.productNameSnapshot
            : formatProductDisplayName(product.name, product.variant),
          unitSnapshot: oldItem ? oldItem.unitSnapshot : product.unit,
          qty: entry.qty,
          sellPrice,
          costPrice,
          subtotal,
        });
      }

      await tx
        .delete(transactionItems)
        .where(eq(transactionItems.transactionId, safeId));

      nextItems =
        rebuiltItems.length > 0
          ? await tx.insert(transactionItems).values(rebuiltItems).returning()
          : [];
      itemsChanged = true;
    } else if (payload.amount !== undefined && existingItems.length === 0) {
      nextTotalAmount = Number(payload.amount);
    }

    const nextPaymentMethod =
      payload.paymentMethod || existingTrx.paymentMethod;
    let nextCustomerId = existingTrx.customerId;
    let nextPaidAmount = Number(existingTrx.paidAmount);
    let nextStatus = existingTrx.status;
    let nextDueDate = existingTrx.dueDate;
    let customer = null;

    if (nextPaymentMethod === 'kasbon') {
      if (payload.customerId || payload.customerName) {
        customer = await resolveOrCreateCustomer(tx, storeId, {
          customerId: payload.customerId,
          customerName: payload.customerName,
          customerPhone: payload.customerPhone,
        });
        nextCustomerId = customer.id;
      } else if (!nextCustomerId) {
        throw createHttpError(
          400,
          'CUSTOMER_REQUIRED',
          'Mengubah metode bayar ke kasbon wajib menyertakan customerId atau customerName.',
        );
      }

      if (existingTrx.paymentMethod === 'tunai') {
        nextPaidAmount = 0;
        nextStatus = 'kasbon';
        nextDueDate = payload.dueDate
          ? new Date(payload.dueDate)
          : new Date(now.getTime() + SEVEN_DAYS_MS);
      } else {
        if (nextPaidAmount > nextTotalAmount) {
          throw createHttpError(
            409,
            'PAYMENT_EXCEEDS_TOTAL',
            `Total baru (${formatRupiahPlain(nextTotalAmount)}) lebih kecil dari nominal yang sudah dibayar (${formatRupiahPlain(nextPaidAmount)}).`,
          );
        }
        nextStatus = nextPaidAmount >= nextTotalAmount ? 'lunas' : 'kasbon';
        if (payload.dueDate) {
          nextDueDate = new Date(payload.dueDate);
        } else if (!nextDueDate) {
          nextDueDate = new Date(now.getTime() + SEVEN_DAYS_MS);
        }
      }
    } else {
      // 'tunai'
      nextPaidAmount = nextTotalAmount;
      nextStatus = 'lunas';
      nextDueDate = null;
      if (existingTrx.paymentMethod === 'kasbon' && !payload.customerId) {
        nextCustomerId = existingTrx.customerId;
      }
    }

    const changeParts = [];
    if (payload.reason && payload.reason.trim()) {
      changeParts.push(payload.reason.trim());
    }
    if (itemsChanged || nextTotalAmount !== beforeTotal) {
      changeParts.push(
        `${formatRupiahPlain(beforeTotal)} -> ${formatRupiahPlain(nextTotalAmount)}`,
      );
    }
    if (nextPaymentMethod !== existingTrx.paymentMethod) {
      changeParts.push(
        `metode ${existingTrx.paymentMethod} -> ${nextPaymentMethod}`,
      );
    }

    const correctionNote = `Koreksi: ${changeParts.length > 0 ? changeParts.join(', ') : 'penyesuaian transaksi'}.`;
    const mergedNotes = existingTrx.notes
      ? `${existingTrx.notes} | ${correctionNote}`
      : correctionNote;

    const [updatedTrx] = await tx
      .update(transactions)
      .set({
        customerId: nextCustomerId,
        paymentMethod: nextPaymentMethod,
        status: nextStatus,
        totalAmount: nextTotalAmount,
        totalCost: nextTotalCost,
        paidAmount: nextPaidAmount,
        dueDate: nextDueDate,
        isCorrected: true,
        notes: mergedNotes,
        updatedAt: now,
      })
      .where(and(eq(transactions.id, safeId), eq(transactions.storeId, storeId)))
      .returning();

    if (!customer && updatedTrx.customerId) {
      const [custRow] = await tx
        .select()
        .from(customers)
        .where(
          and(
            eq(customers.id, updatedTrx.customerId),
            eq(customers.storeId, storeId),
          ),
        )
        .limit(1);
      customer = custRow || null;
    }

    return serializeTransaction(updatedTrx, {
      items: nextItems,
      customer,
    });
  });

  return result;
}

export async function cancelTransaction(
  storeId,
  transactionId,
  { reason = '' } = {},
) {
  const safeId = assertValidUuid(transactionId, 'transactionId');

  const result = await db.transaction(async (tx) => {
    const [existingTrx] = await tx
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, safeId), eq(transactions.storeId, storeId)))
      .for('update')
      .limit(1);

    if (!existingTrx) {
      throw createHttpError(
        404,
        'TRANSACTION_NOT_FOUND',
        'Transaksi tidak ditemukan.',
      );
    }

    if (existingTrx.status === 'dibatalkan') {
      throw createHttpError(
        409,
        'TRANSACTION_ALREADY_CANCELLED',
        'Transaksi ini sudah dibatalkan sebelumnya.',
      );
    }

    if (
      existingTrx.type === 'sale' &&
      existingTrx.paymentMethod === 'kasbon' &&
      Number(existingTrx.paidAmount) > 0
    ) {
      throw createHttpError(
        409,
        'KASBON_ALREADY_PARTIALLY_PAID',
        'Kasbon ini sudah memiliki pembayaran sebagian. Sesuaikan pembayaran terlebih dahulu sebelum membatalkan.',
      );
    }

    const existingItems = await tx
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.transactionId, safeId));

    const now = new Date();

    if (existingItems.length > 0) {
      const qtyByProduct = new Map();
      for (const item of existingItems) {
        qtyByProduct.set(
          item.productId,
          (qtyByProduct.get(item.productId) || 0) + Number(item.qty),
        );
      }

      const sortedIds = [...qtyByProduct.keys()].sort();
      const lockedProducts = await tx
        .select()
        .from(products)
        .where(
          and(
            eq(products.storeId, storeId),
            inArray(products.id, sortedIds),
          ),
        )
        .for('update');

      for (const product of lockedProducts) {
        const restoreQty = qtyByProduct.get(product.id) || 0;
        if (restoreQty > 0) {
          await tx
            .update(products)
            .set({
              stock: Number(product.stock) + restoreQty,
              updatedAt: now,
            })
            .where(and(eq(products.id, product.id), eq(products.storeId, storeId)));
        }
      }
    }

    const cleanReason =
      typeof reason === 'string' && reason.trim()
        ? reason.trim()
        : 'Transaksi dibatalkan';

    const [cancelledTrx] = await tx
      .update(transactions)
      .set({
        status: 'dibatalkan',
        paidAmount: 0,
        cancelReason: cleanReason,
        cancelledAt: now,
        notes: existingTrx.notes || cleanReason,
        updatedAt: now,
      })
      .where(and(eq(transactions.id, safeId), eq(transactions.storeId, storeId)))
      .returning();

    let customer = null;
    if (cancelledTrx.customerId) {
      const [custRow] = await tx
        .select()
        .from(customers)
        .where(
          and(
            eq(customers.id, cancelledTrx.customerId),
            eq(customers.storeId, storeId),
          ),
        )
        .limit(1);
      customer = custRow || null;
    }

    return serializeTransaction(cancelledTrx, {
      items: existingItems,
      customer,
    });
  });

  return result;
}
