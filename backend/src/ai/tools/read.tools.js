import { tool } from 'ai';
import { z } from 'zod';
import { getDashboardSummary as fetchDashboardSummary } from '../../services/dashboard.service.js';
import { getKasbonSummary as fetchKasbonSummary } from '../../services/kasbon.service.js';
import {
  findSimilarProducts,
  listProducts,
} from '../../services/product.service.js';
import { getReportsData } from '../../services/report.service.js';
import { getRestockRecommendations } from '../../services/restock.service.js';

export function createReadTools({ storeId, executedTools }) {
  return {
    getDashboardSummary: tool({
      description: 'Ringkasan dashboard hari ini (omzet, untung, kas, transaksi, kasbon, stok menipis).',
      inputSchema: z.object({}),
      execute: async () => {
        executedTools.push('getDashboardSummary');
        const data = await fetchDashboardSummary(storeId);
        return {
          omzet: data.todayRevenue,
          untung: data.todayProfit,
          kasMasuk: data.todayCashIn,
          trx: data.todayTransactionCount,
          kasbonAktif: data.activeKasbonTotal,
          kasbonTelat: data.overdueKasbonCount,
          stokMenipis: data.lowStockCount,
        };
      },
    }),

    searchProducts: tool({
      description: 'Cari produk berdasarkan nama/alias.',
      inputSchema: z.object({ query: z.string() }),
      execute: async ({ query }) => {
        executedTools.push('searchProducts');
        const cleanQuery = String(query || '').trim();
        const items =
          cleanQuery.length >= 2
            ? await findSimilarProducts(storeId, cleanQuery, { limit: 6 })
            : await listProducts(storeId, { search: cleanQuery });

        return {
          products: items.slice(0, 6).map((p) => ({
            name: p.name,
            unit: p.unit,
            sellPrice: p.sellPrice,
            stock: p.stock,
            minStock: p.minStock,
            supplier: p.supplierName,
          })),
        };
      },
    }),

    getLowStockAndRestock: tool({
      description: 'Cek produk stok habis/menipis & rekomendasi restock 3-Tier supplier.',
      inputSchema: z.object({}),
      execute: async () => {
        executedTools.push('getLowStockAndRestock');
        const data = await getRestockRecommendations(storeId);
        return {
          lowStock: (data.recommendations || []).map((r) => ({
            name: r.productName,
            stock: r.stock,
            unit: r.unit,
            order: `${r.suggestedPackQty} ${r.packUnit}`,
            supplier: r.supplier?.name || 'belum ada',
            tier: r.matchedTier,
          })),
          alreadyOrdered: (data.alreadyOrdered || []).map((o) => `${o.productName} (${o.poCode}, ${o.supplierName})`),
        };
      },
    }),

    getKasbonSummary: tool({
      description: 'Cek kasbon aktif & jatuh tempo.',
      inputSchema: z.object({
        filter: z.enum(['all', 'active', 'overdue', 'lunas']).nullish(),
      }),
      execute: async ({ filter }) => {
        executedTools.push('getKasbonSummary');
        const data = await fetchKasbonSummary(storeId, { filter: filter || 'all' });
        return {
          totalReceivable: data.summary.totalReceivable,
          overdueCount: data.summary.overdueCount,
          customers: (data.customers || []).slice(0, 10).map((c) => ({
            name: c.name,
            sisa: c.remainingBalance,
            overdueDays: c.overdueDays,
            hasPhone: c.hasPhone,
          })),
        };
      },
    }),

    getSalesReport: tool({
      description: 'Laporan penjualan, omzet, laba, produk terlaris (today|yesterday|7d|30d).',
      inputSchema: z.object({
        period: z.enum(['today', 'yesterday', '7d', '30d']).nullish(),
      }),
      execute: async ({ period }) => {
        executedTools.push('getSalesReport');
        const data = await getReportsData(storeId, { period: period || 'today' });
        return {
          period: data.period,
          omzet: data.totalRevenue,
          untung: data.estimatedProfit,
          margin: data.profitMarginPercent,
          trx: data.totalTransactions,
          top: (data.topProducts || []).slice(0, 3).map((p) => `${p.name} (${p.qtySold})`),
          deadStock: (data.deadStock || []).slice(0, 3).map((p) => `${p.name} (sisa ${p.stock})`),
        };
      },
    }),
  };
}
