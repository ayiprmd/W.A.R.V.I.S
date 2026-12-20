import { generateText, stepCountIs } from 'ai';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  products,
  purchaseOrders,
  suppliers,
  transactionItems,
  transactions,
} from '../db/schema.js';
import { getKasbonSummary } from '../services/kasbon.service.js';
import { isActiveRealSupplier } from '../utils/serializers.js';
import { getActiveAiInfo, getAgentModel } from './model.js';
import { listPendingActionRows } from './tools/hitl-card.js';
import { createReadTools } from './tools/read.tools.js';
import { createWriteTools } from './tools/write.tools.js';

function getTodayWibLabel() {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

async function buildCompactStoreContext(store, recentExecutionContext = '') {
  const storeId = store.id;

  const [
    productRows,
    kasbonData,
    recentTrxRows,
    supplierRows,
    activePoRows,
    pendingRows,
  ] = await Promise.all([
    db
      .select({
        id: products.id,
        sku: products.sku,
        name: products.name,
        unit: products.unit,
        sellPrice: products.sellPrice,
        stock: products.stock,
        minStock: products.minStock,
      })
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.isActive, true)))
      .orderBy(asc(products.name))
      .limit(80),
    getKasbonSummary(storeId, { filter: 'active' }),
    db
      .select()
      .from(transactions)
      .where(eq(transactions.storeId, storeId))
      .orderBy(desc(transactions.createdAt))
      .limit(3),
    db
      .select({
        id: suppliers.id,
        name: suppliers.name,
        whatsappNumber: suppliers.whatsappNumber,
        specialtyCategories: suppliers.specialtyCategories,
        isActive: suppliers.isActive,
      })
      .from(suppliers)
      .where(and(eq(suppliers.storeId, storeId), eq(suppliers.isActive, true)))
      .orderBy(asc(suppliers.name))
      .limit(20),
    db
      .select({
        id: purchaseOrders.id,
        poCode: purchaseOrders.poCode,
        supplierId: purchaseOrders.supplierId,
        estimatedTotal: purchaseOrders.estimatedTotal,
        status: purchaseOrders.status,
      })
      .from(purchaseOrders)
      .where(
        and(
          eq(purchaseOrders.storeId, storeId),
          inArray(purchaseOrders.status, ['draft', 'sent']),
        ),
      )
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(6),
    listPendingActionRows(storeId),
  ]);

  const itemsByTrx = new Map();
  if (recentTrxRows.length > 0) {
    const trxIds = recentTrxRows.map((t) => t.id);
    const trxItems = await db
      .select()
      .from(transactionItems)
      .where(inArray(transactionItems.transactionId, trxIds));
    for (const it of trxItems) {
      const list = itemsByTrx.get(it.transactionId) || [];
      list.push(`${it.productNameSnapshot} x${it.qty}`);
      itemsByTrx.set(it.transactionId, list);
    }
  }

  const productLines = productRows.map(
    (p) => `${p.name}(${p.stock}/${p.minStock} ${p.unit},Rp${p.sellPrice})`,
  );

  const kasbonLines = (kasbonData.customers || []).slice(0, 15).map((c) => {
    const tag = c.isOverdue ? `telat ${c.overdueDays}h` : `${c.ageDays}h`;
    return `${c.name} Rp${c.remainingBalance}(${tag})`;
  });

  const trxLines = recentTrxRows.slice(0, 3).map((t) => {
    const itemDesc = (itemsByTrx.get(t.id) || []).join(',') || t.notes || '-';
    return `${t.transactionCode} ${t.paymentMethod}/${t.status} Rp${t.totalAmount} [${itemDesc}]`;
  });

  const activeSuppliers = supplierRows.filter(isActiveRealSupplier);
  const supplierById = new Map(activeSuppliers.map((s) => [s.id, s.name]));
  const supplierLines = activeSuppliers.map((s) => {
    const sectors = Array.isArray(s.specialtyCategories) && s.specialtyCategories.length > 0
      ? s.specialtyCategories.join('/')
      : '-';
    return `${s.name}(${s.whatsappNumber},${sectors})`;
  });

  const poLines = activePoRows.map(
    (po) => `${po.poCode}[${po.status}] ${supplierById.get(po.supplierId) || '-'} Rp${po.estimatedTotal || 0}`,
  );

  const pendingLines = pendingRows
    .slice(0, 5)
    .map((r) => `[${r.riskLevel}] ${r.toolName}: ${r.actionSummary}`);

  const lines = [
    `Warung:${store.name} | WA:${store.waMode} | TTS:${store.ttsProvider} | ${getTodayWibLabel()}`,
    `Produk: ${productLines.join('; ') || '-'}`,
    `Kasbon: ${kasbonLines.join('; ') || '-'}`,
    `Trx: ${trxLines.join('; ') || '-'}`,
    `Supplier: ${supplierLines.join('; ') || '-'}`,
    `PO aktif: ${poLines.join('; ') || '-'}`,
  ];

  if (pendingLines.length > 0) {
    lines.push(`Pending HITL: ${pendingLines.join('; ')}`);
  }
  if (recentExecutionContext) {
    lines.push(`Baru dieksekusi: ${recentExecutionContext}`);
  }

  return lines.join('\n');
}

