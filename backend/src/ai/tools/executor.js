import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agentAuditLogs, products } from '../../db/schema.js';
import {
  recordKasbonPayment,
  sendKasbonReminder,
} from '../../services/kasbon.service.js';
import { recordStockOpname } from '../../services/opname.service.js';
import {
  createPurchaseOrder,
  directReceivePurchaseOrder,
  receivePurchaseOrder,
  sendPurchaseOrder,
  updatePurchaseOrderDraft,
} from '../../services/po.service.js';
import {
  createProduct,
  softDeleteProduct,
  updateProduct,
} from '../../services/product.service.js';
import {
  updateStoreProfile,
  updateTtsSettings,
  updateWaSettings,
} from '../../services/settings.service.js';
import {
  createSupplier,
  softDeleteSupplier,
  updateSupplier,
} from '../../services/supplier.service.js';
import { updateCustomer } from '../../services/kasbon.service.js';
import {
  cancelTransaction,
  correctTransaction,
  createTransaction,
} from '../../services/transaction.service.js';
import {
  assertValidUuid,
  createHttpError,
  formatRupiahPlain,
} from '../../utils/serializers.js';
import { serializeHitlCard } from './hitl-card.js';

const inFlightActionIds = new Set();

export async function getPendingActionById(storeId, actionId) {
  const safeId = assertValidUuid(actionId, 'actionId');
  const [row] = await db
    .select()
    .from(agentAuditLogs)
    .where(and(eq(agentAuditLogs.id, safeId), eq(agentAuditLogs.storeId, storeId)))
    .limit(1);
  return row || null;
}

/**
 * Klaim atomik di level SQL agar hanya satu request (lintas instance serverless)
 * yang dapat mengeksekusi aksi HITL dari status `pending`.
 */
export async function claimPendingAction(storeId, actionId) {
  const safeId = assertValidUuid(actionId, 'actionId');
  const [claimed] = await db
    .update(agentAuditLogs)
    .set({ status: 'processing' })
    .where(
      and(
        eq(agentAuditLogs.id, safeId),
        eq(agentAuditLogs.storeId, storeId),
        eq(agentAuditLogs.status, 'pending'),
      ),
    )
    .returning();
  return claimed || null;
}

/**
 * Menandai kartu kedaluwarsa secara kondisional hanya jika masih `pending`.
 */
export async function expirePendingAction(storeId, actionId) {
  const safeId = assertValidUuid(actionId, 'actionId');
  const [expired] = await db
    .update(agentAuditLogs)
    .set({
      status: 'cancelled',
      payloadAfter: {
        expired: true,
        expiredAt: new Date().toISOString(),
        executionResult: 'Sudah lewat 15 menit tanpa tindakan.',
      },
    })
    .where(
      and(
        eq(agentAuditLogs.id, safeId),
        eq(agentAuditLogs.storeId, storeId),
        eq(agentAuditLogs.status, 'pending'),
      ),
    )
    .returning();
  return expired || null;
}

/**
 * Memeriksa status terbaru di DB ketika klaim kondisional gagal (0 rows affected)
 * agar respons konflik akurat (sedang diproses vs sudah diproses/kedaluwarsa).
 */
export async function throwConflictForUnclaimedAction(storeId, actionId) {
  const current = await getPendingActionById(storeId, actionId);
  if (!current) {
    throw createHttpError(404, 'ACTION_NOT_FOUND', 'Aksi HITL tidak ditemukan.');
  }
  if (current.status === 'processing') {
    throw createHttpError(
      409,
      'ACTION_IN_PROGRESS',
      'Aksi sedang diproses, mohon tunggu sebentar.',
    );
  }
  if (current.status === 'cancelled' && current.payloadAfter?.expired) {
    throw createHttpError(
      410,
      'ACTION_EXPIRED',
      'Kartu persetujuan sudah kedaluwarsa (lebih dari 15 menit). Silakan ulangi perintah.',
    );
  }
  throw createHttpError(
    409,
    'ACTION_ALREADY_PROCESSED',
    `Aksi ini sudah diproses sebelumnya (status: ${current.status}).`,
  );
}

/**
 * Mengeksekusi actionPayload tersimpan di DB (BUKAN body dari klien!)
 * melalui service layer asli backend/src/services/*.service.js.
 */
