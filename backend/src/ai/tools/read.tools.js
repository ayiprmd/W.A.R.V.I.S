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
      description:
        'Cari produk berdasarkan nama/alias, atau cek daftar produk yang belum memiliki supplier default dengan withoutSupplier=true.',
      inputSchema: z.object({
        query: z.string().nullish(),
        withoutSupplier: z.boolean().nullish(),
      }),
      execute: async ({ query, withoutSupplier }) => {
        executedTools.push('searchProducts');
        const cleanQuery = String(query || '').trim();
        const filterWithoutSupplier = Boolean(withoutSupplier);

        let items =
          cleanQuery.length >= 2 && !filterWithoutSupplier
            ? await findSimilarProducts(storeId, cleanQuery, { limit: 10 })
            : await listProducts(storeId, { search: cleanQuery });

        if (filterWithoutSupplier) {
          items = items.filter((p) => !p.supplierName && !p.defaultSupplierId);
        }

        const maxItems = filterWithoutSupplier ? 50 : 6;
        return {
          totalCount: items.length,
          withoutSupplierFilter: filterWithoutSupplier,
          products: items.slice(0, maxItems).map((p) => ({
            name: p.displayName || p.name,
            variant: p.variant || '',
            unit: p.unit,
            sellPrice: p.sellPrice,
            stock: p.stock,
            minStock: p.minStock,
            supplierName: p.supplierName || null,
            supplier: p.supplierName || null,
            hasSupplier: Boolean(p.supplierName),
          })),
        };
      },
    }),

    getLowStockAndRestock: tool({
      description:
        'Cek produk stok habis (outOfStock, stock=0) vs stok menipis (lowStock, 0<stock<=minStock) terurut dari salesVelocityPerDay tertinggi, plus rekomendasi restock 3-Tier supplier. Pakai filter="out_of_stock" jika user khusus tanya stok habis/kosong.',
      inputSchema: z.object({
        filter: z.enum(['all', 'out_of_stock', 'low_stock']).nullish(),
      }),
      execute: async ({ filter }) => {
        executedTools.push('getLowStockAndRestock');
        const effectiveFilter = filter || 'all';
        const data = await getRestockRecommendations(storeId);
        const recs = data.recommendations || [];

        const mapItem = (r) => ({
          name: r.productName,
          stock: Number(r.stock || 0),
          minStock: Number(r.minStock || 0),
          unit: r.unit,
          salesVelocityPerDay: Number(r.salesVelocityPerDay || 0),
          sold14Days: Number(r.sold14Days || 0),
          daysUntilOut: r.daysUntilOut,
          order: `${r.suggestedPackQty} ${r.packUnit}`,
          supplier: r.supplier?.name || 'belum ada',
          tier: r.matchedTier,
        });

        const sortByVelocityDesc = (a, b) => {
          if (b.salesVelocityPerDay !== a.salesVelocityPerDay) {
            return b.salesVelocityPerDay - a.salesVelocityPerDay;
          }
          const daysA = a.daysUntilOut ?? 999;
          const daysB = b.daysUntilOut ?? 999;
          if (daysA !== daysB) return daysA - daysB;
          return a.name.localeCompare(b.name, 'id');
        };

        const outOfStockAll = recs
          .filter((r) => Number(r.stock || 0) <= 0)
          .map(mapItem)
          .sort(sortByVelocityDesc);

        const lowStockAll = recs
          .filter(
            (r) =>
              Number(r.stock || 0) > 0 &&
              Number(r.stock || 0) <= Number(r.minStock || 0),
          )
          .map(mapItem)
          .sort(sortByVelocityDesc);

        const allCombined = [...outOfStockAll, ...lowStockAll].sort(
          sortByVelocityDesc,
        );
        const topSellingCandidate = allCombined.find(
          (item) => item.salesVelocityPerDay > 0,
        );
        const topSellingLowStock = topSellingCandidate
          ? {
              name: topSellingCandidate.name,
              stock: topSellingCandidate.stock,
              unit: topSellingCandidate.unit,
              salesVelocityPerDay: topSellingCandidate.salesVelocityPerDay,
            }
          : null;

        const outOfStock =
          effectiveFilter === 'low_stock' ? [] : outOfStockAll;
        const lowStock =
          effectiveFilter === 'out_of_stock' ? [] : lowStockAll;

        return {
          filter: effectiveFilter,
          outOfStockCount: outOfStockAll.length,
          lowStockCount: lowStockAll.length,
          outOfStock,
          lowStock,
          topSellingLowStock,
          alreadyOrdered: (data.alreadyOrdered || []).map(
            (o) => `${o.productName} (stok ${o.stock}, ${o.poCode}, ${o.supplierName})`,
          ),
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
