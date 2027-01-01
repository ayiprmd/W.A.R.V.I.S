import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from '../db/index.js';
import { agentAuditLogs } from '../db/schema.js';
import { resolvePeriodStart, serializeAuditLog } from '../utils/serializers.js';

export async function listAgentAuditLogs(
  storeId,
  { risk = 'all', status = 'all', period = 'all', search = '' } = {},
) {
  const conditions = [eq(agentAuditLogs.storeId, storeId)];
  const periodStart = resolvePeriodStart(period);
  if (periodStart) {
    conditions.push(gte(agentAuditLogs.createdAt, periodStart));
  }

  const rows = await db
    .select()
    .from(agentAuditLogs)
    .where(and(...conditions))
    .orderBy(desc(agentAuditLogs.createdAt));

  const serialized = rows.map(serializeAuditLog);

  const summary = {
    total: serialized.length,
    approved: serialized.filter((l) => l.status === 'approved').length,
    cancelled: serialized.filter((l) => l.status === 'cancelled').length,
    pending: serialized.filter(
      (l) => l.status === 'pending' || l.status === 'processing',
    ).length,
  };

  const riskKey = String(risk || 'all').trim().toLowerCase();
  const statusKey = String(status || 'all').trim().toLowerCase();
  const q = String(search || '').trim().toLowerCase();

  const logs = serialized.filter((log) => {
    if (
      riskKey &&
      riskKey !== 'all' &&
      riskKey !== 'semua' &&
      log.riskLevel !== riskKey
    ) {
      return false;
    }

    if (statusKey && statusKey !== 'all' && statusKey !== 'semua') {
      if (statusKey === 'berhasil' && log.status !== 'approved') return false;
      if (statusKey === 'ditolak' && log.status !== 'cancelled') return false;
      if (
        statusKey !== 'berhasil' &&
        statusKey !== 'ditolak' &&
        log.status !== statusKey
      ) {
        return false;
      }
    }

    if (!q) return true;
    return (
      String(log.actionSummary || '').toLowerCase().includes(q) ||
      String(log.rawPrompt || '').toLowerCase().includes(q) ||
      String(log.reasoning || '').toLowerCase().includes(q) ||
      String(log.referenceCode || '').toLowerCase().includes(q) ||
      String(log.toolName || '').toLowerCase().includes(q)
    );
  });

  return {
    summary,
    logs,
  };
}
