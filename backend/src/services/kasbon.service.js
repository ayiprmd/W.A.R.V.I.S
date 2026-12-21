import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  customers,
  kasbonPayments,
  stores,
  transactionItems,
  transactions,
  waSandboxMessages,
} from '../db/schema.js';
import {
  assertValidUuid,
  buildWhatsAppMeUrl,
  createHttpError,
  daysBetween,
  formatRupiahPlain,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  overdueDaysSince,
  serializeTransaction,
  summarizeKasbonNote,
} from '../utils/serializers.js';
import { generateNextTransactionCode } from './transaction.service.js';

export async function getKasbonSummary(storeId, { filter = 'all' } = {}) {
  const [customerRows, kasbonTrxRows, paymentRows] = await Promise.all([
    db
      .select()
      .from(customers)
      .where(eq(customers.storeId, storeId))
      .orderBy(asc(customers.name)),
    db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.storeId, storeId),
          eq(transactions.type, 'sale'),
          eq(transactions.paymentMethod, 'kasbon'),
          ne(transactions.status, 'dibatalkan'),
        ),
      )
      .orderBy(asc(transactions.createdAt), asc(transactions.id)),
    db
      .select()
      .from(kasbonPayments)
      .where(eq(kasbonPayments.storeId, storeId))
      .orderBy(desc(kasbonPayments.paidAt)),
  ]);

  const trxIds = kasbonTrxRows.map((t) => t.id);
  const itemRows =
    trxIds.length > 0
      ? await db
          .select()
          .from(transactionItems)
          .where(inArray(transactionItems.transactionId, trxIds))
      : [];

  const itemsByTrx = new Map();
  for (const item of itemRows) {
    const list = itemsByTrx.get(item.transactionId) || [];
    list.push(item);
    itemsByTrx.set(item.transactionId, list);
  }

  const trxByCustomer = new Map();
  for (const trx of kasbonTrxRows) {
    if (!trx.customerId) continue;
    const list = trxByCustomer.get(trx.customerId) || [];
    list.push(trx);
    trxByCustomer.set(trx.customerId, list);
  }

  const paymentsByCustomer = new Map();
  for (const pay of paymentRows) {
    const list = paymentsByCustomer.get(pay.customerId) || [];
    list.push(pay);
    paymentsByCustomer.set(pay.customerId, list);
  }

  // Fallback lastRemindedAt dari transaksi kasbon_payment (mis. demo Pak Hendra yang sudah lunas)
  const customerIdsWithoutActiveReminder = customerRows
    .filter((c) => {
      const notes = trxByCustomer.get(c.id) || [];
      return !notes.some((n) => n.lastRemindedAt);
    })
    .map((c) => c.id);

  const fallbackReminderMap = new Map();
  if (customerIdsWithoutActiveReminder.length > 0) {
    const reminderRows = await db
      .select({
        customerId: transactions.customerId,
        latest: sql`MAX(${transactions.lastRemindedAt})`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.storeId, storeId),
          inArray(transactions.customerId, customerIdsWithoutActiveReminder),
        ),
      )
      .groupBy(transactions.customerId);

    for (const row of reminderRows) {
      if (row.customerId && row.latest) {
        fallbackReminderMap.set(row.customerId, new Date(row.latest));
      }
    }
  }

  const nowMs = Date.now();
  const enrichedCustomers = customerRows.map((customer) => {
    const allNotes = trxByCustomer.get(customer.id) || [];
    const payments = paymentsByCustomer.get(customer.id) || [];

    let totalKasbon = 0;
    let totalPaidOnNotes = 0;
    let remainingBalance = 0;
    let oldestActiveNote = null;
    let maxOverdueDays = 0;
    let latestRemindedAt = null;
    const activeNotes = [];

    for (const note of allNotes) {
      const amount = Number(note.totalAmount || 0);
      const paid = Number(note.paidAmount || 0);
      const remaining = Math.max(0, amount - paid);
      totalKasbon += amount;
      totalPaidOnNotes += paid;

      if (note.lastRemindedAt) {
        const remindedTime = new Date(note.lastRemindedAt).getTime();
        if (!latestRemindedAt || remindedTime > new Date(latestRemindedAt).getTime()) {
          latestRemindedAt = note.lastRemindedAt;
        }
      }

      if (note.status === 'kasbon' && remaining > 0) {
        remainingBalance += remaining;
        if (!oldestActiveNote) oldestActiveNote = note;
        const noteOverdueDays = overdueDaysSince(note.dueDate, nowMs);
        if (noteOverdueDays > maxOverdueDays) maxOverdueDays = noteOverdueDays;

        const items = itemsByTrx.get(note.id) || [];
        activeNotes.push({
          id: note.id,
          transactionId: note.id,
          transactionCode: note.transactionCode,
          code: note.transactionCode,
          date: note.createdAt,
          dueDate: note.dueDate,
          type: items.length === 0 ? 'kasbon_money' : 'sale_kasbon',
          summary: summarizeKasbonNote(note, items),
          amount,
          paidAmount: paid,
          remaining,
          overdueDays: noteOverdueDays,
          ageDays: daysBetween(note.createdAt, nowMs),
          lastRemindedAt: note.lastRemindedAt || null,
          source: note.source,
        });
      }
    }

    if (!latestRemindedAt && fallbackReminderMap.has(customer.id)) {
      latestRemindedAt = fallbackReminderMap.get(customer.id);
    }

    const ageDays = oldestActiveNote
      ? daysBetween(oldestActiveNote.createdAt, nowMs)
      : 0;
    const isOverdue = remainingBalance > 0 && (maxOverdueDays > 0 || ageDays > 7);
    const totalPaymentsRecorded = payments.reduce(
      (sum, p) => sum + Number(p.amount || 0),
      0,
    );

    const formattedPayments = payments.map((p) => ({
      id: p.id,
      transactionId: p.transactionId || null,
      amount: Number(p.amount || 0),
      source: p.source,
      notes: p.notes || '',
      note: p.notes || '',
      paidAt: p.paidAt,
      date: p.paidAt,
    }));

    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone || '',
      hasPhone: Boolean(customer.phone && customer.phone.trim() && customer.phone !== '-'),
      notes: customer.notes || '',
      totalKasbon,
      totalPaid: Math.max(totalPaidOnNotes, totalPaymentsRecorded),
      totalPaidOnNotes,
      remainingBalance,
      // Alias ramah FE (TransactionsPage)
      balance: remainingBalance,
      oldestDebtDate: oldestActiveNote ? oldestActiveNote.createdAt : null,
      oldestDueDate: oldestActiveNote ? oldestActiveNote.dueDate : null,
      ageDays,
      overdueDays: maxOverdueDays,
      daysOverdue: maxOverdueDays,
      isOverdue,
      activeNoteCount: activeNotes.length,
      activeNotes,
      entries: activeNotes,
      payments: formattedPayments,
      lastRemindedAt: latestRemindedAt || null,
    };
  });

  const activeCustomers = enrichedCustomers.filter((c) => c.remainingBalance > 0);
  const summary = {
    totalReceivable: activeCustomers.reduce(
      (sum, c) => sum + c.remainingBalance,
      0,
    ),
    totalPaid: enrichedCustomers.reduce((sum, c) => sum + c.totalPaid, 0),
    activeCustomerCount: activeCustomers.length,
    overdueCount: activeCustomers.filter((c) => c.isOverdue).length,
    totalCustomers: enrichedCustomers.length,
  };

  const filterKey = String(filter || 'all').trim().toLowerCase();
  const filtered = enrichedCustomers.filter((c) => {
    if (filterKey === 'overdue' || filterKey === 'lewat jatuh tempo') {
      return c.isOverdue;
    }
    if (filterKey === 'lunas' || filterKey === 'paid') {
      return c.remainingBalance === 0;
    }
    if (filterKey === 'active' || filterKey === 'aktif') {
      return c.remainingBalance > 0;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    if (a.remainingBalance !== b.remainingBalance) {
      return b.remainingBalance - a.remainingBalance;
    }
    if (a.ageDays !== b.ageDays) return b.ageDays - a.ageDays;
    return a.name.localeCompare(b.name, 'id');
  });

  return {
    summary,
    customers: filtered,
  };
}