export async function executePendingAction(
  storeId,
  actionRow,
  { approvalMethod = 'direct_click', alreadyClaimed = false } = {},
) {
  if (!actionRow) {
    throw createHttpError(404, 'ACTION_NOT_FOUND', 'Aksi HITL tidak ditemukan.');
  }
  if (!alreadyClaimed) {
    if (actionRow.status === 'processing') {
      throw createHttpError(
        409,
        'ACTION_IN_PROGRESS',
        'Aksi sedang diproses, mohon tunggu sebentar.',
      );
    }
    if (actionRow.status !== 'pending') {
      throw createHttpError(
        409,
        'ACTION_ALREADY_PROCESSED',
        `Aksi ini sudah diproses sebelumnya (status: ${actionRow.status}).`,
      );
    }
    if (actionRow.expiresAt && new Date(actionRow.expiresAt).getTime() <= Date.now()) {
      await expirePendingAction(storeId, actionRow.id);
      throw createHttpError(
        410,
        'ACTION_EXPIRED',
        'Kartu persetujuan sudah kedaluwarsa (lebih dari 15 menit). Silakan ulangi perintah.',
      );
    }
  }

  if (inFlightActionIds.has(actionRow.id)) {
    throw createHttpError(
      409,
      'ACTION_IN_PROGRESS',
      'Aksi sedang diproses, mohon tunggu sebentar.',
    );
  }

  inFlightActionIds.add(actionRow.id);
  let claimedInDb = Boolean(alreadyClaimed);
  let finalized = false;

  try {
    if (!claimedInDb) {
      const claimedRow = await claimPendingAction(storeId, actionRow.id);
      if (!claimedRow) {
        await throwConflictForUnclaimedAction(storeId, actionRow.id);
      }
      claimedInDb = true;
    }

    const payload = actionRow.actionPayload || {};
    const toolName = actionRow.toolName || payload.toolName || '';
    const source = actionRow.inputSource === 'voice' ? 'voice' : 'manual';

    let executionResult = 'Berhasil dieksekusi.';
    let referenceCode = actionRow.referenceCode || null;
    let relatedEntityType = null;
    let relatedEntityId = null;
    let resultSnapshot = null;
    let waUrl = null;

    if (toolName === 'recordSale') {
      const trx = await createTransaction(storeId, {
        paymentMethod: payload.paymentMethod || 'tunai',
        items: payload.items || [],
        customerId: payload.customerId || null,
        customerName: payload.customerName || '',
        customerPhone: payload.customerPhone || '',
        source,
        notes: payload.notes || '',
      });
      referenceCode = trx.transactionCode;
      relatedEntityType = 'transaction';
      relatedEntityId = trx.id;
      resultSnapshot = {
        transactionCode: trx.transactionCode,
        totalAmount: trx.totalAmount,
        paymentMethod: trx.paymentMethod,
      };
      executionResult =
        trx.paymentMethod === 'kasbon'
          ? `Kasbon ${trx.customerName || ''} ${trx.transactionCode} sebesar ${formatRupiahPlain(trx.totalAmount)} tersimpan.`
          : `Penjualan ${trx.transactionCode} sebesar ${formatRupiahPlain(trx.totalAmount)} tersimpan.`;
    } else if (toolName === 'recordKasbonPayment') {
      const res = await recordKasbonPayment(storeId, payload.customerId, {
        amount: Number(payload.amount),
        source,
        notes: payload.notes || 'Pembayaran kasbon via Notara',
      });
      referenceCode = res.paymentTransaction?.transactionCode || null;
      relatedEntityType = 'customer';
      relatedEntityId = payload.customerId;
      const paid = Number(res.paidAmount ?? payload.amount);
      const remaining = Number(res.remainingBalance ?? payload.afterBalance ?? 0);
      resultSnapshot = {
        paidAmount: paid,
        remainingBalance: remaining,
      };
      executionResult = `Pembayaran kasbon ${payload.customerName} ${formatRupiahPlain(paid)} tercatat. Sisa ${formatRupiahPlain(remaining)}.`;
    } else if (toolName === 'prepareStockOpname') {
      const res = await recordStockOpname(storeId, {
        items: payload.items || [],
        source,
      });
      relatedEntityType = 'stock_opname';
      relatedEntityId = res.items?.[0]?.id || null;
      resultSnapshot = {
        count: res.count,
        items: (res.items || []).map((it) => ({
          productId: it.productId,
          productName: it.productName,
          systemStock: it.systemStock,
          physicalStock: it.physicalStock,
          difference: it.difference,
        })),
      };
      executionResult = `Stok opname untuk ${res.count} produk berhasil disimpan.`;
    } else if (toolName === 'prepareTransactionCorrection') {
      const trx = await correctTransaction(storeId, payload.transactionId, {
        items: payload.items,
        paymentMethod: payload.paymentMethod,
        customerId: payload.customerId,
        customerName: payload.customerName,
        customerPhone: payload.customerPhone,
        notes: payload.notes,
        reason: payload.reason,
      });
      referenceCode = trx.transactionCode;
      relatedEntityType = 'transaction';
      relatedEntityId = trx.id;
      resultSnapshot = {
        transactionCode: trx.transactionCode,
        totalAmount: trx.totalAmount,
        paymentMethod: trx.paymentMethod,
      };
      executionResult = `Transaksi ${trx.transactionCode} berhasil dikoreksi menjadi ${formatRupiahPlain(trx.totalAmount)}.`;
    } else if (toolName === 'draftPurchaseOrder') {
      const po = await createPurchaseOrder(storeId, {
        supplierId: payload.supplierId,
        items: payload.items || [],
        waMessageDraft: payload.waMessageDraft || '',
      });
      referenceCode = po.poCode;
      relatedEntityType = 'purchase_order';
      relatedEntityId = po.id;
      resultSnapshot = {
        poCode: po.poCode,
        supplierName: po.supplierName,
        estimatedTotal: po.estimatedTotal,
        status: po.status,
      };
      executionResult = `Draf pesanan ${po.poCode} untuk ${po.supplierName} berhasil disimpan.`;
    } else if (toolName === 'sendPurchaseOrderWA') {
      if (payload.waMessageOverride) {
        await updatePurchaseOrderDraft(storeId, payload.purchaseOrderId, {
          waMessageDraft: payload.waMessageOverride,
        });
      }
      const res = await sendPurchaseOrder(storeId, payload.purchaseOrderId);
      const effectiveWaMode = res.waModeUsed || res.waMode || 'sandbox';
      referenceCode = res.poCode || payload.poCode || null;
      relatedEntityType = 'purchase_order';
      relatedEntityId = payload.purchaseOrderId;
      waUrl = effectiveWaMode === 'real' ? res.waUrl || null : null;
      resultSnapshot = {
        poCode: referenceCode,
        waMode: effectiveWaMode,
        status: res.status,
        ...(waUrl ? { waUrl } : {}),
      };
      executionResult =
        effectiveWaMode === 'real'
          ? res.deliveryChannel === 'gateway'
            ? `Pesan WhatsApp pesanan ${referenceCode} berhasil dikirim ke ${payload.supplierName}.`
            : `Pesan WhatsApp pesanan ${referenceCode} untuk ${payload.supplierName} siap dikirim. Tekan tombol Buka WhatsApp untuk melanjutkan.`
          : `Pesan WhatsApp pesanan ${referenceCode} disimulasikan terkirim ke ${payload.supplierName} (mode Sandbox).`;
    } else if (toolName === 'sendKasbonReminderWA') {
      const res = await sendKasbonReminder(storeId, payload.customerId, {
        customMessage: payload.customMessage || '',
      });
      relatedEntityType = 'customer';
      relatedEntityId = payload.customerId;
      waUrl = res.waMode === 'real' ? res.waUrl || null : null;
      resultSnapshot = {
        customerName: res.customerName,
        remainingBalance: res.remainingBalance,
        waMode: res.waMode,
        status: res.status,
        ...(waUrl ? { waUrl } : {}),
      };
      executionResult =
        res.waMode === 'real'
          ? res.deliveryChannel === 'gateway'
            ? `Pengingat kasbon WhatsApp berhasil dikirim ke ${res.customerName}.`
            : `Pengingat kasbon WhatsApp untuk ${res.customerName} siap dikirim. Tekan tombol Buka WhatsApp untuk melanjutkan.`
          : `Pengingat kasbon WhatsApp untuk ${res.customerName} tercatat di Sandbox.`;
    } else if (toolName === 'deleteProduct') {
      const res = await softDeleteProduct(storeId, payload.productId);
      referenceCode = payload.sku || res.product?.sku || null;
      relatedEntityType = 'product';
      relatedEntityId = payload.productId;
      resultSnapshot = {
        productId: payload.productId,
        isActive: false,
      };
      executionResult = res.message || `Produk ${payload.productName} berhasil dinonaktifkan.`;
    } else if (toolName === 'cancelTransaction') {
      const trx = await cancelTransaction(storeId, payload.transactionId, {
        reason: payload.reason || 'Dibatalkan via Notara',
      });
      referenceCode = trx.transactionCode;
      relatedEntityType = 'transaction';
      relatedEntityId = trx.id;
      resultSnapshot = {
        transactionCode: trx.transactionCode,
        status: trx.status,
        totalAmount: trx.totalAmount,
      };
      executionResult = `Transaksi ${trx.transactionCode} dibatalkan dan stok barang telah dikembalikan.`;
    } else if (toolName === 'manageSupplier') {
      const action = payload.action;
      const linkProductIds = Array.isArray(payload.linkProductIds)
        ? payload.linkProductIds.filter(Boolean)
        : [];
      const linkedProductNames = Array.isArray(payload.linkedProductNames)
        ? payload.linkedProductNames.filter(Boolean)
        : [];
      const formatLinkedList = (names) => {
        if (names.length === 0) return '';
        if (names.length === 1) return names[0];
        if (names.length === 2) return `${names[0]} dan ${names[1]}`;
        return `${names.slice(0, -1).join(', ')}, dan ${names[names.length - 1]}`;
      };

      if (action === 'create') {
        const created = await createSupplier(storeId, {
          name: payload.name,
          whatsappNumber: payload.whatsappNumber,
          specialtyCategories: payload.specialtyCategories || [],
          notes: payload.notes || null,
        });
        if (linkProductIds.length > 0) {
          await db
            .update(products)
            .set({ defaultSupplierId: created.id, updatedAt: new Date() })
            .where(
              and(
                eq(products.storeId, storeId),
                eq(products.isActive, true),
                inArray(products.id, linkProductIds),
              ),
            );
        }
        referenceCode = created.whatsappNumber;
        relatedEntityType = 'supplier';
        relatedEntityId = created.id;
        resultSnapshot = {
          supplierId: created.id,
          name: created.name,
          whatsappNumber: created.whatsappNumber,
          linkedProductIds: linkProductIds,
        };
        executionResult =
          linkedProductNames.length > 0
            ? `Supplier ${created.name} (${created.whatsappNumber}) berhasil ditambahkan dan dihubungkan ke ${formatLinkedList(linkedProductNames)}.`
            : `Supplier ${created.name} (${created.whatsappNumber}) berhasil ditambahkan.`;
      } else if (action === 'update') {
        const hasSupplierFieldUpdates =
          payload.updates && Object.keys(payload.updates).length > 0;
        const updated = hasSupplierFieldUpdates
          ? await updateSupplier(
              storeId,
              payload.supplierId,
              payload.updates || {},
            )
          : {
              id: payload.supplierId,
              name: payload.supplierName,
              whatsappNumber: payload.whatsappNumber,
            };
        if (linkProductIds.length > 0) {
          await db
            .update(products)
            .set({ defaultSupplierId: updated.id, updatedAt: new Date() })
            .where(
              and(
                eq(products.storeId, storeId),
                eq(products.isActive, true),
                inArray(products.id, linkProductIds),
              ),
            );
        }
        referenceCode = updated.whatsappNumber;
        relatedEntityType = 'supplier';
        relatedEntityId = updated.id;
        resultSnapshot = {
          supplierId: updated.id,
          name: updated.name,
          whatsappNumber: updated.whatsappNumber,
          linkedProductIds: linkProductIds,
        };
        if (hasSupplierFieldUpdates && linkedProductNames.length > 0) {
          executionResult = `Data supplier ${updated.name} berhasil diperbarui dan dihubungkan ke ${formatLinkedList(linkedProductNames)}.`;
        } else if (linkedProductNames.length > 0) {
          executionResult = `${formatLinkedList(linkedProductNames)} berhasil dihubungkan ke supplier ${updated.name}.`;
        } else {
          executionResult = `Data supplier ${updated.name} berhasil diperbarui (${updated.whatsappNumber}).`;
        }
      } else if (action === 'delete') {
        const res = await softDeleteSupplier(storeId, payload.supplierId);
        referenceCode = payload.whatsappNumber || null;
        relatedEntityType = 'supplier';
        relatedEntityId = payload.supplierId;
        resultSnapshot = {
          supplierId: payload.supplierId,
          isActive: false,
          detachedProductsCount: res.detachedProductsCount,
        };
        executionResult = res.message || `Supplier ${payload.supplierName} berhasil dinonaktifkan.`;
      } else {
        throw createHttpError(400, 'INVALID_ACTION', `Aksi supplier "${action}" tidak dikenali.`);
      }
    } else if (toolName === 'manageProduct') {
      const action = payload.action;
      if (action === 'create') {
        const rawData = payload.productData || {};
        const rawInitialStock =
          rawData.stock ??
          rawData.initialStock ??
          payload.stock ??
          payload.initialStock ??
          0;
        const parsedStock = Number(rawInitialStock);
        const productInput = {
          name: rawData.name || payload.name,
          variant: rawData.variant ?? null,
          category: rawData.category || 'Lainnya',
          unit: rawData.unit || 'pcs',
          packUnit: rawData.packUnit ?? null,
          packConversion: Math.max(1, Math.floor(Number(rawData.packConversion || 1))),
          sellPrice: Math.max(0, Math.floor(Number(rawData.sellPrice ?? 0))),
          costPrice: Math.max(0, Math.floor(Number(rawData.costPrice ?? 0))),
          stock: Math.max(0, Math.floor(Number.isFinite(parsedStock) ? parsedStock : 0)),
          minStock: Math.max(0, Math.floor(Number(rawData.minStock ?? 5))),
          aliases: Array.isArray(rawData.aliases) ? rawData.aliases : [],
          defaultSupplierId: rawData.defaultSupplierId ?? null,
        };
        const created = await createProduct(storeId, productInput);
        referenceCode = created.sku;
        relatedEntityType = 'product';
        relatedEntityId = created.id;
        const createdLabel = created.displayName || created.name;
        resultSnapshot = {
          productId: created.id,
          sku: created.sku,
          name: createdLabel,
          category: created.category,
          unit: created.unit,
          costPrice: created.costPrice,
          sellPrice: created.sellPrice,
          stock: created.stock,
          minStock: created.minStock,
        };
        executionResult = `Produk baru ${createdLabel} (${formatRupiahPlain(created.sellPrice)}, stok awal ${created.stock} ${created.unit}) berhasil ditambahkan.`;
      } else if (action === 'update') {
        const updated = await updateProduct(
          storeId,
          payload.productId,
          payload.updates || {},
        );
        const updatedLabel = updated.displayName || updated.name;
        referenceCode = updated.sku;
        relatedEntityType = 'product';
        relatedEntityId = updated.id;
        resultSnapshot = {
          productId: updated.id,
          sku: updated.sku,
          name: updatedLabel,
          sellPrice: updated.sellPrice,
          costPrice: updated.costPrice,
          minStock: updated.minStock,
        };
        executionResult = `Data produk ${updatedLabel} berhasil diperbarui.`;
      } else {
        throw createHttpError(400, 'INVALID_ACTION', `Aksi produk "${action}" tidak dikenali.`);
      }
    } else if (toolName === 'manageCustomer') {
      const updated = await updateCustomer(
        storeId,
        payload.customerId,
        payload.updates || {},
      );
      referenceCode = updated.phone || null;
      relatedEntityType = 'customer';
      relatedEntityId = updated.id;
      resultSnapshot = {
        customerId: updated.id,
        name: updated.name,
        phone: updated.phone,
      };
      executionResult = `Kontak pelanggan ${updated.name} berhasil diperbarui${updated.phone ? ` (${updated.phone})` : ''}.`;
    } else if (toolName === 'receivePurchaseOrder') {
      if (payload.mode === 'po') {
        const res = await receivePurchaseOrder(storeId, payload.purchaseOrderId, {
          items: payload.items || [],
          actualTotal: payload.actualTotal,
        });
        referenceCode = res.poCode;
        relatedEntityType = 'purchase_order';
        relatedEntityId = res.id;
        resultSnapshot = {
          poCode: res.poCode,
          status: res.status,
          priceHistoryRecorded: res.priceHistoryRecorded,
        };
        executionResult = `Penerimaan barang ${res.poCode} tercatat (${res.status === 'received' ? 'lengkap' : 'sebagian'}), stok dan harga referensi diperbarui.`;
      } else if (payload.mode === 'direct') {
        const res = await directReceivePurchaseOrder(storeId, {
          supplierId: payload.supplierId || null,
          items: payload.items || [],
          actualTotal: payload.actualTotal || 0,
          notes: payload.notes || '',
        });
        referenceCode = res.poCode;
        relatedEntityType = 'purchase_order';
        relatedEntityId = res.id;
        resultSnapshot = {
          poCode: res.poCode,
          status: res.status,
          actualTotal: res.actualTotal,
        };
        executionResult = `Barang masuk langsung ${res.poCode} berhasil dicatat dan stok telah bertambah.`;
      } else {
        throw createHttpError(400, 'INVALID_MODE', `Mode penerimaan "${payload.mode}" tidak dikenali.`);
      }
    } else if (toolName === 'updateStoreSettings') {
      const updatedParts = [];
      if (payload.profileUpdates && Object.keys(payload.profileUpdates).length > 0) {
        await updateStoreProfile(storeId, payload.profileUpdates);
        updatedParts.push('profil warung');
      }
      if (payload.waUpdates && Object.keys(payload.waUpdates).length > 0) {
        await updateWaSettings(storeId, payload.waUpdates);
        updatedParts.push(`mode WA (${payload.waUpdates.waMode})`);
      }
      if (payload.ttsUpdates && Object.keys(payload.ttsUpdates).length > 0) {
        await updateTtsSettings(storeId, payload.ttsUpdates);
        updatedParts.push('preferensi suara TTS');
      }
      relatedEntityType = 'settings';
      resultSnapshot = {
        profileUpdates: payload.profileUpdates || null,
        waUpdates: payload.waUpdates || null,
        ttsUpdates: payload.ttsUpdates || null,
      };
      executionResult = `Pengaturan ${updatedParts.join(', ') || 'warung'} berhasil diperbarui.`;
    } else {
      throw createHttpError(
        400,
        'UNKNOWN_TOOL',
        `Tipe aksi "${toolName}" tidak dikenali untuk eksekusi HITL.`,
      );
    }

    const executedAt = new Date().toISOString();
    const [updatedRow] = await db
      .update(agentAuditLogs)
      .set({
        status: 'approved',
        approvalMethod,
        referenceCode,
        payloadAfter: {
          executedAt,
          executionResult,
          relatedEntityType,
          relatedEntityId,
          ...(waUrl ? { waUrl } : {}),
          result: resultSnapshot,
        },
      })
      .where(
        and(
          eq(agentAuditLogs.id, actionRow.id),
          eq(agentAuditLogs.storeId, storeId),
          eq(agentAuditLogs.status, 'processing'),
        ),
      )
      .returning();
    finalized = true;

    return {
      status: 'approved',
      approvalMethod,
      referenceCode,
      executionResult,
      relatedEntityType,
      relatedEntityId,
      ...(waUrl ? { waUrl } : {}),
      card: serializeHitlCard(updatedRow || { ...actionRow, status: 'approved' }),
    };
  } catch (err) {
    if (claimedInDb && !finalized) {
      try {
        await db
          .update(agentAuditLogs)
          .set({ status: 'pending' })
          .where(
            and(
              eq(agentAuditLogs.id, actionRow.id),
              eq(agentAuditLogs.storeId, storeId),
              eq(agentAuditLogs.status, 'processing'),
            ),
          );
      } catch (releaseErr) {
        console.error('Gagal mengembalikan status aksi HITL ke pending:', releaseErr);
      }
    }
    throw err;
  } finally {
    inFlightActionIds.delete(actionRow.id);
  }
}

