import { getReportsData } from '../services/report.service.js';

export async function getReports(req, res, next) {
  try {
    const period = String(req.query.period || 'today');
    const data = await getReportsData(req.store.id, { period });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}