export async function recordKasbonPayment(
  storeId,
  customerId,
  { amount, source = 'manual', notes = '' },
) {
  const safeCustomerId = assertValidUuid(customerId, 'customerId');
  const payAmount = Number(amount);

  if (!Number.isInteger(payAmount) || payAmount <= 0) {
    throw createHttpError(
      400,
      'INVALID_AMOUNT',
      'Nominal pembayaran kasbon harus berupa bilangan bulat lebih dari Rp 0.',
    );
  }

  return db.transaction(async (tx) => {
    const [customer] = await tx
      .select()
      .from(customers)
      .where(
        and(eq(customers.id, safeCustomerId), eq(customers.storeId, storeId)),
      )
      .limit(1);

    if (!customer) {
      throw createHttpError(
        404,
        'CUSTOMER_NOT_FOUND',
        'Pelanggan tidak ditemukan.',
      );
    }

    const activeNotes = await tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.storeId, storeId),
          eq(transactions.customerId, safeCustomerId),
          eq(transactions.type, 'sale'),
          eq(transactions.paymentMethod, 'kasbon'),
          eq(transactions.status, 'kasbon'),
        ),
      )
      .orderBy(asc(transactions.createdAt), asc(transactions.id))
      .for('update');

    const totalRemaining = activeNotes.reduce(
      (sum, note) =>
        sum + Math.max(0, Number(note.totalAmount) - Number(note.paidAmount)),
      0,
    );

    if (totalRemaining <= 0) {
      throw createHttpError(
        409,
        'NO_ACTIVE_KASBON',
        `${customer.name} tidak memiliki sisa kasbon aktif.`,
      );
    }

    if (payAmount > totalRemaining) {
      throw createHttpError(
        400,
        'AMOUNT_EXCEEDS_BALANCE',
        `Nominal pembayaran (${formatRupiahPlain(payAmount)}) melebihi sisa kasbon ${customer.name} (${formatRupiahPlain(totalRemaining)}).`,
      );
    }

    const now = new Date();
    let remainingToAllocate = payAmount;
    const allocations = [];

    for (const note of activeNotes) {
      if (remainingToAllocate <= 0) break;
      const previousPaid = Number(note.paidAmount);
      const total = Number(note.totalAmount);
      const noteRemaining = Math.max(0, total - previousPaid);
      if (noteRemaining <= 0) continue;

      const allocated = Math.min(remainingToAllocate, noteRemaining);
      const newPaid = previousPaid + allocated;
      const newStatus = newPaid >= total ? 'lunas' : 'kasbon';

      await tx
        .update(transactions)
        .set({
          paidAmount: newPaid,
          status: newStatus,
          updatedAt: now,
        })
        .where(and(eq(transactions.id, note.id), eq(transactions.storeId, storeId)));

      allocations.push({
        transactionId: note.id,
        transactionCode: note.transactionCode,
        allocated,
        previousPaid,
        newPaid,
        newRemaining: Math.max(0, total - newPaid),
        newStatus,
      });

      remainingToAllocate -= allocated;
    }

    const newBalance = totalRemaining - payAmount;
    const paymentNote =
      notes && notes.trim()
        ? notes.trim()
        : newBalance === 0
          ? 'Lunas penuh'
          : 'Cicilan kasbon';

    const transactionCode = await generateNextTransactionCode(tx, storeId);

    const [paymentTrx] = await tx
      .insert(transactions)
      .values({
        storeId,
        transactionCode,
        customerId: safeCustomerId,
        type: 'kasbon_payment',
        paymentMethod: 'tunai',
        status: 'lunas',
        totalAmount: payAmount,
        totalCost: 0,
        paidAmount: payAmount,
        dueDate: null,
        isCorrected: false,
        source,
        notes: paymentNote,
      })
      .returning();

    const [paymentRow] = await tx
      .insert(kasbonPayments)
      .values({
        storeId,
        customerId: safeCustomerId,
        transactionId: paymentTrx.id,
        amount: payAmount,
        source,
        notes: paymentNote,
        paidAt: now,
      })
      .returning();

    return {
      payment: {
        id: paymentRow.id,
        storeId: paymentRow.storeId,
        customerId: paymentRow.customerId,
        transactionId: paymentRow.transactionId,
        amount: Number(paymentRow.amount),
        source: paymentRow.source,
        notes: paymentRow.notes || '',
        note: paymentRow.notes || '',
        paidAt: paymentRow.paidAt,
      },
      transaction: serializeTransaction(paymentTrx, {
        items: [],
        customer,
      }),
      allocations,
      customer: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone || '',
        previousBalance: totalRemaining,
        remainingBalance: newBalance,
        balance: newBalance,
        isPaidOff: newBalance === 0,
      },
    };
  });
}