export async function rejectPendingAction(storeId, actionRow) {
  if (!actionRow) {
    throw createHttpError(404, 'ACTION_NOT_FOUND', 'Aksi HITL tidak ditemukan.');
  }
  if (actionRow.status === 'processing' || inFlightActionIds.has(actionRow.id)) {
    throw createHttpError(
      409,
      'ACTION_IN_PROGRESS',
      'Aksi sedang diproses, mohon tunggu sebentar.',
    );
  }
  if (actionRow.status !== 'pending') {
    throw createHttpError(
      409,
      'ACTION_ALREADY_PROCESSED',
      `Aksi ini sudah diproses sebelumnya (status: ${actionRow.status}).`,
    );
  }

  inFlightActionIds.add(actionRow.id);
  try {
    const cancelledAt = new Date().toISOString();
    const [updatedRow] = await db
      .update(agentAuditLogs)
      .set({
        status: 'cancelled',
        approvalMethod: 'none',
        payloadAfter: {
          cancelledAt,
          executionResult: 'Dibatalkan oleh pemilik warung.',
        },
      })
      .where(
        and(
          eq(agentAuditLogs.id, actionRow.id),
          eq(agentAuditLogs.storeId, storeId),
          eq(agentAuditLogs.status, 'pending'),
        ),
      )
      .returning();

    if (!updatedRow) {
      await throwConflictForUnclaimedAction(storeId, actionRow.id);
    }

    return {
      status: 'cancelled',
      reply: 'Oke, tindakan dibatalkan.',
      card: serializeHitlCard(updatedRow),
    };
  } finally {
    inFlightActionIds.delete(actionRow.id);
  }
}
