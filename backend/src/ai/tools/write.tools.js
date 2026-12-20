import { tool } from 'ai';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.js';
import {
  customers,
  products,
  purchaseOrderItems,
  purchaseOrders,
  supplierPriceHistory,
  suppliers,
  transactionItems,
  transactions,
} from '../../db/schema.js';
import { getKasbonSummary } from '../../services/kasbon.service.js';
import { findSimilarProducts } from '../../services/product.service.js';
import { getRestockRecommendations } from '../../services/restock.service.js';
import {
  formatRupiahPlain,
  isActiveRealSupplier,
  isValidUuid,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  parseAliases,
  parseStringArray,
} from '../../utils/serializers.js';
import { createPendingAction } from './hitl-card.js';

// Groq (gpt-oss-120b) sering mengirim null untuk field opsional; gunakan .nullish() agar validasi JSON Schema tidak gagal 400.
const optStr = () => z.string().nullish();
const optIntPos = () => z.number().int().positive().nullish();
const optIntNonNeg = () => z.number().int().nonnegative().nullish();
const optBool = () => z.boolean().nullish();
const optStrArr = () => z.array(z.string()).nullish();

async function resolveSupplier(storeId, { supplierId, supplierName }) {
  const rows = await db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.storeId, storeId), eq(suppliers.isActive, true)));
  const active = rows.filter(isActiveRealSupplier);

  if (supplierId && isValidUuid(supplierId)) {
    const found = active.find((s) => s.id === supplierId.trim());
    if (found) return { supplier: found };
  }

  const query = String(supplierName || '').trim().toLowerCase();
  if (query) {
    const exact = active.find((s) => s.name.trim().toLowerCase() === query);
    if (exact) return { supplier: exact };
    const partial = active.filter((s) => s.name.toLowerCase().includes(query));
    if (partial.length === 1) return { supplier: partial[0] };
    if (partial.length > 1) {
      return {
        error: `Nama supplier "${supplierName}" ambigu: ${partial.map((s) => s.name).join(', ')}.`,
      };
    }
  }

  return { supplier: null };
}

async function resolveActiveProduct(storeId, { productId, productName }) {
  if (productId && isValidUuid(productId)) {
    const [found] = await db
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, productId.trim()),
          eq(products.storeId, storeId),
          eq(products.isActive, true),
        ),
      )
      .limit(1);
    if (found) return { product: found };
  }

  const query = String(productName || productId || '').trim();
  if (query.length >= 2) {
    // 1. Prioritaskan kecocokan persis (case-insensitive) pada produk aktif termasuk stok === 0
    const lowerQ = query.toLowerCase();
    const activeRows = await db
      .select()
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.isActive, true)));
    const exactMatch = activeRows.find(
      (p) =>
        p.name.trim().toLowerCase() === lowerQ ||
        String(p.sku || '').trim().toLowerCase() === lowerQ,
    );
    if (exactMatch) return { product: exactMatch };

    // 2. Fallback pencarian fuzzy pg_trgm (nama & alias, termasuk stok === 0)
    const matches = await findSimilarProducts(storeId, query, { limit: 3 });
    if (matches.length === 1 || (matches.length > 1 && matches[0].similarity >= 0.7)) {
      const [found] = await db
        .select()
        .from(products)
        .where(
          and(
            eq(products.id, matches[0].id),
            eq(products.storeId, storeId),
            eq(products.isActive, true),
          ),
        )
        .limit(1);
      if (found) return { product: found };
    }
    if (matches.length > 1) {
      return {
        error: `Nama produk "${query}" cocok dengan beberapa barang: ${matches
          .map((m) => m.name)
          .join(', ')}. Mohon sebutkan lebih spesifik.`,
      };
    }
  }

  return {
    error: `Produk "${productName || productId || ''}" tidak ditemukan di daftar produk aktif warung.`,
  };
}

async function resolveCustomer(storeId, { customerId, customerName }) {
  if (customerId && isValidUuid(customerId)) {
    const [found] = await db
      .select()
      .from(customers)
      .where(
        and(eq(customers.id, customerId.trim()), eq(customers.storeId, storeId)),
      )
      .limit(1);
    if (found) return { customer: found };
  }

  const nameQuery = String(customerName || '').trim().toLowerCase();
  if (nameQuery) {
    const allCustomers = await db
      .select()
      .from(customers)
      .where(eq(customers.storeId, storeId));

    const exact = allCustomers.find(
      (c) => c.name.trim().toLowerCase() === nameQuery,
    );
    if (exact) return { customer: exact };

    const partialMatches = allCustomers.filter((c) =>
      c.name.toLowerCase().includes(nameQuery),
    );
    if (partialMatches.length === 1) return { customer: partialMatches[0] };
    if (partialMatches.length > 1) {
      return {
        error: `Nama pelanggan "${customerName}" ambigu: ${partialMatches
          .map((c) => c.name)
          .join(', ')}. Mohon sebutkan nama lengkapnya.`,
      };
    }
  }

  return { customer: null };
}

async function resolveTransaction(storeId, { transactionId, transactionCode }) {
  if (transactionId && isValidUuid(transactionId)) {
    const [trx] = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.id, transactionId.trim()),
          eq(transactions.storeId, storeId),
        ),
      )
      .limit(1);
    if (trx) return trx;
  }

  const code = String(transactionCode || transactionId || '').trim().toLowerCase();
  if (code) {
    const rows = await db
      .select()
      .from(transactions)
      .where(eq(transactions.storeId, storeId))
      .orderBy(desc(transactions.createdAt))
      .limit(100);
    const matched = rows.find(
      (r) => String(r.transactionCode || '').toLowerCase() === code,
    );
    if (matched) return matched;
  }

  return null;
}

async function resolvePurchaseOrder(storeId, { purchaseOrderId, poCode }) {
  if (purchaseOrderId && isValidUuid(purchaseOrderId)) {
    const [po] = await db
      .select()
      .from(purchaseOrders)
      .where(
        and(
          eq(purchaseOrders.id, purchaseOrderId.trim()),
          eq(purchaseOrders.storeId, storeId),
        ),
      )
      .limit(1);
    if (po) return po;
  }

  const code = String(poCode || purchaseOrderId || '').trim().toLowerCase();
  if (code) {
    const rows = await db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.storeId, storeId))
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(100);
    const matched = rows.find(
      (r) => String(r.poCode || '').toLowerCase() === code,
    );
    if (matched) return matched;
  }

  return null;
}

function computeRefPackPrice(historyEntry, product) {
  if (!historyEntry) return null;
  const price = Number(historyEntry.unitPrice || 0);
  const packConversion = Math.max(1, Number(product.packConversion || 1));
  const entryLabel = String(historyEntry.unitLabel || '').toLowerCase();
  const packLabel = String(product.packUnit || product.unit || '').toLowerCase();
  const baseLabel = String(product.unit || '').toLowerCase();

  if (!packLabel || entryLabel === packLabel) return price;
  if (entryLabel === baseLabel && packConversion > 1) return price * packConversion;
  return price;
}

function buildWaPoDraft(storeName, supplierName, items, estimatedTotal) {
  const hasMissingPrice = items.some(
    (it) => it.unitPriceEstimate === null || it.unitPriceEstimate === undefined,
  );
  const lines = items.map(
    (it) =>
      `- ${it.productName}: ${it.qtyPacks} ${it.purchaseUnit} (${it.qtyPacks * it.unitsPerPurchase} ${it.sellUnit})`,
  );
  const closing = hasMissingPrice
    ? 'Mohon info total harga terbaru dan jadwal kirim ya. Terima kasih.'
    : `Estimasi total sekitar ${formatRupiahPlain(estimatedTotal)}. Mohon konfirmasi ketersediaan dan jadwal kirim ya. Terima kasih.`;

  return `Halo ${supplierName}, saya dari ${storeName} mau pesan:\n${lines.join('\n')}\n${closing}`;
}

