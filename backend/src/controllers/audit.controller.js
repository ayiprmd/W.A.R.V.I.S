import { listAgentAuditLogs } from '../services/audit.service.js';

export async function getAgentLogs(req, res, next) {
  try {
    const risk = String(req.query.risk ?? req.query.riskLevel ?? 'all');
    const status = String(req.query.status || 'all');
    const period = String(req.query.period || 'all');
    const search = String(req.query.search || '');

    const data = await listAgentAuditLogs(req.store.id, {
      risk,
      status,
      period,
      search,
    });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}
