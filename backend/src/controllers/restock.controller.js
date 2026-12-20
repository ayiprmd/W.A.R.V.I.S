import { getRestockRecommendations } from '../services/restock.service.js';

export async function getRecommendations(req, res, next) {
  try {
    const data = await getRestockRecommendations(req.store.id);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}
