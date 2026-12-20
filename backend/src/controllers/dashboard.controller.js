import { getDashboardSummary } from '../services/dashboard.service.js';

export async function getSummary(req, res, next) {
  try {
    const data = await getDashboardSummary(req.store.id);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}