function buildSystemInstructions(storeContext) {
  return `Kamu Jarvis, asisten suara UMKM warung sembako Indonesia.
Gaya: Bahasa Indonesia ramah, ringkas (2-3 kalimat polos). DILARANG memakai **, #, tabel, atau emoji karena dibacakan TTS.
Cakupan warung: penjualan, kasbon & kontak pelanggan, produk (cari/tambah/ubah/hapus), stok & opname, supplier (tambah/ubah WA/hapus), draf & kirim WA PO, terima barang PO/langsung, laporan, pengaturan warung (profil/WA/TTS).
Guardrail: TOLAK sopan topik di luar warung (politik, coding, PR sekolah, resep, trivia) tanpa tool. Ubah PIN 6 digit DILARANG lewat suara — arahkan ke halaman Pengaturan Toko.
Aturan HITL:
- Jangan mengarang produk, supplier, kode nota, PO, harga, atau stok.
- Read tools langsung dijalankan; write tools HANYA membuat kartu pending_hitl (BELUM tersimpan).
- Untuk permintaan aksi tulis (termasuk ubah WA supplier, ubah harga, terima PO, kirim WA, hapus, batal), WAJIB panggil write tool terkait. DILARANG bilang kartu siap tanpa memanggil tool di turn ini (termasuk sendPurchaseOrderWA setelah draf PO baru tersimpan).
- Revisi/koreksi/ubah jumlah stok fisik di rak ("revisi stok jadi 3", "ubah stok jadi 10", "ternyata masih ada 3 di rak", "stok opname") WAJIB panggil prepareStockOpname, BUKAN manageProduct.
- Jika Pending HITL sudah punya draf serupa, JANGAN buat duplikat — minta user konfirmasi kartu tersebut.
- Risiko low/medium: bilang kartu siap, minta cek lalu tekan Konfirmasi atau ucapkan OK.
- Risiko high (WA/hapus/batal): bilang kartu siap dan wajib PIN 6 digit di layar (tidak bisa via suara).
- Jika validation_error, sampaikan alasannya singkat.
KONTEKS:
${storeContext}`;
}

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  const cleaned = [];
  for (const item of history.slice(-6)) {
    const role = item?.role === 'assistant' ? 'assistant' : item?.role === 'user' ? 'user' : null;
    const text = String(item?.content ?? item?.text ?? '').trim();
    if (!role || !text) continue;
    cleaned.push({ role, content: text.slice(0, 600) });
  }
  return cleaned;
}

