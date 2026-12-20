import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  customers,
  purchaseOrders,
  transactionItems,
  transactions,
} from '../db/schema.js';
import {
  formatRupiahPlain,
  serializeTransaction,
  startOfTodayWIB,
} from '../utils/serializers.js';
import { getKasbonSummary } from './kasbon.service.js';
import { getRestockRecommendations } from './restock.service.js';

export async function getDashboardSummary(storeId) {
  const todayStart = startOfTodayWIB();

  const [todayTrxRows, recentTrxRows, poCountRows, kasbonData, restockData] =
    await Promise.all([
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.storeId, storeId),
            ne(transactions.status, 'dibatalkan'),
            gte(transactions.createdAt, todayStart),
          ),
        ),
      db
        .select()
        .from(transactions)
        .where(eq(transactions.storeId, storeId))
        .orderBy(desc(transactions.createdAt))
        .limit(5),
      db
        .select({
          status: purchaseOrders.status,
          total: sql`COUNT(*)::int`,
        })
        .from(purchaseOrders)
        .where(
          and(
            eq(purchaseOrders.storeId, storeId),
            inArray(purchaseOrders.status, ['draft', 'sent']),
          ),
        )
        .groupBy(purchaseOrders.status),
      getKasbonSummary(storeId),
      getRestockRecommendations(storeId),
    ]);

  let todayRevenue = 0;
  let todayCogs = 0;
  let todayCashIn = 0;
  const todayTransactionCount = todayTrxRows.length;

  for (const trx of todayTrxRows) {
    const amount = Number(trx.totalAmount || 0);
    const cost = Number(trx.totalCost || 0);

    if (trx.type === 'sale') {
      todayRevenue += amount;
      todayCogs += cost;
      if (trx.paymentMethod === 'tunai') {
        todayCashIn += amount;
      }
    } else if (trx.type === 'kasbon_payment') {
      todayCashIn += amount;
    }
  }

  const todayProfit = todayRevenue - todayCogs;
  const profitMarginPercent =
    todayRevenue > 0 ? Number(((todayProfit / todayRevenue) * 100).toFixed(1)) : 0;

  // Hydrate 5 transaksi terbaru
  let recentTransactions = [];
  if (recentTrxRows.length > 0) {
    const trxIds = recentTrxRows.map((t) => t.id);
    const customerIds = [
      ...new Set(recentTrxRows.map((t) => t.customerId).filter(Boolean)),
    ];

    const [itemRows, customerRows] = await Promise.all([
      db
        .select()
        .from(transactionItems)
        .where(inArray(transactionItems.transactionId, trxIds)),
      customerIds.length > 0
        ? db
            .select()
            .from(customers)
            .where(inArray(customers.id, customerIds))
        : Promise.resolve([]),
    ]);

    const itemsByTrx = new Map();
    for (const item of itemRows) {
      const list = itemsByTrx.get(item.transactionId) || [];
      list.push(item);
      itemsByTrx.set(item.transactionId, list);
    }
    const customerMap = new Map(customerRows.map((c) => [c.id, c]));

    recentTransactions = recentTrxRows.map((trx) =>
      serializeTransaction(trx, {
        items: itemsByTrx.get(trx.id) || [],
        customer: trx.customerId ? customerMap.get(trx.customerId) || null : null,
      }),
    );
  }

  // Hitung jumlah PO aktif ('sent') & draft
  let activePoCount = 0;
  let draftPoCount = 0;
  for (const row of poCountRows) {
    if (row.status === 'sent') activePoCount = Number(row.total || 0);
    if (row.status === 'draft') draftPoCount = Number(row.total || 0);
  }

  // Susun daftar alerts "Perlu Perhatian"
  const lowStockAlerts = restockData.recommendations.map((rec) => {
    const isOut = rec.stock <= 0;
    const daysText =
      rec.daysUntilOut !== null
        ? `Habis sekitar ${Math.max(1, rec.daysUntilOut)} hari lagi.`
        : 'Perlu segera diisi ulang.';
    return {
      id: `notif-stock-${rec.productId}`,
      type: 'low_stock',
      entityId: rec.productId,
      severity: isOut ? 'high' : 'medium',
      title: rec.productName,
      subtitle: isOut
        ? `Stok habis · laku ${rec.salesVelocityPerDay}/hari`
        : `Sisa ${rec.stock} ${rec.unit}, laku ${rec.salesVelocityPerDay}/hari. ${daysText}`,
      stock: rec.stock,
      minStock: rec.minStock,
      unit: rec.unit,
      salesVelocityPerDay: rec.salesVelocityPerDay,
      daysUntilOut: rec.daysUntilOut,
      actionLabel: 'Urus Restock',
      promptText: `Stok ${rec.productName} menipis, carikan supplier yang sesuai dan buatkan draf pesanan restock`,
    };
  });

  const overdueKasbonCustomers = kasbonData.customers.filter((c) => c.isOverdue);
  const kasbonAlerts = overdueKasbonCustomers.map((cust) => {
    const lateDays = cust.overdueDays > 0 ? cust.overdueDays : cust.ageDays;
    return {
      id: `notif-kasbon-${cust.id}`,
      type: 'kasbon',
      entityId: cust.id,
      severity: 'high',
      title: cust.name,
      subtitle:
        cust.overdueDays > 0
          ? `Lewat jatuh tempo ${lateDays} hari · ${formatRupiahPlain(cust.remainingBalance)}`
          : `Berjalan ${lateDays} hari · ${formatRupiahPlain(cust.remainingBalance)}`,
      amount: cust.remainingBalance,
      overdueDays: cust.overdueDays,
      ageDays: cust.ageDays,
      hasPhone: cust.hasPhone,
      lastRemindedAt: cust.lastRemindedAt,
      actionLabel: 'Tagih WA',
      promptText: `Buatkan draf pesan WhatsApp penagihan kasbon yang sopan untuk ${cust.name}`,
    };
  });

  const alerts = [...lowStockAlerts, ...kasbonAlerts];
  const lowStockCount = restockData.summary.lowStockTotalCount;
  const restockRecommendationCount = restockData.summary.recommendationCount;
  const overdueKasbonCount = kasbonData.summary.overdueCount;

  return {
    // Nama kanonikal Tahap 3B
    todayRevenue,
    todayCogs,
    todayProfit,
    profitMarginPercent,
    todayTransactionCount,
    todayCashIn,
    activeKasbonTotal: kasbonData.summary.totalReceivable,
    activeKasbonCustomerCount: kasbonData.summary.activeCustomerCount,
    lowStockCount,
    // Alias ramah FE (HomePage / TransactionsPage)
    omzetToday: todayRevenue,
    hppToday: todayCogs,
    profitToday: todayProfit,
    marginPercent: profitMarginPercent,
    transactionCountToday: todayTransactionCount,
    cashInToday: todayCashIn,
    totalKasbonActive: kasbonData.summary.totalReceivable,
    kasbonCustomerCount: kasbonData.summary.activeCustomerCount,
    overdueKasbonCount,
    alerts,
    recentTransactions,
    badges: {
      overdueKasbonCount,
      lowStockCount,
      restockRecommendationCount,
      activePoCount,
      draftPoCount,
      totalAlerts: alerts.length,
    },
  };
}
