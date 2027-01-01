import { and, desc, eq, gt, inArray, lte } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agentAuditLogs } from '../../db/schema.js';

export const HITL_EXPIRY_MS = 15 * 60 * 1000; // 15 menit

export function serializeHitlCard(row, { updated = false } = {}) {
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

  const rawTitle = actionPayload.cardTitle || row.actionSummary || '';
  const cleanTitle = String(rawTitle).replace(/\bPO\s+(PO-)/g, '$1');
  const rawExecResult = payloadAfter?.executionResult || '';
  const cleanExecResult = String(rawExecResult).replace(/\bPO\s+(PO-)/g, '$1');
  const waUrl = payloadAfter?.waUrl || payloadAfter?.result?.waUrl || null;

  return {
    toolCallId: row.id,
    id: row.id,
    toolName: row.toolName || actionPayload.toolName || '',
    riskLevel: row.riskLevel || 'low',
    requiresPin: (row.riskLevel || 'low') === 'high',
    status: displayStatus,
    dbStatus: row.status,
    title: cleanTitle,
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
    executionResult: cleanExecResult,
    waUrl,
    ...(updated ? { updated: true } : {}),
  };
}

function normalizeTargetName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function isDeepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!isDeepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
  const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!isDeepEqual(a[key], b[key])) return false;
  }
  return true;
}

export function computeDedupeSignature(toolName, actionPayload = {}) {
  const p = actionPayload && typeof actionPayload === 'object' ? actionPayload : {};
  const sortedIds = (arr, key = 'productId') =>
    Array.isArray(arr)
      ? [...new Set(arr.map((it) => String(it?.[key] || '')).filter(Boolean))].sort().join(',')
      : '';

  switch (toolName) {
    case 'draftPurchaseOrder':
      return `draftPO:${p.supplierId || ''}`;
    case 'sendPurchaseOrderWA':
      return `sendPO:${p.purchaseOrderId || p.poCode || ''}`;
    case 'sendKasbonReminderWA':
      return `remindKasbon:${p.customerId || ''}`;
    case 'recordSale':
      return 'recordSale:active';
    case 'recordKasbonPayment':
      return `payKasbon:${p.customerId || ''}`;
    case 'prepareStockOpname':
      return `opname:${sortedIds(p.items, 'productId')}`;
    case 'prepareTransactionCorrection':
      return `correctTrx:${p.transactionId || ''}`;
    case 'deleteProduct':
      return `delProd:${p.productId || ''}`;
    case 'cancelTransaction':
      return `cancelTrx:${p.transactionId || ''}`;
    case 'manageSupplier':
      return `sup:${p.action || ''}:${p.supplierId || normalizeTargetName(p.name || p.supplierName)}`;
    case 'manageProduct':
      return `prod:${p.action || ''}:${p.productId || normalizeTargetName(p.name || p.productName || p.productData?.name)}`;
    case 'manageCustomer':
      return `cust:${p.action || ''}:${p.customerId || normalizeTargetName(p.customerName || p.name)}`;
    case 'receivePurchaseOrder':
      return p.mode === 'po'
        ? `recvPO:po:${p.purchaseOrderId || ''}`
        : `recvPO:${p.mode || 'direct'}:${p.supplierId || 'direct'}:${sortedIds(p.items, 'productId')}`;
    case 'updateStoreSettings': {
      const changedKeys = [
        ...Object.keys(p.profileUpdates || {}),
        ...Object.keys(p.waUpdates || {}),
        ...Object.keys(p.ttsUpdates || {}),
      ]
        .sort()
        .join(',');
      return `settings:${changedKeys}`;
    }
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
        inArray(agentAuditLogs.status, ['pending', 'processing']),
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
    const nextPayloadBefore = payloadBefore ?? duplicate.payloadBefore ?? null;
    const hasChanges =
      !isDeepEqual(duplicate.actionPayload || {}, actionPayload || {}) ||
      String(duplicate.actionSummary || '') !== String(actionSummary || '') ||
      String(duplicate.reasoning || '') !== String(reasoning || '') ||
      (duplicate.referenceCode ?? null) !== (referenceCode ?? null) ||
      String(duplicate.riskLevel || '') !== String(riskLevel || '') ||
      !isDeepEqual(duplicate.payloadBefore ?? null, nextPayloadBefore);

    if (hasChanges) {
      const expiresAt = new Date(now.getTime() + HITL_EXPIRY_MS);
      const [updatedRow] = await db
        .update(agentAuditLogs)
        .set({
          actionSummary,
          referenceCode,
          inputSource: inputSource === 'voice' ? 'voice' : 'text',
          rawPrompt: String(rawPrompt || '').slice(0, 1000),
          riskLevel,
          reasoning,
          actionPayload,
          payloadBefore: nextPayloadBefore,
          expiresAt,
          createdAt: now,
        })
        .where(
          and(
            eq(agentAuditLogs.id, duplicate.id),
            eq(agentAuditLogs.storeId, storeId),
          ),
        )
        .returning();

      return {
        row: updatedRow,
        card: serializeHitlCard(updatedRow, { updated: true }),
        deduplicated: true,
        updated: true,
      };
    }

    return {
      row: duplicate,
      card: serializeHitlCard(duplicate),
      deduplicated: true,
      updated: false,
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
    updated: false,
  };
}