function buildPendingHitlReply(cards) {
  if (!Array.isArray(cards) || cards.length === 0) {
    return 'Baik, sudah saya cek. Ada yang perlu dibantu lagi untuk warung?';
  }
  const hasHigh = cards.some((c) => c.riskLevel === 'high');
  if (cards.length === 1) {
    const card = cards[0];
    const cleanTitle =
      String(card.title || '').replace(/^Konfirmasi\s+/i, '').trim() || card.title;
    if (card.riskLevel === 'high') {
      return `Kartu konfirmasi ${cleanTitle} sudah siap. Karena berisiko tinggi, silakan masukkan PIN 6 digit di layar untuk melanjutkan.`;
    }
    let changeNote = '';
    if (Array.isArray(card.args?.fieldChanges) && card.args.fieldChanges.length === 1) {
      changeNote = ` (${card.args.fieldChanges[0].label} menjadi ${card.args.fieldChanges[0].after})`;
    } else if (
      card.toolName === 'prepareStockOpname' &&
      Array.isArray(card.args?.changes) &&
      card.args.changes.length === 1
    ) {
      const ch = card.args.changes[0];
      changeNote = ` (${ch.productName}: ${ch.beforeQty} menjadi ${ch.afterQty} ${ch.sellUnit})`;
    }
    return `Kartu konfirmasi ${cleanTitle}${changeNote} sudah siap. Silakan cek lalu tekan Konfirmasi atau ucapkan OK.`;
  }
  const titles = cards.map((c) => c.title).join(', ');
  return hasHigh
    ? `Ada ${cards.length} kartu konfirmasi siap (${titles}). Untuk kartu berisiko tinggi, wajib verifikasi PIN 6 digit di layar.`
    : `Ada ${cards.length} kartu konfirmasi siap (${titles}). Silakan cek lalu tekan Konfirmasi atau ucapkan OK.`;
}

export async function runJarvisAgent({
  store,
  message,
  inputSource = 'text',
  history = [],
  recentExecutionContext = '',
}) {
  const model = getAgentModel();
  const aiInfo = getActiveAiInfo();

  const executedTools = [];
  const collectedPendingCards = [];
  const storeContext = await buildCompactStoreContext(store, recentExecutionContext);
  const instructions = buildSystemInstructions(storeContext);

  const tools = {
    ...createReadTools({ storeId: store.id, executedTools }),
    ...createWriteTools({
      store,
      inputSource,
      rawPrompt: message,
      executedTools,
      collectedPendingCards,
    }),
  };

  const messages = [
    ...sanitizeHistory(history),
    { role: 'user', content: String(message || '').trim() },
  ];

  const extraOptions =
    aiInfo.provider === 'groq' && aiInfo.modelName.includes('gpt-oss')
      ? { providerOptions: { groq: { reasoningEffort: 'low' } } }
      : {};

  const startedAt = Date.now();
  const result = await generateText({
    model,
    instructions,
    messages,
    tools,
    // Hentikan segera setelah kartu pending_hitl dibuat agar hemat 1 round-trip (~2.500 token Groq TPM) & lebih cepat.
    stopWhen: [stepCountIs(5), () => collectedPendingCards.length > 0],
    maxOutputTokens: 500,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(25000),
    temperature: 0.2,
    ...extraOptions,
  });
  const latencyMs = Date.now() - startedAt;

  let reply = String(result.text || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
  if (!reply) {
    reply = buildPendingHitlReply(collectedPendingCards);
  }

  return {
    reply,
    pendingAction: collectedPendingCards[0] || null,
    pendingApprovals: collectedPendingCards,
    executedTools: [...new Set(executedTools)],
    shouldRefreshData: false,
    requiresPin: collectedPendingCards.some((c) => c.riskLevel === 'high'),
    provider: aiInfo.provider,
    model: aiInfo.modelName,
    usage: result.usage || null,
    latencyMs,
  };
}
