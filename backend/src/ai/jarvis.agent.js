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
        category: products.category,
        unit: products.unit,
        sellPrice: products.sellPrice,
        stock: products.stock,
        minStock: products.minStock,
        defaultSupplierId: products.defaultSupplierId,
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
      .orderBy(asc(suppliers.name)),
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

  const activeSuppliers = supplierRows.filter(isActiveRealSupplier);
  const supplierById = new Map(activeSuppliers.map((s) => [s.id, s.name]));

  const productLines = productRows.map((p) => {
    const supName = p.defaultSupplierId ? supplierById.get(p.defaultSupplierId) : '';
    const supTag = supName ? `,sup:${supName}` : ',sup:kosong';
    return `${p.name}(${p.stock}/${p.minStock} ${p.unit},Rp${p.sellPrice}${supTag})`;
  });

  const kasbonLines = (kasbonData.customers || []).slice(0, 15).map((c) => {
    const tag = c.isOverdue ? `telat ${c.overdueDays}h` : `${c.ageDays}h`;
    return `${c.name} Rp${c.remainingBalance}(${tag})`;
  });

  const trxLines = recentTrxRows.slice(0, 3).map((t) => {
    const itemDesc = (itemsByTrx.get(t.id) || []).join(',') || t.notes || '-';
    return `${t.transactionCode} ${t.paymentMethod}/${t.status} Rp${t.totalAmount} [${itemDesc}]`;
  });

  const supplierLines = activeSuppliers.slice(0, 40).map((s) => {
    const sectors = Array.isArray(s.specialtyCategories) && s.specialtyCategories.length > 0
      ? s.specialtyCategories.join('/')
      : '-';
    return `${s.name}(${s.whatsappNumber},${sectors})`;
  });

  const poLines = activePoRows.map(
    (po) => `${po.poCode}[${po.status}] ${supplierById.get(po.supplierId) || '-'} Rp${po.estimatedTotal || 0}`,
  );

  const categoryList = [
    ...new Set([
      'Air Mineral',
      'Minuman Kemasan',
      'Makanan Ringan',
      'Sembako',
      'Rokok',
      'Lainnya',
      ...productRows.map((p) => p.category).filter(Boolean),
    ]),
  ];

  const pendingLines = pendingRows.slice(0, 5).map((r) => {
    const payload =
      r.actionPayload && typeof r.actionPayload === 'object'
        ? r.actionPayload
        : {};
    const actionTag = payload.action ? `(${payload.action})` : '';
    const fieldChanges = Array.isArray(payload.cardArgs?.fieldChanges)
      ? payload.cardArgs.fieldChanges
      : [];
    let detail = '';
    if (fieldChanges.length > 0) {
      detail = ` [${fieldChanges.map((f) => `${f.label}:${f.after}`).join(', ')}]`;
    } else if (
      Array.isArray(payload.cardArgs?.items) &&
      payload.cardArgs.items.length > 0
    ) {
      const itemText = payload.cardArgs.items
        .map((it) =>
          it.qtyPacks != null
            ? `${it.productName} ${it.qtyPacks} ${it.purchaseUnit || 'pack'}`
            : `${it.productName} ${it.qty} ${it.sellUnit || 'pcs'}`,
        )
        .join(', ');
      detail = ` [${itemText}]`;
    }
    return `[${r.riskLevel}] ${r.toolName}${actionTag}: ${r.actionSummary}${detail}`;
  });

  const lines = [
    `Warung:${store.name} | WA:${store.waMode} | TTS:${store.ttsProvider} | ${getTodayWibLabel()}`,
    `Kategori produk: ${categoryList.join(', ')}`,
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
  return `Kamu Notara, asisten suara UMKM warung sembako Indonesia.
Gaya: Bahasa Indonesia ramah, ringkas (2-3 kalimat polos). DILARANG memakai **, #, tabel, atau emoji karena dibacakan TTS.
Cakupan warung: penjualan, kasbon & kontak pelanggan, produk (cari/tambah/ubah/hapus), stok & opname, supplier (tambah/ubah WA/hapus), draf & kirim WA PO, terima barang PO/langsung, laporan, pengaturan warung (profil/WA/TTS).
Guardrail: TOLAK sopan topik di luar warung (politik, coding, PR sekolah, resep, trivia) tanpa tool. Ubah PIN 6 digit DILARANG lewat suara — arahkan ke halaman Pengaturan Toko.
Aturan HITL & Akurasi:
- Jangan mengarang produk, supplier, kode nota, PO, harga, atau stok.
- Stok habis vs menipis: jika user spesifik menanyakan "stok habis / kosong / 0", panggil getLowStockAndRestock(filter:'out_of_stock') dan sebutkan HANYA produk di outOfStock (stok 0). JANGAN mencampur produk yang stoknya masih ada (>0) sebagai stok habis; cukup tambahkan 1 kalimat singkat opsional seperti "Ada juga X produk lain yang mulai menipis jika ingin dicek."
- Prioritas penjualan stok: perhatikan salesVelocityPerDay dan topSellingLowStock dari tool; JANGAN mengklaim produk dengan velocity sangat rendah sebagai penjualan paling tinggi.
- Supplier berbasis produk: jika user menyebut "supplier <nama produk>" (misal "supplier teh pucuk"), cocokkan dengan kolom sup: pada konteks Produk atau lewat manageSupplier. Jika user ingin mengubah nomor WA/data supplier tetapi BELUM menyebutkan nomor/data barunya, jawab ramah sambil sebutkan nama supplier yang ditemukan dan nomor WA saat ini lalu tanyakan nomor barunya (jangan tolak "supplier tidak ditemukan").
- Cek produk tanpa supplier: setiap produk di konteks selalu mencantumkan sup:<NamaSupplier> atau sup:kosong. Kamu BISA langsung mengecek dan menyebutkan produk yang belum memiliki supplier dari tag sup:kosong atau memanggil searchProducts(withoutSupplier:true). Jangan pernah mengaku sistem belum menampilkan info supplier produk.
- Read tools langsung dijalankan; write tools HANYA membuat kartu pending_hitl (BELUM tersimpan).
- ANTI-HALUSINASI TOOL: Untuk permintaan aksi tulis yang datanya sudah lengkap (termasuk ubah WA supplier, ubah harga, terima PO, kirim WA, hapus, batal), WAJIB panggil write tool terkait di turn yang sama. JANGAN PERNAH mengatakan "Saya siapkan draf PO / kartu konfirmasi siap / silakan masukkan PIN" jika kamu tidak benar-benar memanggil write tool terkait di turn ini!
- Tambah produk baru (manageProduct action 'create'):
  * WAJIB KLARIFIKASI DULU: Jika user ingin menambah produk baru tetapi BELUM menyebutkan harga jual, harga modal, atau stok awal, JANGAN panggil manageProduct dulu (dan JANGAN mengarang costPrice:0 atau stock:0) — tanyakan detail yang kurang secara ringkas dalam 1 kalimat (misal: "Boleh, untuk Pocari Sweat Sedang harga jual Rp 7.000. Harga modal dan stok awalnya berapa?") KECUALI user eksplisit bilang "stok 0 dulu", "modal 0 dulu", atau "isi nanti saja".
  * SANITY CHECK STOK AWAL: Jika di transkrip user terlihat pola bias STT seperti "stok ... Rp5.000" atau angka stok awal tidak wajar tinggi (>= 500) padahal baru membahas harga ribuan, JANGAN langsung buat kartu manageProduct(create) — tanyakan konfirmasi singkat ke user (misal: "Maksudnya stok awal 5, 7, dan 10 pcs ya, bukan ribuan?") kecuali user sudah eksplisit mengonfirmasi stok memang ratusan/ribuan.
  * Saat detail sudah lengkap, panggil manageProduct(action:'create') dengan mengisi costPrice, sellPrice, stock (stok awal), minStock (jika disebut), unit (sesuai ucapan user, misal pcs/botol/bungkus), dan pilih otomatis category yang paling cocok dari Kategori produk warung (misal "Minuman Kemasan" untuk Pocari Sweat, bukan selalu "Lainnya").
- Revisi/koreksi/ubah jumlah stok fisik produk LAMA yang sudah ada di katalog ("revisi stok jadi 3", "ubah stok jadi 10", "ternyata masih ada 3 di rak", "stok opname") WAJIB panggil prepareStockOpname, BUKAN manageProduct.
- Pending HITL & Revisi: Jika Pending HITL sudah punya kartu serupa DAN user hanya mengulang tanpa perubahan data, minta user konfirmasi kartu tersebut. TETAPI jika user melengkapi atau merevisi detail pada kartu Pending HITL (misal ganti harga modal, harga jual, stok awal, batas aman/minStock, qty PO, atau nomor WA), WAJIB panggil kembali write tool yang sama (untuk revisi kartu Tambah Produk yang masih pending, panggil manageProduct dengan action:'create' beserta nilai terbarunya, BUKAN prepareStockOpname) — sistem akan otomatis memperbarui kartu pending yang sama tanpa duplikat. Khusus jika Pending HITL memiliki kartu recordSale lalu user menambah item (misal "sama <produk B> 1 ya", "tambah <produk B>"), WAJIB sertakan seluruh item lama dari Pending HITL + item baru ke pemanggilan recordSale agar totalnya tergabung rapi di satu kartu.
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
    const statusVerb = card.updated ? 'sudah diperbarui' : 'sudah siap';
    if (card.riskLevel === 'high') {
      return `Kartu konfirmasi ${cleanTitle} ${statusVerb}. Karena berisiko tinggi, silakan masukkan PIN 6 digit di layar untuk melanjutkan.`;
    }
    let changeNote = '';
    if (card.toolName === 'recordSale' && card.description) {
      const cleanDesc = String(card.description).replace(/\s*·\s*/g, ', ').trim();
      changeNote = ` (${cleanDesc})`;
    } else if (
      card.toolName === 'manageProduct' &&
      card.args?.sellPrice != null &&
      card.args?.costPrice != null &&
      card.args?.stock != null
    ) {
      const unitLabel = card.args?.unit || 'pcs';
      const sellFmt = `Rp ${Number(card.args.sellPrice).toLocaleString('id-ID')}`;
      const costFmt = `Rp ${Number(card.args.costPrice).toLocaleString('id-ID')}`;
      changeNote = ` (modal ${costFmt}, jual ${sellFmt}, stok awal ${card.args.stock} ${unitLabel})`;
    } else if (Array.isArray(card.args?.fieldChanges) && card.args.fieldChanges.length === 1) {
      changeNote = ` (${card.args.fieldChanges[0].label} menjadi ${card.args.fieldChanges[0].after})`;
    } else if (
      card.toolName === 'prepareStockOpname' &&
      Array.isArray(card.args?.changes) &&
      card.args.changes.length === 1
    ) {
      const ch = card.args.changes[0];
      changeNote = ` (${ch.productName}: ${ch.beforeQty} menjadi ${ch.afterQty} ${ch.sellUnit})`;
    }
    return `Kartu konfirmasi ${cleanTitle}${changeNote} ${statusVerb}. Silakan cek lalu tekan Konfirmasi atau ucapkan OK.`;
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
    .replace(/[\u00A0\u202F]/g, ' ')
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
