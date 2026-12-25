import { and, asc, eq, gte, inArray, lt, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { products, transactionItems, transactions } from '../db/schema.js';
import {
  formatProductDisplayName,
  formatWibDateKey,
  getWibHour,
  startOfTodayWIB,
  startOfYesterdayWIB,
} from '../utils/serializers.js';

const SHORT_MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

function formatShortDateId(dateKey) {
  const [, monthStr, dayStr] = dateKey.split('-');
  const monthLabel = SHORT_MONTHS_ID[Number(monthStr) - 1] || monthStr;
  return `${Number(dayStr)} ${monthLabel}`;
}

function normalizeReportPeriod(rawPeriod = 'today') {
  const key = String(rawPeriod || 'today').trim().toLowerCase();
  if (key === 'yesterday' || key === 'kemarin') return 'yesterday';
  if (key === '7d' || key === 'week' || key === '7hari') return '7d';
  if (key === '30d' || key === 'month' || key === '30hari') return '30d';
  return 'today';
}

function buildPeriodBoundsAndBuckets(period) {
  const now = new Date();
  const todayStart = startOfTodayWIB(now);

  if (period === 'today' || period === 'yesterday') {
    const start = period === 'today' ? todayStart : startOfYesterdayWIB(now);
    const end =
      period === 'today'
        ? new Date(todayStart.getTime() + 24 * 3600 * 1000)
        : todayStart;

    const buckets = [];
    for (let hour = 0; hour < 24; hour += 2) {
      const startLabel = String(hour).padStart(2, '0');
      buckets.push({
        key: `h-${hour}`,
        label: `${startLabel}:00`,
        omzet: 0,
        hpp: 0,
        untung: 0,
        revenue: 0,
        cogs: 0,
        profit: 0,
        transactionCount: 0,
      });
    }
    return { start, end, buckets, mode: 'hourly' };
  }

  const totalDays = period === '7d' ? 7 : 30;
  const start = new Date(todayStart.getTime() - (totalDays - 1) * 24 * 3600 * 1000);
  const end = new Date(todayStart.getTime() + 24 * 3600 * 1000);

  const buckets = [];
  for (let i = totalDays - 1; i >= 0; i -= 1) {
    const dayDate = new Date(todayStart.getTime() - i * 24 * 3600 * 1000);
    const dateKey = formatWibDateKey(dayDate);
    buckets.push({
      key: dateKey,
      dateKey,
      label: formatShortDateId(dateKey),
      omzet: 0,
      hpp: 0,
      untung: 0,
      revenue: 0,
      cogs: 0,
      profit: 0,
      transactionCount: 0,
    });
  }
  return { start, end, buckets, mode: 'daily' };
}

export async function getReportsData(storeId, { period = 'today' } = {}) {
  const normalizedPeriod = normalizeReportPeriod(period);
  const { start, end, buckets, mode } =
    buildPeriodBoundsAndBuckets(normalizedPeriod);

  const since14Days = new Date(Date.now() - 14 * 24 * 3600 * 1000);

  const [periodTrxRows, activeKasbonRows, activeProducts, sales14dRows] =
    await Promise.all([
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.storeId, storeId),
            ne(transactions.status, 'dibatalkan'),
            gte(transactions.createdAt, start),
            lt(transactions.createdAt, end),
          ),
        ),
      db
        .select({
          totalAmount: transactions.totalAmount,
          paidAmount: transactions.paidAmount,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.storeId, storeId),
            eq(transactions.type, 'sale'),
            eq(transactions.paymentMethod, 'kasbon'),
            eq(transactions.status, 'kasbon'),
          ),
        ),
      db
        .select({
          id: products.id,
          name: products.name,
          variant: products.variant,
          stock: products.stock,
          unit: products.unit,
          costPrice: products.costPrice,
        })
        .from(products)
        .where(and(eq(products.storeId, storeId), eq(products.isActive, true)))
        .orderBy(asc(products.name)),
      db
        .select({
          productId: transactionItems.productId,
          totalQty: sql`COALESCE(SUM(${transactionItems.qty}), 0)::int`,
        })
        .from(transactionItems)
        .innerJoin(transactions, eq(transactions.id, transactionItems.transactionId))
        .where(
          and(
            eq(transactions.storeId, storeId),
            eq(transactions.type, 'sale'),
            ne(transactions.status, 'dibatalkan'),
            gte(transactions.createdAt, since14Days),
          ),
        )
        .groupBy(transactionItems.productId),
    ]);

  const bucketMap = new Map(buckets.map((b) => [b.key, b]));
  let totalRevenue = 0;
  let totalCogs = 0;
  let totalTransactions = 0;
  let kasbonPaidInPeriod = 0;
  const saleTrxIds = [];

  for (const trx of periodTrxRows) {
    const amount = Number(trx.totalAmount || 0);
    const cost = Number(trx.totalCost || 0);

    if (trx.type === 'kasbon_payment') {
      kasbonPaidInPeriod += amount;
      continue;
    }

    if (trx.type !== 'sale') continue;
    saleTrxIds.push(trx.id);
    totalRevenue += amount;
    totalCogs += cost;
    totalTransactions += 1;

    const bucketKey =
      mode === 'hourly'
        ? `h-${Math.floor(getWibHour(trx.createdAt) / 2) * 2}`
        : formatWibDateKey(trx.createdAt);

    const bucket = bucketMap.get(bucketKey);
    if (bucket) {
      const profit = amount - cost;
      bucket.omzet += amount;
      bucket.revenue += amount;
      bucket.hpp += cost;
      bucket.cogs += cost;
      bucket.untung += profit;
      bucket.profit += profit;
      bucket.transactionCount += 1;
    }
  }

  const remainingReceivable = activeKasbonRows.reduce(
    (sum, row) =>
      sum + Math.max(0, Number(row.totalAmount || 0) - Number(row.paidAmount || 0)),
    0,
  );

  // Top 5 produk terlaris berdasarkan kontribusi omzet di periode
  let topProducts = [];
  if (saleTrxIds.length > 0) {
    const itemRows = await db
      .select()
      .from(transactionItems)
      .where(inArray(transactionItems.transactionId, saleTrxIds));

    const aggByProduct = new Map();
    for (const item of itemRows) {
      const existing = aggByProduct.get(item.productId) || {
        productId: item.productId,
        name: item.productNameSnapshot,
        unit: item.unitSnapshot,
        qtySold: 0,
        revenue: 0,
        cost: 0,
      };
      const qty = Number(item.qty || 0);
      existing.qtySold += qty;
      existing.revenue += Number(item.subtotal || 0);
      existing.cost += qty * Number(item.costPrice || 0);
      aggByProduct.set(item.productId, existing);
    }

    topProducts = [...aggByProduct.values()]
      .map((entry) => {
        const estimatedProfit = entry.revenue - entry.cost;
        return {
          productId: entry.productId,
          name: entry.name,
          qtySold: entry.qtySold,
          unitsSold: entry.qtySold,
          unit: entry.unit,
          sellUnit: entry.unit,
          revenue: entry.revenue,
          revenueContribution: entry.revenue,
          estimatedProfit,
          profitContribution: estimatedProfit,
        };
      })
      .sort((a, b) => {
        if (b.revenue !== a.revenue) return b.revenue - a.revenue;
        return b.qtySold - a.qtySold;
      })
      .slice(0, 5);
  }

  const sales14dMap = new Map(
    sales14dRows.map((row) => [row.productId, Number(row.totalQty || 0)]),
  );

  const deadStock = activeProducts
    .map((prod) => {
      const sold14Days = sales14dMap.get(prod.id) || 0;
      const stock = Number(prod.stock || 0);
      const tiedCapital = stock * Number(prod.costPrice || 0);
      return {
        productId: prod.id,
        name: formatProductDisplayName(prod.name, prod.variant),
        stock,
        unit: prod.unit,
        sellUnit: prod.unit,
        sold14Days,
        tiedCapital,
      };
    })
    .filter((item) => item.stock > 0 && item.sold14Days <= 2)
    .sort((a, b) => {
      if (a.sold14Days !== b.sold14Days) return a.sold14Days - b.sold14Days;
      return b.tiedCapital - a.tiedCapital;
    });

  const agentNote =
    deadStock.length > 0
      ? `${deadStock[0].name} hanya terjual ${deadStock[0].sold14Days} ${deadStock[0].sellUnit} dalam 14 hari terakhir dengan sisa ${deadStock[0].stock} ${deadStock[0].sellUnit}. Pertimbangkan untuk menahan pembelian ulang dan alihkan modal ke ${topProducts[0]?.name || 'produk terlaris'}.`
      : topProducts.length > 0
        ? `Seluruh produk aktif bergerak baik dalam 14 hari terakhir. Pertahankan stok ${topProducts[0].name} agar omzet tetap optimal.`
        : 'Belum ada cukup data penjualan dalam 14 hari terakhir untuk menyusun rekomendasi stok.';

  const estimatedProfit = totalRevenue - totalCogs;
  const profitMarginPercent =
    totalRevenue > 0
      ? Number(((estimatedProfit / totalRevenue) * 100).toFixed(1))
      : 0;

  return {
    period: normalizedPeriod,
    rangeStart: start.toISOString(),
    rangeEnd: end.toISOString(),
    // Field kanonikal Tahap 3B
    totalRevenue,
    totalCogs,
    estimatedProfit,
    profitMarginPercent,
    totalTransactions,
    kasbonPaidInPeriod,
    remainingReceivable,
    // Alias ramah FE (ReportsPage)
    omzet: totalRevenue,
    hpp: totalCogs,
    profit: estimatedProfit,
    marginPercent: profitMarginPercent,
    transactionCount: totalTransactions,
    kasbonPaid: kasbonPaidInPeriod,
    totalKasbonUnpaid: remainingReceivable,
    series: buckets,
    topProducts,
    topSelling: topProducts,
    deadStock,
    agentNote,
  };
}
