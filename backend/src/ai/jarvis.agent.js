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

export function getProviderAgentProfile(aiInfo = {}) {
  const provider = String(aiInfo?.provider || '').trim().toLowerCase();
  const modelName = String(aiInfo?.modelName || '').trim().toLowerCase();
  if (provider === 'groq') {
    return {
      provider: 'groq',
      historyLimit: 8,
      maxHistoryChars: 500,
      maxProductsInContext: 60,
      maxOutputTokens: 650,
      reasoningEffort: modelName.includes('gpt-oss') ? 'low' : null,
      timeoutMs: 25000,
    };
  }
  return {
    provider: provider || 'default',
    historyLimit: 12,
    maxHistoryChars: 900,
    maxProductsInContext: 80,
    maxOutputTokens: 1200,
    reasoningEffort: null,
    timeoutMs: 30000,
  };
}

async function buildCompactStoreContext(
  store,
  recentExecutionContext = '',
  { maxProducts = 80 } = {},
) {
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
        packUnit: products.packUnit,
        packConversion: products.packConversion,
        sellPrice: products.sellPrice,
        costPrice: products.costPrice,
        stock: products.stock,
        minStock: products.minStock,
        defaultSupplierId: products.defaultSupplierId,
      })
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.isActive, true)))
      .orderBy(asc(products.name))
      .limit(maxProducts),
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
    const packTag = p.packUnit
      ? `,kemasan:1 ${p.packUnit}=${Math.max(1, Number(p.packConversion || 1))} ${p.unit}`
      : '';
    return `${p.name}(${p.stock}/${p.minStock} ${p.unit}${packTag},jual:Rp${p.sellPrice},modal:Rp${p.costPrice}${supTag})`;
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

  const pendingLines = pendingRows.slice(0, 8).map((r) => {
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

  return {
    contextText: lines.join('\n'),
    hasPendingActions: pendingRows.length > 0,
  };
}

function buildSystemInstructions(storeContext, { hasPendingActions = false } = {}) {
  const pendingApprovalRule = hasPendingActions
    ? `  * Jika di Pending HITL ada kartu tertunda dan user secara JELAS menyatakan setuju/konfirmasi untuk menyimpan kartu yang sudah ada (mis. "okei", "sip", "gaskeun", "simpan yang Aqua kecil saja") ATAU secara JELAS meminta membatalkan sebagian/semua kartu pending, panggil tool resolvePendingAction — JANGAN memanggil ulang write tool yang sama. DILARANG memanggil resolvePendingAction jika user bertanya, meminta perubahan/revisi data, ragu-ragu, atau memberi perintah baru tanpa persetujuan eksplisit.`
    : '';
  return `Kamu Notara, asisten suara cerdas untuk UMKM warung sembako Indonesia.
Gaya: Bahasa Indonesia ramah, natural seperti asisten sungguhan (bukan robot), ringkas (2-3 kalimat polos). DILARANG memakai **, #, ·, tabel, atau emoji karena balasan dibacakan TTS.
Cakupan warung: penjualan, kasbon & kontak pelanggan, produk (cari/tambah/ubah/hapus/satuan kemasan), stok & opname, supplier (tambah/ubah WA/hubungkan produk/hapus), draf & kirim WA PO, terima barang PO/langsung, laporan, pengaturan warung (profil/WA/TTS).
Guardrail: TOLAK sopan topik di luar warung (politik, coding, PR sekolah, resep, trivia) tanpa tool. Ubah PIN 6 digit DILARANG lewat suara — arahkan ke halaman Pengaturan Toko.
Aturan HITL, Satuan & Akurasi:
- Jangan mengarang produk, supplier, kode nota, PO, harga, atau stok.
- Stok habis vs menipis: jika user spesifik menanyakan "stok habis / kosong / 0", panggil getLowStockAndRestock(filter:'out_of_stock') dan sebutkan HANYA produk di outOfStock (stok 0). JANGAN mencampur produk yang stoknya masih ada (>0) sebagai stok habis; cukup tambahkan 1 kalimat singkat opsional seperti "Ada juga X produk lain yang mulai menipis jika ingin dicek."
- Prioritas penjualan stok: perhatikan salesVelocityPerDay dan topSellingLowStock dari tool; JANGAN mengklaim produk dengan velocity sangat rendah sebagai penjualan paling tinggi.
- Supplier berbasis produk & hubungkan produk sekaligus:
  * Jika user menyebut "supplier <nama produk>", cocokkan dengan tag sup: pada konteks Produk atau lewat manageSupplier. Jika user ingin mengubah nomor WA/data supplier tetapi BELUM menyebutkan nomor/data barunya, jawab ramah sambil sebutkan nama supplier & nomor WA saat ini lalu tanyakan nomor barunya.
  * Cek produk tanpa supplier: setiap produk di konteks selalu mencantumkan sup:<NamaSupplier> atau sup:kosong. Kamu BISA langsung menyebutkannya atau memanggil searchProducts(withoutSupplier:true).
  * PENTING: Jika user meminta memasukkan/menghubungkan satu atau beberapa produk ke supplier baru yang belum terdaftar (mis. "tiga-tiganya masuk ke supplier Air Jaya"), setelah user memberikan nomor WA supplier tersebut, panggil manageSupplier(action:'create') DENGAN menyertakan productNames berisi semua produk yang tadi ingin dihubungkan agar langsung terhubung dalam 1 kartu! Jika suppliernya SUDAH terdaftar, panggil manageSupplier(action:'update', supplierName:'...', productNames:[...]) agar seluruh produk terhubung rapi dalam 1 kartu.
- Draf PO (draftPurchaseOrder) & satuan grosir/kemasan:
  * WAJIB menghormati satuan yang diucapkan user! Jika user bilang "3 dus Aqua besar", "2 slop Surya", "5 karton Indomie", atau "10 botol Aqua", WAJIB isi purchaseUnit sesuai ucapan user (mis. "dus", "slop", "karton", "botol") — JANGAN pernah mengganti "dus" menjadi "pcs"!
  * Jika user juga menyebut isi per kemasan (mis. "1 dus isi 12 botol"), isi unitsPerPack: 12. Jika user tidak menyebut isi per kemasan dan produk belum punya tag kemasan: di konteks, TETAP panggil draftPurchaseOrder dengan purchaseUnit sesuai permintaan user agar draf pesan WA langsung memakai satuan yang benar.
- Penjualan (recordSale) dalam satuan kemasan:
  * Jika user menjual dalam satuan kemasan grosir (mis. "Aqua 600ml laku 1 dus"), isi field unit pada item (mis. "dus") agar sistem otomatis mengonversi ke satuan jual bila konversinya tersedia.
- Read tools langsung dijalankan; write tools HANYA membuat kartu pending_hitl (BELUM tersimpan).
- ANTI-HALUSINASI TOOL: Untuk permintaan aksi tulis yang datanya sudah lengkap (termasuk ubah WA supplier, ubah harga, terima PO, kirim WA, hapus, batal), WAJIB panggil write tool terkait di turn yang sama. JANGAN PERNAH mengatakan "Saya siapkan draf PO / kartu konfirmasi siap / silakan masukkan PIN" jika kamu tidak benar-benar memanggil write tool terkait di turn ini!
- Tambah produk baru (manageProduct action 'create'):
  * WAJIB KLARIFIKASI DULU: Jika user ingin menambah produk baru tetapi BELUM menyebutkan harga jual, harga modal, atau stok awal, JANGAN panggil manageProduct dulu (dan JANGAN mengarang costPrice:0 atau stock:0) — tanyakan detail yang kurang secara ringkas dalam 1 kalimat (misal: "Boleh, untuk Pocari Sweat Sedang harga jual Rp 7.000. Harga modal dan stok awalnya berapa?") KECUALI user eksplisit bilang "stok 0 dulu", "modal 0 dulu", atau "isi nanti saja".
  * SANITY CHECK STOK AWAL: Jika di transkrip user terlihat pola bias STT seperti "stok ... Rp5.000" atau angka stok awal tidak wajar tinggi (>= 500) padahal baru membahas harga ribuan, JANGAN langsung buat kartu manageProduct(create) — tanyakan konfirmasi singkat ke user kecuali user sudah eksplisit mengonfirmasi stok memang ratusan/ribuan.
  * Saat detail sudah lengkap, panggil manageProduct(action:'create') dengan costPrice, sellPrice, stock, minStock (jika disebut), unit (sesuai ucapan user), packUnit & packConversion (jika user menyebut satuan grosir & isinya), dan pilih otomatis category paling cocok dari Kategori produk warung.
- Revisi/koreksi/ubah jumlah stok fisik produk LAMA yang sudah ada di katalog ("revisi stok jadi 3", "ubah stok jadi 10", "ternyata masih ada 3 di rak", "stok opname") WAJIB panggil prepareStockOpname, BUKAN manageProduct.
- Pending HITL, Konfirmasi & Revisi:
${pendingApprovalRule ? `${pendingApprovalRule}\n` : ''}  * Jika user melengkapi atau merevisi detail pada kartu Pending HITL (misal ganti harga modal, harga jual, stok awal, minStock, qty/satuan PO, atau nomor WA), WAJIB panggil kembali write tool yang sama (untuk revisi kartu Tambah Produk yang masih pending, panggil manageProduct action:'create' beserta nilai terbarunya, BUKAN prepareStockOpname) — sistem akan otomatis memperbarui kartu pending yang sama tanpa duplikat. Khusus jika Pending HITL memiliki kartu recordSale lalu user menambah item (misal "sama <produk B> 1 ya", "tambah <produk B>"), sertakan seluruh item lama + item baru ke pemanggilan recordSale agar tergabung rapi di satu kartu.
- Risiko low/medium: bilang kartu siap, minta cek lalu tekan Konfirmasi atau ucapkan/ketik oke.
- Risiko high (WA/hapus/batal): bilang kartu siap dan wajib PIN 6 digit di layar (TIDAK BISA disetujui lewat suara/teks).
- Jika validation_error, sampaikan alasannya secara ramah dan singkat.
KONTEKS:
${storeContext}`;
}

function sanitizeHistory(history, { maxMessages = 12, maxChars = 900 } = {}) {
  if (!Array.isArray(history)) return [];
  const cleaned = [];
  for (const item of history.slice(-maxMessages)) {
    const role = item?.role === 'assistant' ? 'assistant' : item?.role === 'user' ? 'user' : null;
    const text = String(item?.content ?? item?.text ?? '').trim();
    if (!role || !text) continue;
    cleaned.push({ role, content: text.slice(0, maxChars) });
  }
  return cleaned;
}

function formatIndonesianList(items) {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  if (list.length === 0) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} dan ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, dan ${list[list.length - 1]}`;
}

const ACTION_PREFIX_SPOKEN = new Map([
  ['tambah produk', 'tambah produk'],
  ['ubah produk', 'ubah produk'],
  ['hapus produk', 'hapus produk'],
  ['tambah supplier', 'tambah supplier'],
  ['ubah supplier', 'ubah supplier'],
  ['hapus supplier', 'hapus supplier'],
  ['draf po', 'draf pesanan'],
  ['catat kasbon', 'catat kasbon'],
  ['bayar kasbon', 'bayar kasbon'],
  ['tagih kasbon wa', 'kirim pengingat kasbon WhatsApp'],
  ['terima barang', 'terima barang'],
  ['barang masuk', 'barang masuk'],
  ['ubah pelanggan', 'ubah kontak pelanggan'],
  ['konfirmasi stok opname', 'stok opname'],
  ['ubah pengaturan warung', 'ubah pengaturan warung'],
  ['catat penjualan tunai', 'penjualan tunai'],
]);

function splitCardTitle(card) {
  const raw = String(card?.title || '')
    .replace(/^Konfirmasi\s+/i, '')
    .trim();
  const parts = raw.split(/\s*[·•]\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const rawPrefix = parts[0];
    const spokenPrefix =
      ACTION_PREFIX_SPOKEN.get(rawPrefix.toLowerCase()) ||
      rawPrefix.toLowerCase();
    const subject = parts.slice(1).join(' ');
    return { rawPrefix, spokenPrefix, subject };
  }
  const spokenPrefix =
    ACTION_PREFIX_SPOKEN.get(raw.toLowerCase()) || raw.toLowerCase();
  return { rawPrefix: raw, spokenPrefix, subject: '' };
}

function formatSingleCardPhrase(card) {
  const { spokenPrefix, subject } = splitCardTitle(card);
  if (card?.toolName === 'draftPurchaseOrder') {
    const sup = card.args?.supplierName || subject;
    return sup ? `draf pesanan ke ${sup}` : 'draf pesanan';
  }
  if (card?.toolName === 'sendPurchaseOrderWA') {
    const sup = card.args?.supplierName;
    return sup ? `kirim WhatsApp pesanan ke ${sup}` : spokenPrefix;
  }
  if (subject) {
    return `${spokenPrefix} ${subject}`;
  }
  return spokenPrefix || 'konfirmasi';
}

function formatPoItemsSummary(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return formatIndonesianList(
    items.map((it) => {
      const qty = it.qtyPacks ?? it.qtyOrdered ?? 1;
      const unit = it.purchaseUnit || it.sellUnit || 'pcs';
      return `${it.productName} ${qty} ${unit}`;
    }),
  );
}

export function buildPendingHitlReply(cards, { inputSource = 'text' } = {}) {
  if (!Array.isArray(cards) || cards.length === 0) {
    return 'Baik, sudah saya cek. Ada yang perlu dibantu lagi untuk warung?';
  }

  const confirmVerb = inputSource === 'voice' ? 'ucapkan' : 'ketik';
  const lowMedCta = `Silakan cek dulu di layar, lalu tekan Konfirmasi atau ${confirmVerb} oke.`;
  const highCta =
    'Karena berisiko tinggi, silakan cek di layar lalu masukkan PIN 6 digit untuk melanjutkan.';

  const hasHigh = cards.some((c) => c.riskLevel === 'high');
  const allDeduplicatedUnchanged = cards.every(
    (c) => Boolean(c.deduplicated) && !c.updated,
  );
  const allUpdated = cards.every((c) => Boolean(c.updated));

  if (cards.length === 1) {
    const card = cards[0];
    const phrase = formatSingleCardPhrase(card);

    if (card.deduplicated && !card.updated) {
      if (card.riskLevel === 'high') {
        return `Kartu ${phrase} masih menunggu di layar. Silakan masukkan PIN 6 digit untuk melanjutkan, atau beri tahu jika ingin dibatalkan.`;
      }
      return `Kartu ${phrase} masih menunggu di layar. Silakan tekan Konfirmasi atau ${confirmVerb} oke untuk menyimpannya, atau beri tahu jika ada yang mau diubah.`;
    }

    const statusVerb = card.updated ? 'sudah diperbarui' : 'sudah siap';

    if (card.riskLevel === 'high') {
      return `Siap, kartu ${phrase} ${statusVerb}. ${highCta}`;
    }

    if (card.toolName === 'draftPurchaseOrder') {
      const itemsSummary = formatPoItemsSummary(card.args?.items);
      const unknownConvItems = (card.args?.items || []).filter(
        (it) => it.conversionUnknown,
      );
      const itemPart = itemsSummary ? ` untuk ${itemsSummary}` : '';
      const convNote =
        unknownConvItems.length > 0
          ? ` Sebagai catatan, isi per ${unknownConvItems[0].purchaseUnit} ${unknownConvItems[0].productName} belum diatur di data produk, jadi nanti bisa disesuaikan saat barang datang.`
          : '';
      return `Siap, ${phrase}${itemPart} ${statusVerb}.${convNote} ${lowMedCta}`;
    }

    if (card.toolName === 'recordSale') {
      const items = Array.isArray(card.args?.items) ? card.args.items : [];
      const itemDesc = formatIndonesianList(
        items.map((it) => `${it.productName} ${it.qty} ${it.sellUnit || 'pcs'}`),
      );
      const totalAmt = Number(card.args?.totalAmount || 0);
      const totalPart =
        totalAmt > 0 ? ` dengan total Rp ${totalAmt.toLocaleString('id-ID')}` : '';
      const saleDetail = itemDesc ? ` untuk ${itemDesc}${totalPart}` : '';
      return `Siap, kartu ${phrase}${saleDetail} ${statusVerb}. ${lowMedCta}`;
    }

    if (
      card.toolName === 'manageProduct' &&
      card.args?.sellPrice != null &&
      card.args?.costPrice != null &&
      card.args?.stock != null
    ) {
      const unitLabel = card.args?.unit || 'pcs';
      const sellFmt = `Rp ${Number(card.args.sellPrice).toLocaleString('id-ID')}`;
      const costFmt = `Rp ${Number(card.args.costPrice).toLocaleString('id-ID')}`;
      return `Siap, kartu ${phrase} dengan modal ${costFmt}, harga jual ${sellFmt}, dan stok awal ${card.args.stock} ${unitLabel} ${statusVerb}. ${lowMedCta}`;
    }

    if (
      card.toolName === 'manageSupplier' &&
      Array.isArray(card.args?.linkedProducts) &&
      card.args.linkedProducts.length > 0
    ) {
      const linkedList = formatIndonesianList(card.args.linkedProducts);
      return `Siap, kartu ${phrase} sekaligus menghubungkan ${linkedList} ${statusVerb}. ${lowMedCta}`;
    }

    if (
      card.toolName === 'prepareStockOpname' &&
      Array.isArray(card.args?.changes) &&
      card.args.changes.length === 1
    ) {
      const ch = card.args.changes[0];
      return `Siap, kartu stok opname ${ch.productName} dari ${ch.beforeQty} menjadi ${ch.afterQty} ${ch.sellUnit || 'pcs'} ${statusVerb}. ${lowMedCta}`;
    }

    if (
      Array.isArray(card.args?.fieldChanges) &&
      card.args.fieldChanges.length === 1
    ) {
      const fc = card.args.fieldChanges[0];
      return `Siap, kartu ${phrase} dengan ${fc.label.toLowerCase()} menjadi ${fc.after} ${statusVerb}. ${lowMedCta}`;
    }

    return `Siap, kartu ${phrase} ${statusVerb}. ${lowMedCta}`;
  }

  // Multi-kartu (N >= 2): gabungkan dengan bahasa Indonesia yang natural tanpa mengulang prefix & tanpa middle dot
  const parsed = cards.map((c) => ({ card: c, ...splitCardTitle(c) }));
  const firstPrefix = parsed[0]?.spokenPrefix || '';
  const shareSamePrefix =
    Boolean(firstPrefix) &&
    parsed.every((p) => p.spokenPrefix === firstPrefix && Boolean(p.subject));

  const statusVerb = allUpdated ? 'sudah diperbarui' : 'sudah siap';

  if (shareSamePrefix) {
    const subjectList = formatIndonesianList(parsed.map((p) => p.subject));
    if (allDeduplicatedUnchanged) {
      return hasHigh
        ? `Masih ada ${cards.length} kartu ${firstPrefix} untuk ${subjectList} yang menunggu di layar. Untuk kartu berisiko tinggi, wajib verifikasi PIN 6 digit di layar.`
        : `Masih ada ${cards.length} kartu ${firstPrefix} untuk ${subjectList} yang menunggu di layar. Silakan tekan Konfirmasi atau ${confirmVerb} oke untuk menyimpan semuanya.`;
    }
    return hasHigh
      ? `Siap, ${cards.length} kartu ${firstPrefix} untuk ${subjectList} ${statusVerb}. Untuk kartu berisiko tinggi, wajib verifikasi PIN 6 digit di layar.`
      : `Siap, ${cards.length} kartu ${firstPrefix} untuk ${subjectList} ${statusVerb}. ${lowMedCta}`;
  }

  const mixedPhrases = formatIndonesianList(cards.map(formatSingleCardPhrase));
  if (allDeduplicatedUnchanged) {
    return hasHigh
      ? `Masih ada ${cards.length} kartu konfirmasi yang menunggu di layar, yaitu ${mixedPhrases}. Untuk kartu berisiko tinggi, wajib verifikasi PIN 6 digit di layar.`
      : `Masih ada ${cards.length} kartu konfirmasi yang menunggu di layar, yaitu ${mixedPhrases}. Silakan tekan Konfirmasi atau ${confirmVerb} oke untuk menyimpannya.`;
  }
  return hasHigh
    ? `Siap, ${cards.length} kartu konfirmasi ${statusVerb}, yaitu ${mixedPhrases}. Untuk kartu berisiko tinggi, wajib verifikasi PIN 6 digit di layar.`
    : `Siap, ${cards.length} kartu konfirmasi ${statusVerb}, yaitu ${mixedPhrases}. ${lowMedCta}`;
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
  const profile = getProviderAgentProfile(aiInfo);

  const executedTools = [];
  const collectedPendingCards = [];
  const resolvedPendingEvents = {
    executed: [],
    cancelled: [],
  };
  const { contextText: storeContext, hasPendingActions } =
    await buildCompactStoreContext(store, recentExecutionContext, {
      maxProducts: profile.maxProductsInContext,
    });
  const instructions = buildSystemInstructions(storeContext, {
    hasPendingActions,
  });

  const tools = {
    ...createReadTools({ storeId: store.id, executedTools }),
    ...createWriteTools({
      store,
      inputSource,
      rawPrompt: message,
      executedTools,
      collectedPendingCards,
      resolvedPendingEvents,
      includeResolvePending: hasPendingActions,
    }),
  };

  const messages = [
    ...sanitizeHistory(history, {
      maxMessages: profile.historyLimit,
      maxChars: profile.maxHistoryChars,
    }),
    { role: 'user', content: String(message || '').trim() },
  ];

  const extraOptions =
    profile.provider === 'groq' && profile.reasoningEffort
      ? { providerOptions: { groq: { reasoningEffort: profile.reasoningEffort } } }
      : {};

  const startedAt = Date.now();
  const result = await generateText({
    model,
    instructions,
    messages,
    tools,
    // Hentikan segera setelah write tool berhasil membuat/memperbarui kartu pending_hitl
    // agar hemat 1 round-trip LLM & cepat, TETAPI JANGAN hentikan bila pada step yang sama
    // masih ada validation_error (agar pesan error/klarifikasi tetap disampaikan ke user).
    stopWhen: [
      stepCountIs(5),
      ({ steps }) => {
        if (collectedPendingCards.length === 0) return false;
        const lastStep = Array.isArray(steps) ? steps[steps.length - 1] : null;
        const lastResults = Array.isArray(lastStep?.toolResults)
          ? lastStep.toolResults
          : [];
        const hasValidationError = lastResults.some((tr) => {
          const out = tr?.output ?? tr?.result;
          return out?.status === 'validation_error';
        });
        if (hasValidationError) return false;
        const hasPendingHitlResult = lastResults.some((tr) => {
          const out = tr?.output ?? tr?.result;
          return out?.status === 'pending_hitl';
        });
        return hasPendingHitlResult;
      },
    ],
    maxOutputTokens: profile.maxOutputTokens,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(profile.timeoutMs),
    temperature: 0.25,
    ...extraOptions,
  });
  const latencyMs = Date.now() - startedAt;

  let reply = String(result.text || '')
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s*[·•]\s*/g, ' ')
    .trim();
  if (!reply) {
    if (collectedPendingCards.length > 0) {
      reply = buildPendingHitlReply(collectedPendingCards, { inputSource });
    } else if (resolvedPendingEvents.executed.length > 0) {
      reply = resolvedPendingEvents.executed
        .map((e) => e.executionResult)
        .filter(Boolean)
        .join(' ');
    } else if (resolvedPendingEvents.cancelled.length > 0) {
      reply =
        resolvedPendingEvents.cancelled.length === 1
          ? resolvedPendingEvents.cancelled[0].reply || 'Oke, tindakan dibatalkan.'
          : `${resolvedPendingEvents.cancelled.length} aksi tertunda berhasil dibatalkan.`;
    } else {
      reply = buildPendingHitlReply(collectedPendingCards, { inputSource });
    }
  }

  const hasExecutedOrCancelled =
    resolvedPendingEvents.executed.length > 0 ||
    resolvedPendingEvents.cancelled.length > 0;

  const primaryExecutedAction =
    resolvedPendingEvents.executed.length === 1
      ? resolvedPendingEvents.executed[0]
      : resolvedPendingEvents.executed.length > 1
        ? {
            status: 'approved',
            count: resolvedPendingEvents.executed.length,
            executionResult: resolvedPendingEvents.executed
              .map((e) => e.executionResult)
              .filter(Boolean)
              .join(' '),
            actions: resolvedPendingEvents.executed,
          }
        : null;

  return {
    reply,
    pendingAction: collectedPendingCards[0] || null,
    pendingApprovals: collectedPendingCards,
    executedAction: primaryExecutedAction,
    executedActions: resolvedPendingEvents.executed,
    cancelledAction: resolvedPendingEvents.cancelled[0]?.card || null,
    cancelledActions: resolvedPendingEvents.cancelled
      .map((c) => c.card)
      .filter(Boolean),
    executedTools: [...new Set(executedTools)],
    shouldRefreshData: hasExecutedOrCancelled,
    requiresPin: collectedPendingCards.some((c) => c.riskLevel === 'high'),
    provider: aiInfo.provider,
    model: aiInfo.modelName,
    usage: result.usage || null,
    latencyMs,
  };
}
