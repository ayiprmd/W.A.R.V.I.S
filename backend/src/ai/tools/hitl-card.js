import { and, desc, eq, gt, lte } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agentAuditLogs } from '../../db/schema.js';

export const HITL_EXPIRY_MS = 15 * 60 * 1000; // 15 menit

export function serializeHitlCard(row) {
  if (!row) return null;
  const actionPayload =
    row.actionPayload && typeof row.actionPayload === 'object'
      ? row.actionPayload
      : {};
  const payloadAfter =
    row.payloadAfter && typeof row.payloadAfter === 'object'
      ? row.payloadAfter
      : null;

  const isExpired =
    row.status === 'cancelled' && Boolean(payloadAfter?.expired);
  const displayStatus = isExpired
    ? 'expired'
    : row.status === 'cancelled'
      ? 'rejected'
      : row.status;

  return {
    toolCallId: row.id,
    id: row.id,
    toolName: row.toolName || actionPayload.toolName || '',
    riskLevel: row.riskLevel || 'low',
    status: displayStatus,
    dbStatus: row.status,
    title: actionPayload.cardTitle || row.actionSummary,
    description: actionPayload.cardDescription || '',
    reasoning: row.reasoning || '',
    referenceCode: row.referenceCode || null,
    args: actionPayload.cardArgs || {},
    primaryLabel: actionPayload.primaryLabel || undefined,
    rejectLabel: actionPayload.rejectLabel || undefined,
    destructive: Boolean(actionPayload.destructive),
    // Seluruh eksekusi HITL memakai actionPayload terverifikasi dari DB
    allowEdit: false,
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
    executedAt:
      row.status === 'approved'
        ? payloadAfter?.executedAt || row.createdAt?.toISOString?.() || null
        : null,
    executionResult: payloadAfter?.executionResult || '',
  };
}

function computeDedupeSignature(toolName, actionPayload = {}) {
  const p = actionPayload && typeof actionPayload === 'object' ? actionPayload : {};
  const sortedIds = (arr, key = 'productId') =>
    Array.isArray(arr)
      ? [...new Set(arr.map((it) => String(it?.[key] || '')).filter(Boolean))].sort().join(',')
      : '';
  const sortedPairs = (arr, idKey = 'productId', qtyKey = 'qty') =>
    Array.isArray(arr)
      ? arr
          .map((it) => `${it?.[idKey] || ''}:${it?.[qtyKey] ?? ''}`)
          .sort()
          .join(',')
      : '';

  switch (toolName) {
    case 'draftPurchaseOrder':
      return `draftPO:${p.supplierId || ''}:${sortedIds(p.items, 'productId')}`;
    case 'sendPurchaseOrderWA':
      return `sendPO:${p.purchaseOrderId || p.poCode || ''}`;
    case 'sendKasbonReminderWA':
      return `remindKasbon:${p.customerId || ''}`;
    case 'recordSale':
      return `sale:${p.paymentMethod || ''}:${p.customerId || ''}:${sortedPairs(p.items, 'productId', 'qty')}`;
    case 'recordKasbonPayment':
      return `payKasbon:${p.customerId || ''}:${p.amount || 0}`;
    case 'prepareStockOpname':
      return `opname:${sortedPairs(p.items, 'productId', 'physicalStock')}`;
    case 'prepareTransactionCorrection':
      return `correctTrx:${p.transactionId || ''}:${p.paymentMethod || ''}:${sortedPairs(p.items, 'productId', 'qty')}`;
    case 'deleteProduct':
      return `delProd:${p.productId || ''}`;
    case 'cancelTransaction':
      return `cancelTrx:${p.transactionId || ''}`;
    case 'manageSupplier':
      return `sup:${p.action || ''}:${p.supplierId || String(p.name || '').trim().toLowerCase()}:${p.whatsappNumber || ''}`;
    case 'manageProduct':
      return `prod:${p.action || ''}:${p.productId || String(p.name || '').trim().toLowerCase()}:${JSON.stringify(p.updates || {})}`;
    case 'manageCustomer':
      return `cust:${p.action || ''}:${p.customerId || ''}:${JSON.stringify(p.updates || {})}`;
    case 'receivePurchaseOrder':
      return `recvPO:${p.mode || ''}:${p.purchaseOrderId || p.supplierId || 'direct'}:${sortedPairs(p.items, 'productId', 'qtyReceivedNow')}:${sortedPairs(p.items, 'productId', 'qty')}`;
    case 'updateStoreSettings':
      return `settings:${JSON.stringify({
        profile: p.profileUpdates || null,
        wa: p.waUpdates || null,
        tts: p.ttsUpdates || null,
      })}`;
    default:
      return `${toolName}:${JSON.stringify(p.cardArgs || {})}`;
  }
}

export async function expireStalePendingActions(storeId) {
  const now = new Date();
  await db
    .update(agentAuditLogs)
    .set({
      status: 'cancelled',
      payloadAfter: {
        expired: true,
        expiredAt: now.toISOString(),
        executionResult: 'Sudah lewat 15 menit tanpa tindakan.',
      },
    })
    .where(
      and(
        eq(agentAuditLogs.storeId, storeId),
        eq(agentAuditLogs.status, 'pending'),
        lte(agentAuditLogs.expiresAt, now),
      ),
    );
}

export async function listPendingActionRows(storeId) {
  await expireStalePendingActions(storeId);
  const now = new Date();
  return db
    .select()
    .from(agentAuditLogs)
    .where(
      and(
        eq(agentAuditLogs.storeId, storeId),
        eq(agentAuditLogs.status, 'pending'),
        gt(agentAuditLogs.expiresAt, now),
      ),
    )
    .orderBy(desc(agentAuditLogs.createdAt));
}

export async function listPendingActions(storeId) {
  const rows = await listPendingActionRows(storeId);
  return rows.map(serializeHitlCard);
}

export async function createPendingAction({
  storeId,
  toolName,
  riskLevel,
  inputSource = 'text',
  rawPrompt = '',
  actionSummary,
  reasoning = '',
  referenceCode = null,
  actionPayload,
  payloadBefore = null,
  dedupeKey = null,
}) {
  await expireStalePendingActions(storeId);

  const signature = dedupeKey || computeDedupeSignature(toolName, actionPayload);
  const now = new Date();
  const existingRows = await db
    .select()
    .from(agentAuditLogs)
    .where(
      and(
        eq(agentAuditLogs.storeId, storeId),
        eq(agentAuditLogs.toolName, toolName),
        eq(agentAuditLogs.status, 'pending'),
        gt(agentAuditLogs.expiresAt, now),
      ),
    )
    .orderBy(desc(agentAuditLogs.createdAt))
    .limit(20);

  const duplicate = existingRows.find(
    (row) => computeDedupeSignature(row.toolName, row.actionPayload) === signature,
  );
  if (duplicate) {
    return {
      row: duplicate,
      card: serializeHitlCard(duplicate),
      deduplicated: true,
    };
  }

  const expiresAt = new Date(Date.now() + HITL_EXPIRY_MS);
  const [inserted] = await db
    .insert(agentAuditLogs)
    .values({
      storeId,
      actionSummary,
      toolName,
      referenceCode,
      inputSource: inputSource === 'voice' ? 'voice' : 'text',
      rawPrompt: String(rawPrompt || '').slice(0, 1000),
      riskLevel,
      approvalMethod: 'none',
      status: 'pending',
      reasoning,
      actionPayload,
      expiresAt,
      payloadBefore,
      payloadAfter: null,
    })
    .returning();

  return {
    row: inserted,
    card: serializeHitlCard(inserted),
    deduplicated: false,
  };
}