export async function sendKasbonReminder(
  storeId,
  customerId,
  { customMessage = '' } = {},
) {
  const safeCustomerId = assertValidUuid(customerId, 'customerId');

  return db.transaction(async (tx) => {
    const [store] = await tx
      .select()
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1);

    if (!store) {
      throw createHttpError(404, 'STORE_NOT_FOUND', 'Data warung tidak ditemukan.');
    }

    const [customer] = await tx
      .select()
      .from(customers)
      .where(
        and(eq(customers.id, safeCustomerId), eq(customers.storeId, storeId)),
      )
      .limit(1);

    if (!customer) {
      throw createHttpError(
        404,
        'CUSTOMER_NOT_FOUND',
        'Pelanggan tidak ditemukan.',
      );
    }

    const activeNotes = await tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.storeId, storeId),
          eq(transactions.customerId, safeCustomerId),
          eq(transactions.type, 'sale'),
          eq(transactions.paymentMethod, 'kasbon'),
          eq(transactions.status, 'kasbon'),
        ),
      )
      .orderBy(asc(transactions.createdAt), asc(transactions.id));

    const remainingBalance = activeNotes.reduce(
      (sum, note) =>
        sum + Math.max(0, Number(note.totalAmount) - Number(note.paidAmount)),
      0,
    );

    if (remainingBalance <= 0) {
      throw createHttpError(
        409,
        'NO_ACTIVE_KASBON',
        `${customer.name} sudah tidak memiliki sisa kasbon aktif.`,
      );
    }

    if (!customer.phone || !customer.phone.trim() || customer.phone === '-') {
      throw createHttpError(
        400,
        'CUSTOMER_PHONE_MISSING',
        `Nomor WhatsApp ${customer.name} belum tercatat. Tambahkan nomor WA terlebih dahulu.`,
      );
    }

    const messageBody =
      customMessage && customMessage.trim()
        ? customMessage.trim()
        : `Assalamualaikum ${customer.name}, izin mengingatkan catatan kasbon di ${store.name} sebesar ${formatRupiahPlain(remainingBalance)}. Jika sudah sempat bisa mampir ke warung ya. Terima kasih banyak.`;

    const now = new Date();
    let sandboxMessage = null;
    let waUrl = null;
    let deliveryChannel = 'sandbox';
    const isSandbox = store.waMode !== 'real';

    if (isSandbox) {
      const [inserted] = await tx
        .insert(waSandboxMessages)
        .values({
          storeId,
          recipientName: customer.name,
          recipientPhone: customer.phone,
          messageType: 'kasbon_reminder',
          referenceId: customer.id,
          messageBody,
          status: 'sent_simulated',
        })
        .returning();
      sandboxMessage = inserted;
    } else {
      waUrl = buildWhatsAppMeUrl(customer.phone, messageBody);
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
              target: customer.phone,
              message: messageBody,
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

    const activeNoteIds = activeNotes.map((n) => n.id);
    if (activeNoteIds.length > 0) {
      await tx
        .update(transactions)
        .set({ lastRemindedAt: now, updatedAt: now })
        .where(
          and(
            eq(transactions.storeId, storeId),
            inArray(transactions.id, activeNoteIds),
          ),
        );
    }

    return {
      ok: true,
      customerId: customer.id,
      customerName: customer.name,
      recipientPhone: customer.phone,
      remainingBalance,
      waMode: isSandbox ? 'sandbox' : 'real',
      deliveryChannel,
      waUrl,
      status: isSandbox
        ? 'sent_simulated'
        : deliveryChannel === 'gateway'
          ? 'sent'
          : 'ready_wa_me',
      lastRemindedAt: now,
      updatedTransactionsCount: activeNoteIds.length,
      messagePreview: messageBody,
      sandboxMessage,
    };
  });
}