export function createWriteTools({
  store,
  inputSource,
  rawPrompt,
  executedTools,
  collectedPendingCards,
}) {
  const storeId = store.id;

  const registerPending = async (config) => {
    const { card, deduplicated } = await createPendingAction({
      storeId,
      inputSource,
      rawPrompt,
      ...config,
    });
    if (!collectedPendingCards.some((c) => c.toolCallId === card.toolCallId)) {
      collectedPendingCards.push(card);
    }
    return {
      status: 'pending_hitl',
      deduplicated: Boolean(deduplicated),
      risk: card.riskLevel,
      title: card.title,
      note: deduplicated
        ? 'Kartu pending yang sama SUDAH ada di layar. JANGAN buat duplikat; minta user mengonfirmasi kartu tersebut.'
        : card.riskLevel === 'high'
          ? 'BELUM dijalankan. Wajib PIN 6 digit di layar.'
          : 'BELUM disimpan. Minta konfirmasi atau ucapkan OK.',
    };
  };

  return {
    // ── RISIKO RENDAH ──────────────────────────────────────────────────
    recordSale: tool({
      description: 'HITL low: catat penjualan (tunai/kasbon).',
      inputSchema: z.object({
        paymentMethod: z.enum(['tunai', 'kasbon']),
        items: z
          .array(
            z.object({
              productName: z.string(),
              qty: z.number().int().positive(),
            }),
          )
          .min(1),
        customerName: optStr(),
        notes: optStr(),
      }),
      execute: async ({ paymentMethod, items, customerId, customerName, notes }) => {
        executedTools.push('recordSale');

        const mergedById = new Map();
        for (const reqItem of items) {
          const resolved = await resolveActiveProduct(storeId, reqItem);
          if (resolved.error) {
            return { status: 'validation_error', message: resolved.error };
          }
          const prod = resolved.product;
          const prev = mergedById.get(prod.id);
          mergedById.set(prod.id, {
            product: prod,
            qty: (prev?.qty || 0) + Number(reqItem.qty),
          });
        }

        const preparedItems = [];
        let totalAmount = 0;
        let totalCost = 0;

        for (const { product, qty } of mergedById.values()) {
          if (product.stock < qty) {
            return {
              status: 'validation_error',
              message: `Stok ${product.name} tidak cukup. Tersedia ${product.stock} ${product.unit}, diminta ${qty} ${product.unit}.`,
            };
          }
          const sellPrice = Number(product.sellPrice);
          const costPrice = Number(product.costPrice);
          const subtotal = sellPrice * qty;
          totalAmount += subtotal;
          totalCost += costPrice * qty;
          preparedItems.push({
            productId: product.id,
            productName: product.name,
            sellUnit: product.unit,
            qty,
            sellPrice,
            costPrice,
            subtotal,
            stockBefore: Number(product.stock),
            stockAfter: Number(product.stock) - qty,
          });
        }

        let resolvedCustomer = null;
        if (paymentMethod === 'kasbon') {
          if (!customerId && !customerName?.trim()) {
            return {
              status: 'validation_error',
              message: 'Untuk transaksi kasbon, nama pelanggan wajib disebutkan.',
            };
          }
          const custResult = await resolveCustomer(storeId, {
            customerId,
            customerName,
          });
          if (custResult.error) {
            return { status: 'validation_error', message: custResult.error };
          }
          resolvedCustomer = custResult.customer;
        }

        const isKasbon = paymentMethod === 'kasbon';
        const effectiveCustName = isKasbon
          ? resolvedCustomer?.name || String(customerName).trim()
          : '';
        const itemSummaryText = preparedItems
          .map((i) => `${i.productName} ${i.qty} ${i.sellUnit}`)
          .join(', ');
        const actionSummary = isKasbon
          ? `Catat kasbon ${effectiveCustName}: ${itemSummaryText} (${formatRupiahPlain(totalAmount)})`
          : `Catat penjualan tunai: ${itemSummaryText} (${formatRupiahPlain(totalAmount)})`;

        return registerPending({
          toolName: 'recordSale',
          riskLevel: 'low',
          actionSummary,
          reasoning: `Validasi stok lolos. ${isKasbon ? `Akan menambah saldo kasbon ${effectiveCustName}.` : 'Akan masuk ke kas tunai hari ini.'}`,
          actionPayload: {
            toolName: 'recordSale',
            paymentMethod,
            items: preparedItems.map((i) => ({
              productId: i.productId,
              qty: i.qty,
            })),
            customerId: resolvedCustomer?.id || null,
            customerName: isKasbon ? effectiveCustName : '',
            totalAmount,
            totalCost,
            notes: notes ? String(notes).trim() : '',
            cardTitle: isKasbon
              ? `Catat Kasbon · ${effectiveCustName}`
              : 'Catat Penjualan Tunai',
            cardDescription: `${itemSummaryText} · Total ${formatRupiahPlain(totalAmount)}`,
            primaryLabel: 'OK / Simpan',
            cardArgs: {
              paymentMethod,
              customerId: resolvedCustomer?.id || null,
              customerName: effectiveCustName || undefined,
              items: preparedItems,
              totalAmount,
              notes: notes ? String(notes).trim() : '',
            },
          },
          payloadBefore: {
            products: preparedItems.map((i) => ({
              productId: i.productId,
              productName: i.productName,
              stock: i.stockBefore,
            })),
          },
        });
      },
    }),

    recordKasbonPayment: tool({
      description: 'HITL low: bayar/cicilan kasbon.',
      inputSchema: z.object({
        customerName: z.string(),
        amount: z.number().int().positive(),
        notes: optStr(),
      }),
      execute: async ({ customerId, customerName, amount, notes }) => {
        executedTools.push('recordKasbonPayment');

        const custRes = await resolveCustomer(storeId, { customerId, customerName });
        if (custRes.error) {
          return { status: 'validation_error', message: custRes.error };
        }
        if (!custRes.customer) {
          return {
            status: 'validation_error',
            message: `Pelanggan "${customerName || customerId || ''}" tidak ditemukan.`,
          };
        }

        const kasbonSummary = await getKasbonSummary(storeId, { filter: 'all' });
        const custSummary = kasbonSummary.customers.find(
          (c) => c.id === custRes.customer.id,
        );
        const beforeBalance = Number(custSummary?.remainingBalance || 0);

        if (beforeBalance <= 0) {
          return {
            status: 'validation_error',
            message: `${custRes.customer.name} tidak memiliki kasbon aktif saat ini.`,
          };
        }

        const payAmount = Math.floor(Number(amount));
        if (payAmount > beforeBalance) {
          return {
            status: 'validation_error',
            message: `Nominal ${formatRupiahPlain(payAmount)} melebihi sisa kasbon ${custRes.customer.name} yaitu ${formatRupiahPlain(beforeBalance)}.`,
          };
        }

        const afterBalance = beforeBalance - payAmount;
        const actionSummary = `Catat bayar kasbon ${custRes.customer.name} sebesar ${formatRupiahPlain(payAmount)}`;

        return registerPending({
          toolName: 'recordKasbonPayment',
          riskLevel: 'low',
          actionSummary,
          reasoning: `Pembayaran FIFO terhadap nota kasbon aktif ${custRes.customer.name}. Sisa menjadi ${formatRupiahPlain(afterBalance)}.`,
          actionPayload: {
            toolName: 'recordKasbonPayment',
            customerId: custRes.customer.id,
            customerName: custRes.customer.name,
            amount: payAmount,
            beforeBalance,
            afterBalance,
            notes: notes ? String(notes).trim() : 'Pembayaran kasbon via Jarvis',
            cardTitle: `Bayar Kasbon · ${custRes.customer.name}`,
            cardDescription:
              afterBalance === 0
                ? `Pelunasan penuh sebesar ${formatRupiahPlain(payAmount)}`
                : `Cicilan ${formatRupiahPlain(payAmount)}, sisa ${formatRupiahPlain(afterBalance)}`,
            primaryLabel: 'OK / Simpan',
            cardArgs: {
              customerId: custRes.customer.id,
              customerName: custRes.customer.name,
              amount: payAmount,
              beforeBalance,
              afterBalance,
            },
          },
          payloadBefore: {
            customerId: custRes.customer.id,
            customerName: custRes.customer.name,
            remainingBalance: beforeBalance,
          },
        });
      },
    }),

    // ── RISIKO SEDANG ──────────────────────────────────────────────────
    prepareStockOpname: tool({
      description:
        'HITL medium: WAJIB untuk semua revisi/koreksi/ubah jumlah stok fisik di rak (termasuk stok 0, mis. "revisi stok jadi 3", "ubah stok jadi 10", "masih ada 3 di rak", "stok opname"). BUKAN manageProduct.',
      inputSchema: z.object({
        items: z
          .array(
            z.object({
              productId: optStr(),
              productName: optStr(),
              physicalStock: z.number().int().min(0),
              reason: optStr(),
            }),
          )
          .min(1)
          .nullish(),
        productId: optStr(),
        productName: optStr(),
        physicalStock: optIntNonNeg(),
        reason: optStr(),
      }),
      execute: async ({ items, productId, productName, physicalStock, reason }) => {
        executedTools.push('prepareStockOpname');

        const rawItems =
          Array.isArray(items) && items.length > 0
            ? items
            : (productName || productId) && physicalStock != null
              ? [{ productId, productName, physicalStock, reason }]
              : [];

        if (rawItems.length === 0) {
          return {
            status: 'validation_error',
            message:
              'Sebutkan produk dan jumlah stok fisik baru (bilangan bulat minimal 0) untuk revisi stok opname.',
          };
        }

        const seen = new Set();
        const opnameItems = [];
        const changes = [];
        const impacts = [];

        for (const reqItem of rawItems) {
          if (!reqItem?.productName && !reqItem?.productId) {
            return {
              status: 'validation_error',
              message: 'Nama atau ID produk wajib diisi untuk revisi stok opname.',
            };
          }
          const parsedStock = Number(reqItem.physicalStock);
          if (!Number.isInteger(parsedStock) || parsedStock < 0) {
            return {
              status: 'validation_error',
              message: 'Jumlah stok fisik (physicalStock) harus berupa bilangan bulat minimal 0.',
            };
          }

          const resolved = await resolveActiveProduct(storeId, {
            productId: reqItem.productId,
            productName: reqItem.productName,
          });
          if (resolved.error) {
            return { status: 'validation_error', message: resolved.error };
          }
          const prod = resolved.product;
          if (seen.has(prod.id)) continue;
          seen.add(prod.id);

          const beforeQty = Number(prod.stock ?? 0);
          const afterQty = Math.max(0, Math.floor(parsedStock));
          const diff = afterQty - beforeQty;
          const diffText = diff >= 0 ? `+${diff}` : `${diff}`;
          const cleanReason =
            (reqItem.reason && String(reqItem.reason).trim()) ||
            (reason && String(reason).trim()) ||
            'penyesuaian_fisik';

          opnameItems.push({
            productId: prod.id,
            physicalStock: afterQty,
            reason: cleanReason,
          });
          changes.push({
            productId: prod.id,
            productName: prod.name,
            sellUnit: prod.unit,
            beforeQty,
            afterQty,
            diff,
          });
          impacts.push(
            `${prod.name}: ${beforeQty} -> ${afterQty} ${prod.unit} (selisih ${diffText})`,
          );
        }

        const actionSummary = `Stok opname ${changes.length} produk (${changes
          .map((c) => c.productName)
          .join(', ')})`;

        return registerPending({
          toolName: 'prepareStockOpname',
          riskLevel: 'medium',
          actionSummary,
          reasoning:
            'Penyesuaian stok fisik akan menimpa stok sistem dan dicatat ke riwayat stok opname.',
          actionPayload: {
            toolName: 'prepareStockOpname',
            items: opnameItems,
            cardTitle: 'Konfirmasi Stok Opname',
            cardDescription: `Menyesuaikan stok fisik ${changes.length} barang di sistem.`,
            primaryLabel: 'Konfirmasi Opname',
            cardArgs: {
              changes,
              impacts,
            },
          },
          payloadBefore: {
            stocks: changes.map((c) => ({
              productId: c.productId,
              productName: c.productName,
              systemStock: c.beforeQty,
            })),
          },
        });
      },
    }),

    prepareTransactionCorrection: tool({
      description: 'HITL medium: koreksi nota transaksi.',
      inputSchema: z.object({
        transactionCode: z.string(),
        items: z
          .array(
            z.object({
              productName: z.string(),
              qty: z.number().int().min(0),
            }),
          )
          .nullish(),
        paymentMethod: z.enum(['tunai', 'kasbon']).nullish(),
        customerName: optStr(),
        notes: optStr(),
        reason: optStr(),
      }),
      execute: async ({
        transactionId,
        transactionCode,
        items,
        paymentMethod,
        customerId,
        customerName,
        notes,
        reason,
      }) => {
        executedTools.push('prepareTransactionCorrection');

        const existingTrx = await resolveTransaction(storeId, {
          transactionId,
          transactionCode,
        });
        if (!existingTrx) {
          return {
            status: 'validation_error',
            message: 'Transaksi yang dimaksud tidak ditemukan. Sebutkan kode nota yang benar.',
          };
        }
        if (existingTrx.status === 'dibatalkan') {
          return {
            status: 'validation_error',
            message: `Transaksi ${existingTrx.transactionCode} sudah dibatalkan sehingga tidak bisa dikoreksi.`,
          };
        }
        if (
          existingTrx.type === 'kasbon_payment' &&
          (items != null || paymentMethod != null)
        ) {
          return {
            status: 'validation_error',
            message: 'Koreksi item/metode bayar tidak berlaku untuk catatan pembayaran kasbon.',
          };
        }

        const existingItems = await db
          .select()
          .from(transactionItems)
          .where(eq(transactionItems.transactionId, existingTrx.id));

        const existingByProd = new Map(existingItems.map((i) => [i.productId, i]));
        const changes = [];
        const impacts = [];
        let nextTotalAmount = Number(existingTrx.totalAmount);
        let correctedItemsPayload = undefined;

        if (Array.isArray(items)) {
          const newQtyByProd = new Map();
          for (const reqItem of items) {
            const resolved = await resolveActiveProduct(storeId, reqItem);
            if (resolved.error) {
              return { status: 'validation_error', message: resolved.error };
            }
            newQtyByProd.set(resolved.product.id, Number(reqItem.qty));
          }

          // Jika user hanya menyebutkan 1 barang yang diubah pada nota multi-item,
          // pertahankan item lain yang tidak disebutkan agar koreksi tidak menghapusnya.
          for (const oldItem of existingItems) {
            if (!newQtyByProd.has(oldItem.productId)) {
              newQtyByProd.set(oldItem.productId, Number(oldItem.qty));
            }
          }

          const finalItems = [...newQtyByProd.entries()]
            .filter(([, q]) => q > 0)
            .map(([pid, qty]) => ({ productId: pid, qty }));

          if (existingItems.length > 0 && finalItems.length === 0) {
            return {
              status: 'validation_error',
              message:
                'Koreksi menyisakan 0 item. Jika ingin membatalkan seluruh nota, gunakan cancelTransaction.',
            };
          }

          const allIds = [
            ...new Set([...existingByProd.keys(), ...newQtyByProd.keys()]),
          ];
          const prodRows = allIds.length
            ? await db
                .select()
                .from(products)
                .where(and(eq(products.storeId, storeId), inArray(products.id, allIds)))
            : [];
          const prodMap = new Map(prodRows.map((p) => [p.id, p]));

          nextTotalAmount = 0;
          for (const [pid, newQty] of newQtyByProd.entries()) {
            const oldItem = existingByProd.get(pid);
            const oldQty = oldItem ? Number(oldItem.qty) : 0;
            const prod = prodMap.get(pid);
            const stockDelta = oldQty - newQty;
            if (stockDelta < 0 && prod && Number(prod.stock) + stockDelta < 0) {
              return {
                status: 'validation_error',
                message: `Stok ${prod.name} tidak cukup untuk tambahan ${Math.abs(stockDelta)} ${prod.unit} (tersedia ${prod.stock}).`,
              };
            }
            const sellPrice = oldItem
              ? Number(oldItem.sellPrice)
              : Number(prod?.sellPrice || 0);
            nextTotalAmount += newQty * sellPrice;

            if (oldQty !== newQty) {
              changes.push({
                productId: pid,
                productName: oldItem?.productNameSnapshot || prod?.name || 'Produk',
                sellUnit: oldItem?.unitSnapshot || prod?.unit || 'pcs',
                beforeQty: oldQty,
                afterQty: newQty,
              });
              impacts.push(
                `Stok ${oldItem?.productNameSnapshot || prod?.name}: ${stockDelta > 0 ? `+${stockDelta}` : stockDelta} ${oldItem?.unitSnapshot || prod?.unit || ''}`,
              );
            }
          }

          correctedItemsPayload = finalItems;
        }

        const nextPaymentMethod = paymentMethod || existingTrx.paymentMethod;
        if (nextPaymentMethod !== existingTrx.paymentMethod) {
          impacts.push(
            `Metode bayar: ${existingTrx.paymentMethod} -> ${nextPaymentMethod}`,
          );
        }

        let resolvedCustomer = null;
        if (nextPaymentMethod === 'kasbon' && (customerId || customerName)) {
          const cRes = await resolveCustomer(storeId, { customerId, customerName });
          if (cRes.error) return { status: 'validation_error', message: cRes.error };
          resolvedCustomer = cRes.customer;
        }

        if (nextPaymentMethod === 'kasbon' && !resolvedCustomer && !existingTrx.customerId && !customerName) {
          return {
            status: 'validation_error',
            message: 'Untuk mengubah metode bayar ke kasbon, sebutkan nama pelanggan.',
          };
        }

        impacts.push(
          `Total nota: ${formatRupiahPlain(existingTrx.totalAmount)} -> ${formatRupiahPlain(nextTotalAmount)}`,
        );

        const payload = {
          toolName: 'prepareTransactionCorrection',
          transactionId: existingTrx.id,
          transactionCode: existingTrx.transactionCode,
          items: correctedItemsPayload,
          paymentMethod: paymentMethod || undefined,
          customerId: resolvedCustomer?.id || undefined,
          customerName: !resolvedCustomer && customerName ? String(customerName).trim() : undefined,
          notes: notes != null ? String(notes).trim() : undefined,
          reason: reason ? String(reason).trim() : 'Koreksi via Jarvis',
        };

        return registerPending({
          toolName: 'prepareTransactionCorrection',
          riskLevel: 'medium',
          referenceCode: existingTrx.transactionCode,
          actionSummary: `Koreksi transaksi ${existingTrx.transactionCode}`,
          reasoning: payload.reason,
          actionPayload: {
            ...payload,
            cardTitle: `Koreksi ${existingTrx.transactionCode}`,
            cardDescription: `Perubahan nota dari ${formatRupiahPlain(existingTrx.totalAmount)} menjadi ${formatRupiahPlain(nextTotalAmount)}.`,
            primaryLabel: 'Konfirmasi Koreksi',
            cardArgs: {
              transactionId: existingTrx.id,
              transactionCode: existingTrx.transactionCode,
              changes,
              impacts,
              totalAmount: nextTotalAmount,
            },
          },
          payloadBefore: {
            transactionCode: existingTrx.transactionCode,
            totalAmount: Number(existingTrx.totalAmount),
            paymentMethod: existingTrx.paymentMethod,
            items: existingItems.map((i) => ({
              productId: i.productId,
              productName: i.productNameSnapshot,
              qty: Number(i.qty),
            })),
          },
        });
      },
    }),

    draftPurchaseOrder: tool({
      description: 'HITL medium: draf PO restock & teks WA (3-Tier supplier).',
      inputSchema: z.object({
        items: z
          .array(
            z.object({
              productName: z.string(),
              qtyPacks: optIntPos(),
            }),
          )
          .min(1),
        supplierName: optStr(),
        waMessageDraft: optStr(),
      }),
      execute: async ({ items, supplierId, supplierName, waMessageDraft }) => {
        executedTools.push('draftPurchaseOrder');

        const restockData = await getRestockRecommendations(storeId);
        const recByProductId = new Map(
          (restockData.recommendations || []).map((r) => [r.productId, r]),
        );

        const resolvedProducts = [];
        for (const reqItem of items) {
          const resolved = await resolveActiveProduct(storeId, reqItem);
          if (resolved.error) {
            return { status: 'validation_error', message: resolved.error };
          }
          const rec = recByProductId.get(resolved.product.id);
          const qtyPacks = reqItem.qtyPacks
            ? Math.max(1, Math.floor(reqItem.qtyPacks))
            : rec?.suggestedPackQty || 1;
          resolvedProducts.push({
            product: resolved.product,
            qtyPacks,
            rec,
          });
        }

        // Tentukan supplier memakai argumen eksplisit atau 3-Tier matching dari produk pertama
        let targetSupplier = null;
        let matchNote = '';
        if ((supplierId && isValidUuid(supplierId)) || (supplierName && supplierName.trim())) {
          const supRes = await resolveSupplier(storeId, { supplierId, supplierName });
          if (supRes.error) return { status: 'validation_error', message: supRes.error };
          if (!supRes.supplier) {
            return {
              status: 'validation_error',
              message: `Supplier "${supplierName || supplierId}" tidak ditemukan atau tidak aktif.`,
            };
          }
          targetSupplier = supRes.supplier;
          matchNote = 'Supplier dipilih sesuai permintaan.';
        } else {
          const matchedRec = resolvedProducts.find((rp) => rp.rec?.supplier?.id)?.rec;
          if (matchedRec?.supplier?.id) {
            const [sup] = await db
              .select()
              .from(suppliers)
              .where(
                and(eq(suppliers.id, matchedRec.supplier.id), eq(suppliers.storeId, storeId)),
              )
              .limit(1);
            if (sup && isActiveRealSupplier(sup)) {
              targetSupplier = sup;
              matchNote = matchedRec.matchNote || `3-Tier matching (Tier ${matchedRec.matchedTier}).`;
            }
          }
          if (!targetSupplier) {
            const prodWithDefault = resolvedProducts.find(
              (rp) => rp.product.defaultSupplierId,
            );
            if (prodWithDefault?.product.defaultSupplierId) {
              const [sup] = await db
                .select()
                .from(suppliers)
                .where(
                  and(
                    eq(suppliers.id, prodWithDefault.product.defaultSupplierId),
                    eq(suppliers.storeId, storeId),
                    eq(suppliers.isActive, true),
                  ),
                )
                .limit(1);
              if (sup && isActiveRealSupplier(sup)) {
                targetSupplier = sup;
                matchNote = 'Tier 2: Supplier default produk.';
              }
            }
          }
        }

        if (!targetSupplier) {
          return {
            status: 'validation_error',
            message:
              'Belum ada supplier aktif yang cocok (Tier 3) untuk produk ini. Mohon tambahkan atau pilih supplier terlebih dahulu.',
          };
        }

        const productIds = resolvedProducts.map((rp) => rp.product.id);
        const priceRows = await db
          .select()
          .from(supplierPriceHistory)
          .where(
            and(
              eq(supplierPriceHistory.storeId, storeId),
              eq(supplierPriceHistory.supplierId, targetSupplier.id),
              inArray(supplierPriceHistory.productId, productIds),
            ),
          )
          .orderBy(desc(supplierPriceHistory.recordedAt));

        const latestPriceByProd = new Map();
        for (const row of priceRows) {
          if (!latestPriceByProd.has(row.productId)) {
            latestPriceByProd.set(row.productId, row);
          }
        }

        let estimatedTotal = 0;
        let hasPrice = false;
        const cardItems = [];
        for (const { product, qtyPacks } of resolvedProducts) {
          const refUnitPrice = computeRefPackPrice(
            latestPriceByProd.get(product.id),
            product,
          );
          if (refUnitPrice !== null) {
            estimatedTotal += refUnitPrice * qtyPacks;
            hasPrice = true;
          }
          cardItems.push({
            productId: product.id,
            productName: product.name,
            qtyPacks,
            qtyOrdered: qtyPacks,
            purchaseUnit: product.packUnit || product.unit,
            unitsPerPurchase: Math.max(1, Number(product.packConversion || 1)),
            sellUnit: product.unit,
            unitPriceEstimate: refUnitPrice ?? 0,
          });
        }

        const finalDraftMsg =
          waMessageDraft && waMessageDraft.trim()
            ? waMessageDraft.trim()
            : buildWaPoDraft(
                store.name,
                targetSupplier.name,
                cardItems.map((c) => ({
                  ...c,
                  unitPriceEstimate: latestPriceByProd.has(c.productId)
                    ? c.unitPriceEstimate
                    : null,
                })),
                estimatedTotal,
              );

        return registerPending({
          toolName: 'draftPurchaseOrder',
          riskLevel: 'medium',
          actionSummary: `Draf PO restock ke ${targetSupplier.name} (${cardItems.length} item)`,
          reasoning: `${matchNote} Pesanan akan disimpan sebagai Draf PO dan belum dikirim ke WhatsApp.`,
          actionPayload: {
            toolName: 'draftPurchaseOrder',
            supplierId: targetSupplier.id,
            supplierName: targetSupplier.name,
            items: cardItems.map((c) => ({
              productId: c.productId,
              qtyPacks: c.qtyPacks,
            })),
            waMessageDraft: finalDraftMsg,
            estimatedTotal: hasPrice ? estimatedTotal : null,
            cardTitle: `Draf PO · ${targetSupplier.name}`,
            cardDescription: `Menyimpan draf pesanan ${cardItems.length} produk (belum dikirim WA).`,
            primaryLabel: 'Simpan Draf PO',
            cardArgs: {
              supplierId: targetSupplier.id,
              supplierName: targetSupplier.name,
              supplierPhone: targetSupplier.whatsappNumber,
              items: cardItems,
              estimatedTotal: hasPrice ? estimatedTotal : 0,
              waMessage: finalDraftMsg,
            },
          },
        });
      },
    }),

    // ── RISIKO TINGGI (WAJIB PIN 6 DIGIT) ──────────────────────────────
    sendPurchaseOrderWA: tool({
      description: 'HITL high (PIN): kirim WA draf PO ke supplier.',
      inputSchema: z.object({
        poCode: z.string(),
        waMessage: optStr(),
      }),
      execute: async ({ purchaseOrderId, poCode, waMessage }) => {
        executedTools.push('sendPurchaseOrderWA');

        const po = await resolvePurchaseOrder(storeId, { purchaseOrderId, poCode });
        if (!po) {
          return {
            status: 'validation_error',
            message: 'Purchase Order tidak ditemukan. Buat draf PO terlebih dahulu.',
          };
        }
        if (po.status !== 'draft') {
          return {
            status: 'validation_error',
            message: `PO ${po.poCode} tidak berstatus draft (status saat ini: ${po.status}).`,
          };
        }

        const [supplier] = await db
          .select()
          .from(suppliers)
          .where(and(eq(suppliers.id, po.supplierId), eq(suppliers.storeId, storeId)))
          .limit(1);

        if (!supplier || !isActiveRealSupplier(supplier)) {
          return {
            status: 'validation_error',
            message: 'Supplier pada PO ini tidak aktif atau tidak memiliki nomor WhatsApp.',
          };
        }

        const finalWaMessage =
          waMessage && waMessage.trim() ? waMessage.trim() : po.waMessageDraft;

        return registerPending({
          toolName: 'sendPurchaseOrderWA',
          riskLevel: 'high',
          referenceCode: po.poCode,
          actionSummary: `Kirim WA PO ${po.poCode} ke ${supplier.name}`,
          reasoning:
            'Mengirim pesan WhatsApp ke supplier adalah aksi eksternal berisiko tinggi sehingga wajib verifikasi PIN 6 digit.',
          actionPayload: {
            toolName: 'sendPurchaseOrderWA',
            purchaseOrderId: po.id,
            poCode: po.poCode,
            supplierId: supplier.id,
            supplierName: supplier.name,
            supplierPhone: supplier.whatsappNumber,
            waMessageOverride:
              waMessage && waMessage.trim() ? waMessage.trim() : null,
            waMessage: finalWaMessage,
            cardTitle: `Kirim WA PO ${po.poCode}`,
            cardDescription: `Mengirim pesanan ke WhatsApp ${supplier.name} (mode ${store.waMode}).`,
            primaryLabel: 'Kirim WA & Verifikasi PIN',
            cardArgs: {
              purchaseOrderId: po.id,
              poCode: po.poCode,
              supplierName: supplier.name,
              supplierPhone: supplier.whatsappNumber,
              waMessage: finalWaMessage,
              estimatedTotal: Number(po.estimatedTotal || 0),
            },
          },
          payloadBefore: {
            poCode: po.poCode,
            status: po.status,
          },
        });
      },
    }),

    sendKasbonReminderWA: tool({
      description: 'HITL high (PIN): kirim WA pengingat kasbon.',
      inputSchema: z.object({
        customerName: z.string(),
        waMessage: optStr(),
      }),
      execute: async ({ customerId, customerName, waMessage }) => {
        executedTools.push('sendKasbonReminderWA');

        const custRes = await resolveCustomer(storeId, { customerId, customerName });
        if (custRes.error) return { status: 'validation_error', message: custRes.error };
        if (!custRes.customer) {
          return {
            status: 'validation_error',
            message: `Pelanggan "${customerName || customerId || ''}" tidak ditemukan.`,
          };
        }

        const kasbonSummary = await getKasbonSummary(storeId, { filter: 'all' });
        const detail = kasbonSummary.customers.find((c) => c.id === custRes.customer.id);
        const remainingBalance = Number(detail?.remainingBalance || 0);

        if (remainingBalance <= 0) {
          return {
            status: 'validation_error',
            message: `${custRes.customer.name} tidak memiliki sisa kasbon aktif.`,
          };
        }

        if (!custRes.customer.phone || custRes.customer.phone === '-') {
          return {
            status: 'validation_error',
            message: `Nomor WhatsApp ${custRes.customer.name} belum tercatat.`,
          };
        }

        const finalMsg =
          waMessage && waMessage.trim()
            ? waMessage.trim()
            : `Assalamualaikum ${custRes.customer.name}, izin mengingatkan catatan kasbon di ${store.name} sebesar ${formatRupiahPlain(remainingBalance)}. Jika sudah sempat bisa mampir ke warung ya. Terima kasih banyak.`;

        return registerPending({
          toolName: 'sendKasbonReminderWA',
          riskLevel: 'high',
          actionSummary: `Kirim pengingat kasbon WA ke ${custRes.customer.name} (${formatRupiahPlain(remainingBalance)})`,
          reasoning:
            'Mengirim pesan tagihan WhatsApp ke pelanggan menyangkut komunikasi eksternal sehingga wajib verifikasi PIN 6 digit.',
          actionPayload: {
            toolName: 'sendKasbonReminderWA',
            customerId: custRes.customer.id,
            customerName: custRes.customer.name,
            customerPhone: custRes.customer.phone,
            remainingBalance,
            customMessage: finalMsg,
            cardTitle: `Tagih Kasbon WA · ${custRes.customer.name}`,
            cardDescription: `Sisa kasbon ${formatRupiahPlain(remainingBalance)} (mode ${store.waMode}).`,
            primaryLabel: 'Kirim WA & Verifikasi PIN',
            cardArgs: {
              customerId: custRes.customer.id,
              customerName: custRes.customer.name,
              customerPhone: custRes.customer.phone,
              amount: remainingBalance,
              totalAmount: remainingBalance,
              waMessage: finalMsg,
            },
          },
        });
      },
    }),

    deleteProduct: tool({
      description: 'HITL high (PIN): hapus (nonaktifkan) produk.',
      inputSchema: z.object({
        productName: z.string(),
        reason: optStr(),
      }),
      execute: async ({ productId, productName, reason }) => {
        executedTools.push('deleteProduct');

        const resolved = await resolveActiveProduct(storeId, {
          productId,
          productName,
        });
        if (resolved.error) {
          return { status: 'validation_error', message: resolved.error };
        }
        const prod = resolved.product;

        const activePoItems = await db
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
              eq(purchaseOrderItems.productId, prod.id),
            ),
          )
          .limit(1);

        if (activePoItems.length > 0) {
          return {
            status: 'validation_error',
            message: `Produk ${prod.name} masih ada di pesanan aktif ${activePoItems[0].poCode}. Selesaikan atau batalkan PO terlebih dahulu.`,
          };
        }

        return registerPending({
          toolName: 'deleteProduct',
          riskLevel: 'high',
          referenceCode: prod.sku,
          actionSummary: `Hapus produk ${prod.name} (${prod.sku})`,
          reasoning:
            reason?.trim() ||
            'Menonaktifkan produk akan menyembunyikannya dari daftar kasir aktif (histori transaksi tetap aman). Wajib PIN 6 digit.',
          actionPayload: {
            toolName: 'deleteProduct',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            destructive: true,
            cardTitle: `Hapus Produk · ${prod.name}`,
            cardDescription: `SKU ${prod.sku} · Sisa stok saat ini ${prod.stock} ${prod.unit}.`,
            primaryLabel: 'Hapus Permanen',
            cardArgs: {
              productId: prod.id,
              productName: prod.name,
              sku: prod.sku,
              impacts: [
                `${prod.name} akan dinonaktifkan dari katalog aktif.`,
                'Riwayat transaksi lama tetap tersimpan.',
              ],
            },
          },
          payloadBefore: {
            productId: prod.id,
            name: prod.name,
            isActive: true,
            stock: Number(prod.stock),
          },
        });
      },
    }),

    cancelTransaction: tool({
      description: 'HITL high (PIN): batalkan nota & kembalikan stok.',
      inputSchema: z.object({
        transactionCode: z.string(),
        reason: optStr(),
      }),
      execute: async ({ transactionId, transactionCode, reason }) => {
        executedTools.push('cancelTransaction');

        const trx = await resolveTransaction(storeId, {
          transactionId,
          transactionCode,
        });
        if (!trx) {
          return {
            status: 'validation_error',
            message: 'Transaksi tidak ditemukan. Mohon sebutkan kode nota yang benar.',
          };
        }
        if (trx.status === 'dibatalkan') {
          return {
            status: 'validation_error',
            message: `Transaksi ${trx.transactionCode} sudah berstatus dibatalkan.`,
          };
        }
        if (
          trx.type === 'sale' &&
          trx.paymentMethod === 'kasbon' &&
          Number(trx.paidAmount) > 0
        ) {
          return {
            status: 'validation_error',
            message: `Kasbon ${trx.transactionCode} sudah dibayar sebagian sehingga tidak dapat langsung dibatalkan.`,
          };
        }

        const items = await db
          .select()
          .from(transactionItems)
          .where(eq(transactionItems.transactionId, trx.id));

        const cleanReason =
          reason && reason.trim() ? reason.trim() : 'Dibatalkan atas permintaan pemilik via Jarvis';

        const impacts = [
          `Nilai transaksi dibatalkan: ${formatRupiahPlain(trx.totalAmount)}.`,
          ...items.map(
            (i) =>
              `Stok ${i.productNameSnapshot} kembali +${i.qty} ${i.unitSnapshot}.`,
          ),
        ];

        return registerPending({
          toolName: 'cancelTransaction',
          riskLevel: 'high',
          referenceCode: trx.transactionCode,
          actionSummary: `Batalkan transaksi ${trx.transactionCode} (${formatRupiahPlain(trx.totalAmount)})`,
          reasoning: cleanReason,
          actionPayload: {
            toolName: 'cancelTransaction',
            transactionId: trx.id,
            transactionCode: trx.transactionCode,
            reason: cleanReason,
            destructive: true,
            cardTitle: `Batalkan ${trx.transactionCode}`,
            cardDescription: `Membatalkan nota ${formatRupiahPlain(trx.totalAmount)} dan mengembalikan stok barang.`,
            primaryLabel: 'Batalkan Transaksi',
            cardArgs: {
              transactionId: trx.id,
              transactionCode: trx.transactionCode,
              totalAmount: Number(trx.totalAmount),
              impacts,
            },
          },
          payloadBefore: {
            transactionCode: trx.transactionCode,
            status: trx.status,
            totalAmount: Number(trx.totalAmount),
          },
        });
      },
    }),

    // ── GROUPED VOICE-TO-ACTION TOOLS ──────────────────────────────────
    manageSupplier: tool({
      description: 'HITL supplier: create/update (medium), delete (high PIN).',
      inputSchema: z.object({
        action: z.enum(['create', 'update', 'delete']),
        supplierName: optStr(),
        name: optStr(),
        whatsappNumber: optStr(),
        specialtyCategories: optStrArr(),
        notes: optStr(),
      }),
      execute: async ({
        action,
        supplierId,
        supplierName,
        name,
        whatsappNumber,
        specialtyCategories,
        notes,
      }) => {
        executedTools.push('manageSupplier');

        if (action === 'create') {
          const cleanName = String(name || supplierName || '').trim();
          const normalizedWa = normalizeWhatsAppNumber(whatsappNumber);
          if (!cleanName) {
            return { status: 'validation_error', message: 'Nama supplier wajib diisi.' };
          }
          if (!isValidWhatsAppNumber(normalizedWa)) {
            return {
              status: 'validation_error',
              message: 'Nomor WA/telepon supplier tidak valid (gunakan 08... atau 628...).',
            };
          }
          const categories = parseStringArray(specialtyCategories);
          const cleanNotes = notes ? String(notes).trim() : null;

          return registerPending({
            toolName: 'manageSupplier',
            riskLevel: 'medium',
            actionSummary: `Tambah supplier ${cleanName} (${normalizedWa})`,
            reasoning: 'Menambahkan supplier baru ke direktori warung.',
            actionPayload: {
              toolName: 'manageSupplier',
              action: 'create',
              name: cleanName,
              whatsappNumber: normalizedWa,
              specialtyCategories: categories,
              notes: cleanNotes,
              cardTitle: `Tambah Supplier · ${cleanName}`,
              cardDescription: 'Menyimpan kontak supplier baru.',
              primaryLabel: 'Simpan Supplier',
              cardArgs: {
                supplierName: cleanName,
                supplierPhone: normalizedWa,
                fieldChanges: [
                  { label: 'Nama Supplier', before: '-', after: cleanName },
                  { label: 'Nomor WhatsApp', before: '-', after: normalizedWa },
                  ...(categories.length > 0
                    ? [{ label: 'Kategori', before: '-', after: categories.join(', ') }]
                    : []),
                  ...(cleanNotes ? [{ label: 'Catatan', before: '-', after: cleanNotes }] : []),
                ],
              },
            },
          });
        }

        const resolved = await resolveSupplier(storeId, {
          supplierId,
          supplierName: supplierName || name,
        });
        if (resolved.error) return { status: 'validation_error', message: resolved.error };
        if (!resolved.supplier) {
          return {
            status: 'validation_error',
            message: `Supplier "${supplierName || supplierId || name || ''}" tidak ditemukan.`,
          };
        }
        const sup = resolved.supplier;

        if (action === 'delete') {
          return registerPending({
            toolName: 'manageSupplier',
            riskLevel: 'high',
            referenceCode: sup.whatsappNumber,
            actionSummary: `Hapus supplier ${sup.name}`,
            reasoning: 'Menonaktifkan supplier akan melepas relasi supplier default pada produk terkait. Wajib PIN 6 digit.',
            actionPayload: {
              toolName: 'manageSupplier',
              action: 'delete',
              supplierId: sup.id,
              supplierName: sup.name,
              whatsappNumber: sup.whatsappNumber,
              destructive: true,
              cardTitle: `Hapus Supplier · ${sup.name}`,
              cardDescription: `Menonaktifkan supplier ${sup.name} (${sup.whatsappNumber}).`,
              primaryLabel: 'Hapus Permanen',
              cardArgs: {
                supplierId: sup.id,
                supplierName: sup.name,
                supplierPhone: sup.whatsappNumber,
                impacts: [
                  `${sup.name} akan dinonaktifkan dari daftar supplier aktif.`,
                  'Produk yang menunjuk supplier ini akan dilepas relasi default-nya.',
                ],
              },
            },
            payloadBefore: {
              supplierId: sup.id,
              name: sup.name,
              isActive: true,
            },
          });
        }

        // action === 'update'
        const updates = {};
        const fieldChanges = [];
        const cleanNewName = name != null ? String(name).trim() : '';
        if (cleanNewName && cleanNewName !== sup.name) {
          updates.name = cleanNewName;
          fieldChanges.push({ label: 'Nama Supplier', before: sup.name, after: cleanNewName });
        }
        if (whatsappNumber != null && String(whatsappNumber).trim() !== '') {
          const normalizedWa = normalizeWhatsAppNumber(whatsappNumber);
          if (!isValidWhatsAppNumber(normalizedWa)) {
            return {
              status: 'validation_error',
              message: 'Format nomor WA/telepon baru tidak valid (gunakan 08... atau 628...).',
            };
          }
          updates.whatsappNumber = normalizedWa;
          fieldChanges.push({
            label: 'Nomor WhatsApp',
            before: sup.whatsappNumber || '-',
            after: normalizedWa,
          });
        }
        if (specialtyCategories != null) {
          const categories = parseStringArray(specialtyCategories);
          updates.specialtyCategories = categories;
          fieldChanges.push({
            label: 'Kategori',
            before: Array.isArray(sup.specialtyCategories) && sup.specialtyCategories.length > 0
              ? sup.specialtyCategories.join(', ')
              : '-',
            after: categories.join(', ') || '-',
          });
        }
        if (notes != null) {
          const cleanNotes = String(notes).trim();
          updates.notes = cleanNotes || null;
          fieldChanges.push({
            label: 'Catatan',
            before: sup.notes || '-',
            after: cleanNotes || '-',
          });
        }

        if (Object.keys(updates).length === 0) {
          return {
            status: 'validation_error',
            message: 'Tidak ada perubahan data supplier yang disebutkan.',
          };
        }

        return registerPending({
          toolName: 'manageSupplier',
          riskLevel: 'medium',
          referenceCode: updates.whatsappNumber || sup.whatsappNumber,
          actionSummary: `Ubah data supplier ${sup.name}`,
          reasoning: 'Perubahan data kontak atau kategori supplier menunggu konfirmasi pemilik.',
          actionPayload: {
            toolName: 'manageSupplier',
            action: 'update',
            supplierId: sup.id,
            supplierName: updates.name || sup.name,
            whatsappNumber: updates.whatsappNumber || sup.whatsappNumber,
            updates,
            cardTitle: `Ubah Supplier · ${sup.name}`,
            cardDescription: `Memperbarui ${fieldChanges.map((f) => f.label.toLowerCase()).join(', ')} supplier.`,
            primaryLabel: 'Simpan Perubahan',
            cardArgs: {
              supplierId: sup.id,
              supplierName: updates.name || sup.name,
              supplierPhone: updates.whatsappNumber || sup.whatsappNumber,
              fieldChanges,
            },
          },
          payloadBefore: {
            name: sup.name,
            whatsappNumber: sup.whatsappNumber,
            specialtyCategories: sup.specialtyCategories,
            notes: sup.notes,
          },
        });
      },
    }),

    manageProduct: tool({
      description:
        'HITL medium: create/update master produk (HANYA nama, varian, harga jual/modal, minStock, alias, supplier default). BUKAN ubah jumlah stok aktual (wajib prepareStockOpname).',
      inputSchema: z.object({
        action: z.enum(['create', 'update']),
        productName: optStr(),
        name: optStr(),
        variant: optStr(),
        category: optStr(),
        unit: optStr(),
        sellPrice: optIntPos(),
        costPrice: optIntNonNeg(),
        stock: optIntNonNeg().describe(
          'Hanya stok awal saat create; ubah stok aktual wajib pakai prepareStockOpname.',
        ),
        minStock: optIntNonNeg(),
        aliases: optStrArr(),
        supplierName: optStr(),
      }),
      execute: async (input) => {
        executedTools.push('manageProduct');

        let resolvedSupplier = null;
        if (input.defaultSupplierId || input.supplierName) {
          const supRes = await resolveSupplier(storeId, {
            supplierId: input.defaultSupplierId,
            supplierName: input.supplierName,
          });
          if (supRes.error) return { status: 'validation_error', message: supRes.error };
          if (!supRes.supplier) {
            return {
              status: 'validation_error',
              message: `Supplier "${input.supplierName || input.defaultSupplierId}" tidak ditemukan.`,
            };
          }
          resolvedSupplier = supRes.supplier;
        }

        if (input.action === 'create') {
          const cleanName = String(input.name || input.productName || '').trim();
          if (!cleanName) {
            return { status: 'validation_error', message: 'Nama produk baru wajib diisi.' };
          }
          if (!input.sellPrice || input.sellPrice <= 0) {
            return { status: 'validation_error', message: 'Harga jual produk baru wajib diisi.' };
          }
          const productData = {
            name: cleanName,
            variant: input.variant ? String(input.variant).trim() : null,
            category: input.category ? String(input.category).trim() : 'Lainnya',
            unit: input.unit ? String(input.unit).trim() : 'pcs',
            packUnit: input.packUnit ? String(input.packUnit).trim() : null,
            packConversion: input.packConversion || 1,
            sellPrice: input.sellPrice,
            costPrice: input.costPrice ?? 0,
            stock: input.stock ?? 0,
            minStock: input.minStock ?? 5,
            aliases: parseAliases(input.aliases),
            defaultSupplierId: resolvedSupplier ? resolvedSupplier.id : null,
          };

          const fieldChanges = [
            { label: 'Nama Produk', before: '-', after: productData.name },
            { label: 'Kategori', before: '-', after: productData.category },
            { label: 'Harga Jual', before: '-', after: formatRupiahPlain(productData.sellPrice) },
            { label: 'Harga Modal', before: '-', after: formatRupiahPlain(productData.costPrice) },
            { label: 'Stok Awal', before: '-', after: `${productData.stock} ${productData.unit}` },
            { label: 'Stok Minimum', before: '-', after: `${productData.minStock} ${productData.unit}` },
            ...(resolvedSupplier
              ? [{ label: 'Supplier Default', before: '-', after: resolvedSupplier.name }]
              : []),
          ];

          return registerPending({
            toolName: 'manageProduct',
            riskLevel: 'medium',
            actionSummary: `Tambah produk ${productData.name} (${formatRupiahPlain(productData.sellPrice)})`,
            reasoning: 'Menambahkan produk baru ke katalog aktif warung.',
            actionPayload: {
              toolName: 'manageProduct',
              action: 'create',
              name: productData.name,
              productData,
              cardTitle: `Tambah Produk · ${productData.name}`,
              cardDescription: `Harga jual ${formatRupiahPlain(productData.sellPrice)} per ${productData.unit}.`,
              primaryLabel: 'Simpan Produk',
              cardArgs: {
                productName: productData.name,
                fieldChanges,
              },
            },
          });
        }

        const resolved = await resolveActiveProduct(storeId, {
          productId: input.productId,
          productName: input.productName || input.name,
        });
        if (resolved.error) {
          return { status: 'validation_error', message: resolved.error };
        }
        const prod = resolved.product;
        const updates = {};
        const fieldChanges = [];

        if (input.name != null && input.productName && String(input.name).trim() && String(input.name).trim() !== prod.name) {
          updates.name = String(input.name).trim();
          fieldChanges.push({ label: 'Nama Produk', before: prod.name, after: updates.name });
        }
        if (input.variant != null) {
          updates.variant = String(input.variant).trim() || null;
          fieldChanges.push({ label: 'Varian', before: prod.variant || '-', after: updates.variant || '-' });
        }
        if (input.category != null && String(input.category).trim()) {
          updates.category = String(input.category).trim();
          fieldChanges.push({ label: 'Kategori', before: prod.category, after: updates.category });
        }
        if (input.unit != null && String(input.unit).trim()) {
          updates.unit = String(input.unit).trim();
          fieldChanges.push({ label: 'Satuan Jual', before: prod.unit, after: updates.unit });
        }
        if (input.sellPrice != null) {
          updates.sellPrice = input.sellPrice;
          fieldChanges.push({
            label: 'Harga Jual',
            before: formatRupiahPlain(prod.sellPrice),
            after: formatRupiahPlain(input.sellPrice),
          });
        }
        if (input.costPrice != null) {
          updates.costPrice = input.costPrice;
          fieldChanges.push({
            label: 'Harga Modal',
            before: formatRupiahPlain(prod.costPrice),
            after: formatRupiahPlain(input.costPrice),
          });
        }
        if (input.minStock != null) {
          updates.minStock = input.minStock;
          fieldChanges.push({
            label: 'Stok Minimum',
            before: `${prod.minStock} ${prod.unit}`,
            after: `${input.minStock} ${updates.unit || prod.unit}`,
          });
        }
        if (input.aliases != null) {
          const parsedAliases = parseAliases(input.aliases);
          updates.aliases = parsedAliases;
          fieldChanges.push({
            label: 'Alias Suara',
            before: Array.isArray(prod.aliases) && prod.aliases.length > 0 ? prod.aliases.join(', ') : '-',
            after: parsedAliases.join(', ') || '-',
          });
        }
        if (resolvedSupplier) {
          updates.defaultSupplierId = resolvedSupplier.id;
          fieldChanges.push({
            label: 'Supplier Default',
            before: prod.defaultSupplierId ? 'Supplier lama' : '-',
            after: resolvedSupplier.name,
          });
        }

        if (Object.keys(updates).length === 0) {
          if (input.stock != null) {
            return {
              status: 'validation_error',
              message:
                'manageProduct tidak mengubah jumlah stok aktual. Gunakan tool prepareStockOpname untuk revisi atau penyesuaian stok fisik.',
            };
          }
          return {
            status: 'validation_error',
            message: 'Tidak ada perubahan produk yang disebutkan.',
          };
        }

        return registerPending({
          toolName: 'manageProduct',
          riskLevel: 'medium',
          referenceCode: prod.sku,
          actionSummary: `Ubah produk ${prod.name}`,
          reasoning: 'Perubahan harga atau detail produk menunggu konfirmasi pemilik.',
          actionPayload: {
            toolName: 'manageProduct',
            action: 'update',
            productId: prod.id,
            productName: prod.name,
            updates,
            cardTitle: `Ubah Produk · ${prod.name}`,
            cardDescription: `SKU ${prod.sku} · ${fieldChanges.map((f) => f.label).join(', ')}.`,
            primaryLabel: 'Simpan Perubahan',
            cardArgs: {
              productId: prod.id,
              productName: prod.name,
              fieldChanges,
            },
          },
          payloadBefore: {
            name: prod.name,
            sellPrice: prod.sellPrice,
            costPrice: prod.costPrice,
            minStock: prod.minStock,
          },
        });
      },
    }),

    manageCustomer: tool({
      description: 'HITL medium: ubah nama/WA/catatan pelanggan kasbon.',
      inputSchema: z.object({
        action: z.enum(['update']),
        customerName: z.string(),
        name: optStr(),
        phone: optStr(),
        notes: optStr(),
      }),
      execute: async ({ action, customerId, customerName, name, phone, notes }) => {
        executedTools.push('manageCustomer');
        const custRes = await resolveCustomer(storeId, { customerId, customerName });
        if (custRes.error) return { status: 'validation_error', message: custRes.error };
        if (!custRes.customer) {
          return {
            status: 'validation_error',
            message: `Pelanggan "${customerName || customerId || ''}" tidak ditemukan.`,
          };
        }
        const cust = custRes.customer;
        const updates = {};
        const fieldChanges = [];

        if (name != null && String(name).trim() && String(name).trim() !== cust.name) {
          updates.name = String(name).trim();
          fieldChanges.push({ label: 'Nama Pelanggan', before: cust.name, after: updates.name });
        }
        if (phone != null && String(phone).trim() !== '') {
          const normalized = normalizeWhatsAppNumber(phone);
          if (!isValidWhatsAppNumber(normalized)) {
            return {
              status: 'validation_error',
              message: 'Format nomor WA pelanggan tidak valid (gunakan 08... atau 628...).',
            };
          }
          updates.phone = normalized;
          fieldChanges.push({
            label: 'Nomor WhatsApp',
            before: cust.phone || '-',
            after: normalized,
          });
        }
        if (notes != null) {
          const cleanNotes = String(notes).trim();
          updates.notes = cleanNotes || null;
          fieldChanges.push({
            label: 'Catatan',
            before: cust.notes || '-',
            after: cleanNotes || '-',
          });
        }

        if (Object.keys(updates).length === 0) {
          return {
            status: 'validation_error',
            message: 'Tidak ada perubahan data pelanggan yang disebutkan.',
          };
        }

        return registerPending({
          toolName: 'manageCustomer',
          riskLevel: 'medium',
          referenceCode: updates.phone || cust.phone || null,
          actionSummary: `Ubah kontak pelanggan ${cust.name}`,
          reasoning: 'Perubahan data kontak pelanggan kasbon menunggu konfirmasi pemilik.',
          actionPayload: {
            toolName: 'manageCustomer',
            action,
            customerId: cust.id,
            customerName: updates.name || cust.name,
            updates,
            cardTitle: `Ubah Pelanggan · ${cust.name}`,
            cardDescription: `Memperbarui ${fieldChanges.map((f) => f.label.toLowerCase()).join(', ')}.`,
            primaryLabel: 'Simpan Perubahan',
            cardArgs: {
              customerId: cust.id,
              customerName: updates.name || cust.name,
              customerPhone: updates.phone || cust.phone || '',
              fieldChanges,
            },
          },
          payloadBefore: {
            name: cust.name,
            phone: cust.phone,
            notes: cust.notes,
          },
        });
      },
    }),

    receivePurchaseOrder: tool({
      description: 'HITL medium: terima barang PO (po) atau langsung (direct).',
      inputSchema: z.object({
        mode: z.enum(['po', 'direct']),
        poCode: optStr(),
        supplierName: optStr(),
        items: z
          .array(
            z.object({
              productName: z.string(),
              qtyPacks: z.number().int().positive(),
              unitPrice: optIntPos(),
            }),
          )
          .nullish(),
        actualTotal: optIntPos(),
        notes: optStr(),
      }),
      execute: async ({
        mode,
        purchaseOrderId,
        poCode,
        supplierId,
        supplierName,
        items,
        actualTotal,
        notes,
      }) => {
        executedTools.push('receivePurchaseOrder');

        if (mode === 'po') {
          const po = await resolvePurchaseOrder(storeId, { purchaseOrderId, poCode });
          if (!po) {
            return {
              status: 'validation_error',
              message: 'PO tidak ditemukan. Sebutkan kode PO yang sudah dikirim.',
            };
          }
          if (po.status !== 'sent') {
            return {
              status: 'validation_error',
              message: `PO ${po.poCode} tidak bisa diterima karena berstatus ${po.status} (harus berstatus sent).`,
            };
          }

          const poItems = await db
            .select()
            .from(purchaseOrderItems)
            .where(eq(purchaseOrderItems.purchaseOrderId, po.id));
          const prodIds = poItems.map((it) => it.productId);
          const prodRows = prodIds.length > 0
            ? await db.select().from(products).where(inArray(products.id, prodIds))
            : [];
          const prodMap = new Map(prodRows.map((p) => [p.id, p]));

          const serviceItems = [];
          const changes = [];
          const impacts = [];

          if (!items || items.length === 0) {
            for (const poItem of poItems) {
              const remainingPacks = Math.max(
                0,
                Number(poItem.qtyPacks) - Number(poItem.receivedQtyPacks || 0),
              );
              if (remainingPacks <= 0) continue;
              const prod = prodMap.get(poItem.productId);
              if (!prod) continue;
              const addedBase = remainingPacks * Math.max(1, Number(prod.packConversion || 1));
              serviceItems.push({
                productId: prod.id,
                qtyReceivedNow: remainingPacks,
              });
              changes.push({
                productId: prod.id,
                productName: prod.name,
                beforeQty: Number(prod.stock),
                afterQty: Number(prod.stock) + addedBase,
                sellUnit: prod.unit,
              });
              impacts.push(
                `${prod.name}: +${remainingPacks} ${poItem.packUnit} (+${addedBase} ${prod.unit}).`,
              );
            }
          } else {
            for (const reqItem of items) {
              const resolved = await resolveActiveProduct(storeId, reqItem);
              if (resolved.error) return { status: 'validation_error', message: resolved.error };
              const prod = resolved.product;
              const poItem = poItems.find((pi) => pi.productId === prod.id);
              if (!poItem) {
                return {
                  status: 'validation_error',
                  message: `Produk ${prod.name} tidak ada di PO ${po.poCode}.`,
                };
              }
              const addedBase = reqItem.qtyPacks * Math.max(1, Number(prod.packConversion || 1));
              serviceItems.push({
                productId: prod.id,
                qtyReceivedNow: reqItem.qtyPacks,
                ...(reqItem.unitPrice ? { actualUnitPrice: reqItem.unitPrice } : {}),
              });
              changes.push({
                productId: prod.id,
                productName: prod.name,
                beforeQty: Number(prod.stock),
                afterQty: Number(prod.stock) + addedBase,
                sellUnit: prod.unit,
              });
              impacts.push(
                `${prod.name}: +${reqItem.qtyPacks} ${poItem.packUnit} (+${addedBase} ${prod.unit})${reqItem.unitPrice ? ` @ ${formatRupiahPlain(reqItem.unitPrice)}` : ''}.`,
              );
            }
          }

          if (serviceItems.length === 0) {
            return {
              status: 'validation_error',
              message: `Seluruh barang pada PO ${po.poCode} sudah diterima sebelumnya.`,
            };
          }

          if (actualTotal) {
            impacts.push(`Total aktual dicatat: ${formatRupiahPlain(actualTotal)} (harga referensi ikut diperbarui).`);
          }

          return registerPending({
            toolName: 'receivePurchaseOrder',
            riskLevel: 'medium',
            referenceCode: po.poCode,
            actionSummary: `Terima barang PO ${po.poCode} (${serviceItems.length} item)`,
            reasoning: 'Penerimaan barang PO akan menambah stok produk dan memperbarui riwayat harga beli.',
            actionPayload: {
              toolName: 'receivePurchaseOrder',
              mode: 'po',
              purchaseOrderId: po.id,
              poCode: po.poCode,
              items: serviceItems,
              actualTotal,
              cardTitle: `Terima Barang · ${po.poCode}`,
              cardDescription: `Mencatat kedatangan ${serviceItems.length} item pesanan.`,
              primaryLabel: 'Konfirmasi Terima Barang',
              cardArgs: {
                poCode: po.poCode,
                changes,
                impacts,
                totalAmount: actualTotal || Number(po.estimatedTotal || 0),
              },
            },
          });
        }

        // mode === 'direct'
        if (!items || items.length === 0) {
          return {
            status: 'validation_error',
            message: 'Sebutkan minimal 1 produk & jumlah untuk barang masuk langsung.',
          };
        }

        let targetSupplier = null;
        if (supplierId || supplierName) {
          const supRes = await resolveSupplier(storeId, { supplierId, supplierName });
          if (supRes.error) return { status: 'validation_error', message: supRes.error };
          targetSupplier = supRes.supplier;
        }

        const serviceItems = [];
        const changes = [];
        const impacts = [];
        for (const reqItem of items) {
          const resolved = await resolveActiveProduct(storeId, reqItem);
          if (resolved.error) return { status: 'validation_error', message: resolved.error };
          const prod = resolved.product;
          const usePurchaseUnit = reqItem.usePurchaseUnit !== false && Boolean(prod.packUnit);
          const unitLabel = usePurchaseUnit ? prod.packUnit : prod.unit;
          const multiplier = usePurchaseUnit ? Math.max(1, Number(prod.packConversion || 1)) : 1;
          const addedBase = reqItem.qtyPacks * multiplier;

          serviceItems.push({
            productId: prod.id,
            qty: reqItem.qtyPacks,
            usePurchaseUnit,
            ...(reqItem.unitPrice ? { pricePerUnit: reqItem.unitPrice } : {}),
          });
          changes.push({
            productId: prod.id,
            productName: prod.name,
            beforeQty: Number(prod.stock),
            afterQty: Number(prod.stock) + addedBase,
            sellUnit: prod.unit,
          });
          impacts.push(
            `${prod.name}: +${reqItem.qtyPacks} ${unitLabel} (+${addedBase} ${prod.unit})${reqItem.unitPrice ? ` @ ${formatRupiahPlain(reqItem.unitPrice)}` : ''}.`,
          );
        }

        return registerPending({
          toolName: 'receivePurchaseOrder',
          riskLevel: 'medium',
          actionSummary: `Barang masuk langsung (${serviceItems.length} item)${targetSupplier ? ` dari ${targetSupplier.name}` : ''}`,
          reasoning: 'Pencatatan barang masuk langsung akan menambah stok dan memperbarui harga modal/referensi bila diisi.',
          actionPayload: {
            toolName: 'receivePurchaseOrder',
            mode: 'direct',
            supplierId: targetSupplier?.id || null,
            supplierName: targetSupplier?.name || 'Beli langsung',
            items: serviceItems,
            actualTotal,
            notes: notes || '',
            cardTitle: `Barang Masuk · ${targetSupplier?.name || 'Beli Langsung'}`,
            cardDescription: `Menambah stok dari ${serviceItems.length} produk.`,
            primaryLabel: 'Simpan Barang Masuk',
            cardArgs: {
              supplierName: targetSupplier?.name || 'Beli di pasar / toko',
              changes,
              impacts,
              totalAmount: actualTotal || 0,
            },
          },
        });
      },
    }),

    updateStoreSettings: tool({
      description: 'HITL medium: ubah profil warung, waMode, atau TTS. PIN dilarang.',
      inputSchema: z.object({
        storeName: optStr(),
        address: optStr(),
        phone: optStr(),
        waMode: z.enum(['sandbox', 'real']).nullish(),
        ttsProvider: z.enum(['elevenlabs', 'webspeech']).nullish(),
        ttsAutoPlay: optBool(),
      }),
      execute: async ({ storeName, address, phone, waMode, ttsProvider, ttsAutoPlay }) => {
        executedTools.push('updateStoreSettings');

        const profileUpdates = {};
        const waUpdates = {};
        const ttsUpdates = {};
        const fieldChanges = [];
        const impacts = [];

        if (storeName != null && String(storeName).trim() && String(storeName).trim() !== store.name) {
          profileUpdates.name = String(storeName).trim();
          fieldChanges.push({ label: 'Nama Warung', before: store.name, after: profileUpdates.name });
        }
        if (address != null) {
          const cleanAddr = String(address).trim();
          profileUpdates.address = cleanAddr || null;
          fieldChanges.push({ label: 'Alamat', before: store.address || '-', after: cleanAddr || '-' });
        }
        if (phone != null && String(phone).trim() !== '') {
          const normalized = normalizeWhatsAppNumber(phone);
          if (!isValidWhatsAppNumber(normalized)) {
            return {
              status: 'validation_error',
              message: 'Format nomor HP/WA warung tidak valid (gunakan 08... atau 628...).',
            };
          }
          profileUpdates.phone = normalized;
          fieldChanges.push({ label: 'No. HP/WA Warung', before: store.phone || '-', after: normalized });
        }
        if (waMode != null && waMode !== store.waMode) {
          waUpdates.waMode = waMode;
          fieldChanges.push({
            label: 'Mode WhatsApp',
            before: store.waMode === 'real' ? 'WhatsApp Asli' : 'Sandbox (Simulasi)',
            after: waMode === 'real' ? 'WhatsApp Asli' : 'Sandbox (Simulasi)',
          });
          if (waMode === 'real' && !store.waGatewayToken && !process.env.WA_GATEWAY_TOKEN) {
            impacts.push('Perhatian: token WA Gateway belum terpasang, pengiriman nyata bisa gagal sebelum token diisi di Pengaturan.');
          }
        }
        if (ttsProvider != null && ttsProvider !== store.ttsProvider) {
          ttsUpdates.ttsProvider = ttsProvider;
          fieldChanges.push({ label: 'Mesin Suara TTS', before: store.ttsProvider || 'elevenlabs', after: ttsProvider });
        }
        if (ttsAutoPlay != null && Boolean(ttsAutoPlay) !== Boolean(store.ttsAutoPlay)) {
          ttsUpdates.ttsAutoPlay = Boolean(ttsAutoPlay);
          fieldChanges.push({
            label: 'Auto-Play Suara',
            before: store.ttsAutoPlay ? 'Aktif' : 'Mati',
            after: ttsAutoPlay ? 'Aktif' : 'Mati',
          });
        }

        if (fieldChanges.length === 0) {
          return {
            status: 'validation_error',
            message: 'Tidak ada perubahan pengaturan warung yang disebutkan.',
          };
        }

        return registerPending({
          toolName: 'updateStoreSettings',
          riskLevel: 'medium',
          actionSummary: `Ubah pengaturan warung (${fieldChanges.map((f) => f.label).join(', ')})`,
          reasoning: 'Perubahan profil/mode WhatsApp/suara warung menunggu konfirmasi pemilik.',
          actionPayload: {
            toolName: 'updateStoreSettings',
            profileUpdates,
            waUpdates,
            ttsUpdates,
            cardTitle: `Ubah Pengaturan Warung`,
            cardDescription: fieldChanges.map((f) => f.label).join(', '),
            primaryLabel: 'Simpan Pengaturan',
            cardArgs: {
              fieldChanges,
              impacts,
            },
          },
          payloadBefore: {
            name: store.name,
            address: store.address,
            phone: store.phone,
            waMode: store.waMode,
            ttsProvider: store.ttsProvider,
            ttsAutoPlay: store.ttsAutoPlay,
          },
        });
      },
    }),
  };
}