export async function updateCustomer(
  storeId,
  customerId,
  { name, phone, notes },
) {
  const safeCustomerId = assertValidUuid(customerId, 'customerId');

  const [existing] = await db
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
      'Pelanggan tidak ditemukan.',
    );
  }

  const patch = { updatedAt: new Date() };
  if (name !== undefined) {
    const trimmedName = String(name || '').trim();
    if (!trimmedName) {
      throw createHttpError(400, 'INVALID_NAME', 'Nama pelanggan tidak boleh kosong.');
    }
    patch.name = trimmedName;
  }

  if (phone !== undefined) {
    if (phone === null || String(phone).trim() === '') {
      patch.phone = null;
    } else {
      const normalized = normalizeWhatsAppNumber(phone);
      if (!isValidWhatsAppNumber(normalized)) {
        throw createHttpError(
          400,
          'INVALID_PHONE',
          'Format nomor WhatsApp tidak valid. Gunakan awalan 08... atau 628....',
        );
      }
      patch.phone = normalized;
    }
  }

  if (notes !== undefined) {
    patch.notes = notes === null ? null : String(notes).trim() || null;
  }

  const [updated] = await db
    .update(customers)
    .set(patch)
    .where(
      and(eq(customers.id, safeCustomerId), eq(customers.storeId, storeId)),
    )
    .returning();

  return {
    id: updated.id,
    storeId: updated.storeId,
    name: updated.name,
    phone: updated.phone || '',
    hasPhone: Boolean(updated.phone && updated.phone.trim() && updated.phone !== '-'),
    notes: updated.notes || '',
    updatedAt: updated.updatedAt,
  };
}
