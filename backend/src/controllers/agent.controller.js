import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { runJarvisAgent } from '../ai/jarvis.agent.js';
import {
  claimPendingAction,
  executePendingAction,
  expirePendingAction,
  getPendingActionById,
  rejectPendingAction,
  throwConflictForUnclaimedAction,
} from '../ai/tools/executor.js';
import {
  listPendingActionRows,
  listPendingActions,
  serializeHitlCard,
} from '../ai/tools/hitl-card.js';
import { createSendPurchaseOrderWaPendingAction } from '../ai/tools/write.tools.js';
import { createHttpError } from '../utils/serializers.js';
import { normalizeTextForIndonesianTTS } from '../utils/tts-normalizer.js';

function withSpokenText(payload) {
  const source = payload?.reply || payload?.executionResult || '';
  return {
    ...payload,
    spokenText: source ? normalizeTextForIndonesianTTS(source) : '',
  };
}

const STRONG_APPROVAL_WORDS = new Set([
  'ok',
  'oke',
  'okei',
  'okey',
  'okay',
  'okeh',
  'okie',
  'oki',
  'okesip',
  'oksip',
  'okelah',
  'oklah',
  'okein',
  'siap',
  'setuju',
  'setujui',
  'disetujui',
  'konfirmasi',
  'confirm',
  'approve',
  'boleh',
  'bolehlah',
  'gas',
  'gaskeun',
  'gaskan',
  'cus',
  'cuss',
  'acc',
  'eksekusi',
  'dieksekusi',
  'yaudah',
  'yodah',
  'ywdh',
  'yudh',
  'yasudah',
  'beres',
  'mantap',
  'mantul',
  'yoi',
  'yap',
  'yaps',
  'yup',
  'yups',
  'yep',
  'yeps',
  'hooh',
  'iyap',
  'iyaps',
  'iyes',
  'baik',
  'baiklah',
  'deal',
  'fix',
  'fiks',
  'sah',
  'cucok',
  'proses',
  'diproses',
  'jalankan',
  'dijalankan',
  'laksanakan',
  'lakukan',
  'lanjutin',
]);

// Kata kasual yang juga merupakan nama satuan barang di warung (mis. "bungkus").
// HANYA sah sebagai persetujuan murni jika kalimat tanpa angka/nama produk dan TIDAK boleh memicu approve_and_chain.
const PURE_ONLY_APPROVAL_WORDS = new Set(['bungkus']);

// Kata perintah eksekusi langsung untuk kartu pending tanpa wajib didahului "ok"/"oke"
const DIRECT_EXECUTION_WORDS = new Set([
  'simpan',
  'simpen',
  'disimpan',
  'disimpen',
  'konfirmasi',
  'confirm',
  'setuju',
  'setujui',
  'disetujui',
  'acc',
  'approve',
  'eksekusi',
  'dieksekusi',
]);

// Numeral kolektif di depan objek ("ketiga kartu", "ketiga Aqua...") — BUKAN ordinal di belakang ("kartu ketiga")
const COLLECTIVE_NUMERAL_WORDS = new Set([
  'kedua',
  'ketiga',
  'keempat',
  'kelima',
  'keenam',
  'ketujuh',
  'kedelapan',
  'kesembilan',
  'kesepuluh',
]);

// Kata ambigu yang sah sebagai persetujuan murni (saat berdiri sendiri, mis. "lanjut", "sip", "ya"),
// namun jika diikuti perintah baru (mis. "lanjut buat po restock rokok surya 16 nya")
// TIDAK boleh otomatis mengeksekusi kartu pending lama sebagai approve_and_chain.
const AMBIGUOUS_CONTINUATION_WORDS = new Set([
  'lanjut',
  'lanjutkan',
  'sip',
]);

// Kata kerja simpan/catat kasual: sah sebagai konfirmasi murni (termasuk pengulangan & kombinasi),
// tetapi jika berdiri sendiri di awal perintah panjang tanpa koma/konektor (mis. "catat penjualan aqua 2")
// tidak memicu approve_and_chain.
const SAVE_APPROVAL_WORDS = new Set([
  'simpan',
  'simpen',
  'disimpan',
  'disimpen',
  'catat',
  'catet',
  'dicatat',
  'dicatet',
]);

const SOFT_APPROVAL_WORDS = new Set([
  'ya',
  'iya',
  'yaa',
  'iyaa',
  'yes',
  'yo',
  'heeh',
  'heem',
]);

// Kata validasi natural saat user meninjau kartu pending ("sudah sesuai", "udah benar", "udah pas")
const VALIDATION_WORDS = new Set([
  'sesuai',
  'benar',
  'bener',
  'betul',
  'pas',
  'cocok',
  'tepat',
  'aman',
  'valid',
  'lengkap',
  'bagus',
]);

// Kata kuantitas/keseluruhan untuk persetujuan atau penolakan batch
const BATCH_QUANTIFIER_WORDS = new Set([
  'semua',
  'semuanya',
  'all',
  'seluruh',
  'seluruhnya',
  'sekaligus',
  'bareng',
  'barengan',
  'bersamaan',
  'keduanya',
  'ketiganya',
  'keempatnya',
  'kelimanya',
  'keenamnya',
  'ketujuhnya',
  'kedelapannya',
  'kesembilannya',
  'kesepuluhnya',
  'duanya',
  'tiganya',
  'empatnya',
  'limanya',
  'enamnya',
]);

// Kata rujukan kartu/objek pending dalam frasa konfirmasi atau penolakan murni
const PENDING_REF_WORDS = new Set([
  'kartu',
  'kartunya',
  'aksi',
  'aksinya',
  'usulan',
  'usulannya',
  'data',
  'datanya',
  'produk',
  'produknya',
  'barang',
  'barangnya',
  'varian',
  'variannya',
  'item',
  'itemnya',
  'pesanan',
  'pesanannya',
  'draf',
  'draft',
  'drafnya',
  'draftnya',
  'po',
  'ponya',
  'supplier',
  'suppliernya',
  'penjualan',
  'penjualannya',
  'transaksi',
  'transaksinya',
  'kasbon',
  'kasbonnya',
  'opname',
  'opnamenya',
  'itu',
  'ini',
  'tadi',
  'tersebut',
]);

const FRESH_COMMAND_STARTERS = new Set([
  'buat',
  'buatkan',
  'bikinin',
  'bikin',
  'pesan',
  'pesankan',
  'order',
  'restock',
  'tambah',
  'tambahkan',
  'catat',
  'catet',
  'cek',
  'lihat',
  'ubah',
  'ganti',
  'hapus',
  'revisi',
  'opname',
  'terima',
  'laporan',
  'stok',
  'kasbon',
]);

const APPROVAL_FILLER_WORDS = new Set([
  'deh',
  'dong',
  'aja',
  'saja',
  'nih',
  'tuh',
  'lah',
  'yah',
  'kan',
  'banget',
  'sangat',
  'sekali',
  'banyak',
  'udah',
  'sudah',
  'dah',
  'telah',
  'yaudah',
  'kok',
  'sih',
  'dulu',
  'sekarang',
  'tolong',
  'mohon',
  'silakan',
  'silahkan',
  'monggo',
  'yuk',
  'ayo',
  'ayok',
  'plis',
  'please',
  'ditunggu',
  'cepet',
  'cepat',
  'cepetan',
  'cepatan',
  'cepetin',
  'cepatin',
  'buruan',
  'gercep',
  'segera',
  'satset',
  'lekas',
  'keren',
  'hebat',
  'cakep',
  'jos',
  'joss',
  'notara',
  'tara',
  'jarvis',
  'vis',
  'bos',
  'boss',
  'bosku',
  'bro',
  'bre',
  'cuy',
  'coy',
  'gan',
  'sob',
  'lur',
  'rek',
  'kak',
  'bang',
  'mas',
  'mba',
  'mbak',
  'pak',
  'bu',
  'om',
  'tante',
  'dek',
  'adek',
  'kang',
  'teh',
  'bung',
  'sis',
  'sist',
  'min',
  'terima',
  'kasih',
  'makasih',
  'makasi',
  'trims',
  'thanks',
  'tq',
  'matur',
  'nuwun',
]);

// Kata kerja aksi atau kata benda domain warung yang menandakan sisa kalimat
// benar-benar merupakan perintah lanjutan baru (bukan sekadar basa-basi / dorongan setelah "oke").
const CHAIN_ACTIONABLE_KEYWORDS = new Set([
  'buat',
  'buatkan',
  'bikinin',
  'bikin',
  'siapkan',
  'siapin',
  'susun',
  'susunkan',
  'pesan',
  'pesankan',
  'pesen',
  'pesenin',
  'order',
  'restock',
  'kulak',
  'kulakan',
  'tambah',
  'tambahkan',
  'tambahin',
  'nambah',
  'nambahin',
  'masukkan',
  'masukin',
  'catat',
  'catet',
  'catatkan',
  'catetin',
  'rekap',
  'cek',
  'check',
  'lihat',
  'liat',
  'tampilkan',
  'cari',
  'carikan',
  'hitung',
  'hitungkan',
  'info',
  'tanya',
  'ubah',
  'ganti',
  'edit',
  'revisi',
  'koreksi',
  'update',
  'perbarui',
  'atur',
  'setting',
  'set',
  'hapus',
  'buang',
  'nonaktifkan',
  'matikan',
  'aktifkan',
  'nyalakan',
  'batal',
  'batalkan',
  'batalin',
  'cancel',
  'terima',
  'masuk',
  'datang',
  'sampai',
  'opname',
  'kirim',
  'kirimkan',
  'kirimin',
  'send',
  'chat',
  'hubungi',
  'wa',
  'whatsapp',
  'tagih',
  'tagihkan',
  'ingatkan',
  'ingetin',
  'reminder',
  'bayar',
  'lunasi',
  'lunas',
  'cicil',
  'cicilan',
  'pelunasan',
  'jual',
  'laku',
  'terjual',
  'beli',
  'belanja',
  'ambil',
  'hubungkan',
  'sambungkan',
  'kaitkan',
  'pindah',
  'pindahkan',
  'po',
  'draf',
  'draft',
  'pesanan',
  'supplier',
  'suplier',
  'agen',
  'distributor',
  'produk',
  'barang',
  'item',
  'katalog',
  'harga',
  'modal',
  'stok',
  'stock',
  'kasbon',
  'utang',
  'hutang',
  'ngutang',
  'piutang',
  'pelanggan',
  'customer',
  'transaksi',
  'nota',
  'trx',
  'penjualan',
  'tunai',
  'cash',
  'laporan',
  'omzet',
  'omset',
  'untung',
  'laba',
  'profit',
  'margin',
  'dashboard',
  'ringkasan',
  'pengaturan',
  'profil',
  'warung',
  'toko',
  'alamat',
  'nomor',
  'nomer',
  'hp',
  'telepon',
  'telpon',
  'kontak',
  'tts',
  'suara',
  'sandbox',
  'pin',
  'terlaris',
  'menipis',
  'habis',
  'kosong',
  'jatuh',
  'tempo',
  'telat',
]);

function hasActionableFollowUpIntent(followUpMessage) {
  const norm = normalizeConfirmationPhrase(followUpMessage);
  if (!norm) return false;
  if (/\d/.test(norm)) return true;
  const toks = norm.split(' ').filter(Boolean);
  return toks.some((t) => CHAIN_ACTIONABLE_KEYWORDS.has(t));
}

// Konektor yang aman berada di dalam kalimat persetujuan/penolakan murni
// (mis. "ok semuanya sudah sesuai, langsung simpan semua"), tanpa mengubah CHAIN_CONNECTORS
const INLINE_APPROVAL_CONNECTORS = new Set([
  'langsung',
  'dan',
  'terus',
  'trus',
  'lalu',
  'sekalian',
]);

const REJECT_PHRASES = new Set([
  'batal',
  'batalkan',
  'batalin',
  'batal aja',
  'batalkan aja',
  'batalin aja',
  'jangan',
  'jgn',
  'tidak',
  'tdk',
  'enggak',
  'engga',
  'nggak',
  'ngga',
  'gak',
  'ga',
  'gk',
  'ndak',
  'tolak',
  'cancel',
  'cansel',
  'kancel',
  'cancel aja',
  'stop',
  'skip',
  'skip aja',
  'skip dulu',
  'urung',
  'urungkan',
  'gajadi',
  'gakjadi',
  'gausah',
  'nope',
  'no',
  'jangan jadi',
  'tidak jadi',
  'ga jadi',
  'gak jadi',
  'gk jadi',
  'ngga jadi',
  'nggak jadi',
  'enggak jadi',
  'engga jadi',
  'ndak jadi',
  'jangan dulu',
  'nanti dulu',
  'tidak usah',
  'ga usah',
  'gak usah',
  'gk usah',
  'ngga usah',
  'nggak usah',
  'enggak usah',
  'engga usah',
  'ndak usah',
  'ga perlu',
  'gak perlu',
  'gk perlu',
  'tidak perlu',
  'tidak setuju',
  'ga setuju',
  'gak setuju',
  'gk setuju',
  'nggak setuju',
  'ngga setuju',
  'gak oke',
  'ga oke',
  'gk oke',
  'tidak oke',
  'nggak oke',
]);

const REJECT_SINGLE_TOKENS = new Set([
  'batal',
  'batalkan',
  'batalin',
  'jangan',
  'jgn',
  'jngn',
  'tidak',
  'tdk',
  'enggak',
  'engga',
  'nggak',
  'ngga',
  'nga',
  'ngak',
  'gak',
  'ga',
  'gk',
  'tak',
  'ndak',
  'tolak',
  'cancel',
  'cansel',
  'kancel',
  'skip',
  'urung',
  'urungkan',
  'gajadi',
  'gakjadi',
  'gausah',
  'nope',
  'no',
]);

const REJECT_MODIFIER_WORDS = new Set([
  'jadi',
  'usah',
  'perlu',
  'simpan',
  'simpen',
  'catat',
  'catet',
  'disimpan',
  'disimpen',
  'dicatat',
  'dicatet',
  'dieksekusi',
  'diproses',
  'dijalankan',
  'setuju',
  'oke',
  'ok',
]);

const QUESTION_WORDS = new Set([
  'apa',
  'apakah',
  'berapa',
  'gimana',
  'bagaimana',
  'kenapa',
  'mengapa',
  'mana',
  'siapa',
  'kapan',
]);

const CONTRAST_HESITATION_WORDS = new Set([
  'tapi',
  'tetapi',
  'namun',
  'kecuali',
  'bukan',
  'bukannya',
  'melainkan',
  'belum',
  'kurang',
  'salah',
  'keliru',
]);

// Guard ketat agar kalimat revisi, penolakan, atau perintah baru tidak diklasifikasikan sebagai approve langsung
const DIRECT_APPROVAL_BLOCK_WORDS = new Set([
  'tapi',
  'tetapi',
  'namun',
  'kecuali',
  'bukan',
  'bukannya',
  'melainkan',
  'ganti',
  'ubah',
  'revisi',
  'edit',
  'koreksi',
  'hapus',
  'batal',
  'batalkan',
  'batalin',
  'jangan',
  'tidak',
  'enggak',
  'nggak',
  'gak',
  'ga',
  'tolak',
  'cancel',
  'gajadi',
  'tambah',
  'tambahkan',
  'buat',
  'buatkan',
  'bikinin',
  'bikin',
  'pesan',
  'pesankan',
  'order',
  'kirim',
  'kirimkan',
  'cek',
  'lihat',
  'baru',
  'harga',
  'modal',
  'stok',
  'qty',
  'jumlah',
  'jadi',
  'menjadi',
  'rp',
  'rupiah',
  'laku',
  'terjual',
  'beli',
  'nomor',
  'pin',
]);

const CARD_SUBJECT_STOPWORDS = new Set([
  'tambah',
  'ubah',
  'hapus',
  'catat',
  'bayar',
  'kirim',
  'draf',
  'terima',
  'batalkan',
  'koreksi',
  'produk',
  'supplier',
  'pelanggan',
  'penjualan',
  'tunai',
  'kasbon',
  'pesanan',
  'po',
  'wa',
  'whatsapp',
  'stok',
  'opname',
  'barang',
  'pengaturan',
  'warung',
  'toko',
  'konfirmasi',
  'kartu',
  'aksi',
  'dan',
  'atau',
  'yang',
  'untuk',
  'ke',
  'di',
  'dari',
  'dengan',
  'sebesar',
  'rp',
  'pcs',
  'botol',
  'bungkus',
  'dus',
  'pouch',
  'kg',
  'pasang',
  'slop',
  'renceng',
]);

const HESITATION_STARTERS = new Set([
  'tapi',
  'tetapi',
  'namun',
  'kecuali',
  'tunggu',
  'bentar',
  'sebentar',
  'belum',
]);

const CHAIN_CONNECTORS = new Set([
  'terus',
  'trus',
  'lalu',
  'dan',
  'kemudian',
  'sekalian',
  'langsung',
  'habis',
  'setelah',
]);

const chatBodySchema = z.object({
  message: z.string().trim().min(1, 'Pesan tidak boleh kosong.').max(2000),
  inputSource: z.enum(['voice', 'text']).optional(),
  triggerType: z.string().optional(),
  history: z.array(z.any()).optional(),
});

const PIN_REGEX = /^\d{6}$/;

function collapseRepeatedChars(token) {
  return String(token || '').replace(/(.)\1+/gu, '$1');
}

function buildCollapsedSet(wordSet) {
  const out = new Set();
  for (const w of wordSet) {
    out.add(collapseRepeatedChars(w));
  }
  return out;
}

const COLLAPSED_STRONG_APPROVAL_WORDS = buildCollapsedSet(STRONG_APPROVAL_WORDS);
const COLLAPSED_PURE_ONLY_APPROVAL_WORDS = buildCollapsedSet(PURE_ONLY_APPROVAL_WORDS);
const COLLAPSED_AMBIGUOUS_WORDS = buildCollapsedSet(AMBIGUOUS_CONTINUATION_WORDS);
const COLLAPSED_SAVE_WORDS = buildCollapsedSet(SAVE_APPROVAL_WORDS);
const COLLAPSED_SOFT_WORDS = buildCollapsedSet(SOFT_APPROVAL_WORDS);
const COLLAPSED_VALIDATION_WORDS = buildCollapsedSet(VALIDATION_WORDS);
const COLLAPSED_REJECT_TOKENS = buildCollapsedSet(REJECT_SINGLE_TOKENS);
const COLLAPSED_FILLER_WORDS = buildCollapsedSet(APPROVAL_FILLER_WORDS);

// Pattern aman khusus keluarga kata "OK" (ok, oke, okei, okey, okay, okeh, okie, oki, okesip, oksip, okelah, oklah, okee, okeii, okke, dst.)
const OK_FAMILY_REGEX =
  /^o+k+(?:e+i*|e+y*|a+y*|i+e*|e+h+|e*lah|e*sip|e*s|e*in|in)?$/;

function isOkFamilyToken(tok) {
  if (!tok || tok.length < 2 || tok.length > 12) return false;
  return OK_FAMILY_REGEX.test(tok);
}

function matchesSetWithElongation(tok, exactSet, collapsedSet) {
  if (!tok) return false;
  if (exactSet.has(tok)) return true;
  if (tok.length < 3) return false;
  const collapsed = collapseRepeatedChars(tok);
  return collapsed !== tok && collapsedSet.has(collapsed);
}

function isStrongApprovalToken(tok) {
  return (
    isOkFamilyToken(tok) ||
    matchesSetWithElongation(
      tok,
      STRONG_APPROVAL_WORDS,
      COLLAPSED_STRONG_APPROVAL_WORDS,
    )
  );
}

function isPureOnlyApprovalToken(tok) {
  return matchesSetWithElongation(
    tok,
    PURE_ONLY_APPROVAL_WORDS,
    COLLAPSED_PURE_ONLY_APPROVAL_WORDS,
  );
}

function isAmbiguousContinuationToken(tok) {
  return matchesSetWithElongation(
    tok,
    AMBIGUOUS_CONTINUATION_WORDS,
    COLLAPSED_AMBIGUOUS_WORDS,
  );
}

function isSaveApprovalToken(tok) {
  return matchesSetWithElongation(tok, SAVE_APPROVAL_WORDS, COLLAPSED_SAVE_WORDS);
}

function isSoftApprovalToken(tok) {
  return matchesSetWithElongation(tok, SOFT_APPROVAL_WORDS, COLLAPSED_SOFT_WORDS);
}

function isValidationWordToken(tok) {
  return matchesSetWithElongation(
    tok,
    VALIDATION_WORDS,
    COLLAPSED_VALIDATION_WORDS,
  );
}

function isRejectSingleToken(tok) {
  return matchesSetWithElongation(
    tok,
    REJECT_SINGLE_TOKENS,
    COLLAPSED_REJECT_TOKENS,
  );
}

function isApprovalFillerToken(tok) {
  return matchesSetWithElongation(
    tok,
    APPROVAL_FILLER_WORDS,
    COLLAPSED_FILLER_WORDS,
  );
}

function normalizeConfirmationPhrase(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(
      /\b(o+k+[a-z]{0,4}|i?ya+|sip+|siap+|gas+|batal|simpan|simpen)2\b/g,
      '$1',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalisasi frasa kuantitas multi-kata Bahasa Indonesia ke bentuk kanonik tunggal
 * untuk pencocokan intent murni (approve_all / reject_all) tanpa menggeser indeks token asli.
 */
function canonicalizeBatchPhrase(normalized) {
  return String(normalized || '')
    .replace(/\bke\s+(?:dua\s+duanya|duanya|2\s*nya)\b/g, 'keduanya')
    .replace(/\bke\s+(?:tiga\s+tiganya|tiganya|3\s*nya)\b/g, 'ketiganya')
    .replace(/\bke\s+(?:empat\s+empatnya|empatnya|4\s*nya)\b/g, 'keempatnya')
    .replace(/\bke\s+(?:lima\s+limanya|limanya|5\s*nya)\b/g, 'kelimanya')
    .replace(/\bke\s+(?:enamnya|6\s*nya)\b/g, 'keenamnya')
    .replace(/\b(?:dua\s+duanya|kedua\s+duanya)\b/g, 'keduanya')
    .replace(/\b(?:tiga\s+tiganya|ketiga\s+tiganya)\b/g, 'ketiganya')
    .replace(
      /\b(?:ke\s*dua|kedua)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'keduanya',
    )
    .replace(
      /\b(?:ke\s*tiga|ketiga)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'ketiganya',
    )
    .replace(
      /\b(?:ke\s*empat|keempat)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'keempatnya',
    )
    .replace(
      /\b(?:ke\s*lima|kelima)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'kelimanya',
    )
    .replace(
      /\b(?:ke\s*enam|keenam)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'keenamnya',
    )
    .replace(
      /\b(?:ke\s*tujuh|ketujuh)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'ketujuhnya',
    )
    .replace(
      /\b(?:ke\s*delapan|kedelapan)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'kedelapannya',
    )
    .replace(
      /\b(?:ke\s*sembilan|kesembilan)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'kesembilannya',
    )
    .replace(
      /\b(?:ke\s*sepuluh|kesepuluh)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'kesepuluhnya',
    )
    .replace(
      /\b(?:semua|seluruh|all)\s+(?:kartu|aksi|usulan|produk|barang|varian|item|data)(?:nya)?\b/g,
      'semuanya',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mengambil sisa teks asli (mempertahankan kapitalisasi & angka/titik)
 * setelah sejumlah token kata konfirmasi di awal kalimat.
 */
function sliceOriginalAfterTokens(rawText, tokenCount) {
  const tokenRegex = /[\p{L}\p{N}]+/gu;
  let count = 0;
  let lastEnd = 0;
  let match;
  while ((match = tokenRegex.exec(rawText)) !== null) {
    count += 1;
    lastEnd = match.index + match[0].length;
    if (count >= tokenCount) break;
  }
  return String(rawText || '')
    .slice(lastEnd)
    .replace(/^[\s,.;:!?—–-]+/, '')
    .trim();
}

function stripLeadingConnectors(text) {
  let out = String(text || '').trim();
  const patterns = [
    /^(?:habis\s+itu|setelah\s+itu|kalau\s+sudah|kalo\s+udah|udah\s+itu)\b[\s,.;:!?—–-]*/i,
    /^(?:terus|trus|lalu|dan|kemudian|sekalian|langsung)\b[\s,.;:!?—–-]*/i,
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const re of patterns) {
      const next = out.replace(re, '').trim();
      if (next !== out) {
        out = next;
        changed = true;
      }
    }
  }
  return out;
}

function extractPendingCardDescriptors(pendingActions) {
  if (!Array.isArray(pendingActions) || pendingActions.length === 0) return [];

  return pendingActions.map((entry) => {
    const payload =
      entry?.actionPayload && typeof entry.actionPayload === 'object'
        ? entry.actionPayload
        : {};
    const cardArgs =
      payload.cardArgs && typeof payload.cardArgs === 'object'
        ? payload.cardArgs
        : entry?.args && typeof entry.args === 'object'
          ? entry.args
          : {};

    const rawTitle = String(
      payload.cardTitle || entry?.title || entry?.actionSummary || '',
    ).trim();
    const titleParts = rawTitle.split(/\s*·\s*/);
    const titleSuffix =
      titleParts.length >= 2 ? titleParts.slice(1).join(' ').trim() : '';

    const subjectPhrases = [];
    const pushPhrase = (val) => {
      const clean = normalizeConfirmationPhrase(val);
      if (clean) subjectPhrases.push(clean);
    };

    pushPhrase(titleSuffix);
    pushPhrase(payload.productData?.name);
    pushPhrase(payload.productName);
    pushPhrase(payload.name);
    pushPhrase(payload.supplierName);
    pushPhrase(payload.customerName);
    pushPhrase(cardArgs.productName);
    pushPhrase(cardArgs.supplierName);
    pushPhrase(cardArgs.customerName);

    if (Array.isArray(cardArgs.items)) {
      for (const it of cardArgs.items) {
        pushPhrase(it?.productName);
      }
    }
    if (Array.isArray(cardArgs.changes)) {
      for (const ch of cardArgs.changes) {
        pushPhrase(ch?.productName);
      }
    }
    if (subjectPhrases.length === 0) {
      pushPhrase(rawTitle);
    }

    const uniquePhrases = [...new Set(subjectPhrases)];
    const subjectTokenGroups = uniquePhrases
      .map((phrase) => {
        const rawToks = phrase.split(' ').filter(Boolean);
        const meaningful = rawToks.filter((t) => !CARD_SUBJECT_STOPWORDS.has(t));
        return meaningful.length > 0 ? meaningful : rawToks;
      })
      .filter((group) => group.length > 0);

    const allTokens = new Set();
    for (const group of subjectTokenGroups) {
      for (const tok of group) allTokens.add(tok);
    }
    const summaryTokens = normalizeConfirmationPhrase(
      `${rawTitle} ${entry?.actionSummary || ''}`,
    )
      .split(' ')
      .filter(Boolean);
    for (const tok of summaryTokens) {
      allTokens.add(tok);
    }

    return {
      subjectTokenGroups,
      allTokens,
    };
  });
}

function matchDirectPendingApproval({
  rawTokens,
  canonTokens,
  pendingActions,
  isBatchToken,
}) {
  // Cek guard revisi/penolakan/perintah baru
  if (
    rawTokens.some((t) => DIRECT_APPROVAL_BLOCK_WORDS.has(t)) ||
    canonTokens.some((t) => DIRECT_APPROVAL_BLOCK_WORDS.has(t))
  ) {
    return null;
  }

  // Izinkan filler sopan atau sapaan/persetujuan singkat di depan perintah eksekusi langsung
  let idx = 0;
  while (
    idx < rawTokens.length &&
    (isApprovalFillerToken(rawTokens[idx]) ||
      isSoftApprovalToken(rawTokens[idx]) ||
      (isStrongApprovalToken(rawTokens[idx]) &&
        !DIRECT_EXECUTION_WORDS.has(rawTokens[idx])))
  ) {
    idx += 1;
  }

  if (idx >= rawTokens.length || !DIRECT_EXECUTION_WORDS.has(rawTokens[idx])) {
    return null;
  }

  const execVerbIndex = idx;
  const hasExplicitCardRef =
    rawTokens.some((t) => PENDING_REF_WORDS.has(t) || t === 'konfirmasi') ||
    canonTokens.some((t) => PENDING_REF_WORDS.has(t) || t === 'konfirmasi');

  // Deteksi numeral kolektif di depan objek ("simpan ketiga Aqua...", "simpan kedua kartu...")
  // vs ordinal di belakang kata benda ("simpan kartu ketiga" -> BUKAN batch).
  let hasCollectiveNumeral = false;
  for (let i = execVerbIndex + 1; i < rawTokens.length; i += 1) {
    const tok = rawTokens[i];
    if (!COLLECTIVE_NUMERAL_WORDS.has(tok)) continue;
    const prev = rawTokens[i - 1] || '';
    const isOrdinalAfterNoun =
      PENDING_REF_WORDS.has(prev) || prev === 'yang' || prev === 'nomor';
    if (!isOrdinalAfterNoun) {
      hasCollectiveNumeral = true;
    } else {
      // Ordinal tunggal ("kartu ketiga" / "yang kedua") -> serahkan ke LLM agar tidak salah approve semua
      return null;
    }
  }

  const hasBatchQuantifier =
    canonTokens.some(isBatchToken) ||
    rawTokens.some(isBatchToken) ||
    hasCollectiveNumeral;

  const isKnownConfirmationToken = (t) =>
    DIRECT_EXECUTION_WORDS.has(t) ||
    isStrongApprovalToken(t) ||
    isSaveApprovalToken(t) ||
    isSoftApprovalToken(t) ||
    isValidationWordToken(t) ||
    isBatchToken(t) ||
    COLLECTIVE_NUMERAL_WORDS.has(t) ||
    PENDING_REF_WORDS.has(t) ||
    isApprovalFillerToken(t) ||
    INLINE_APPROVAL_CONNECTORS.has(t) ||
    t === 'ke';

  const descriptiveTokens = canonTokens.filter(
    (t) => !isKnownConfirmationToken(t),
  );

  // Jika tidak ada descriptive tokens sama sekali, sudah ditangani oleh langkah 2 (pure approval)
  if (descriptiveTokens.length === 0) return null;

  // Batasi panjang deskripsi item agar kalimat panjang/perintah kompleks tidak salah masuk
  if (descriptiveTokens.length > 12) return null;

  const descriptors = extractPendingCardDescriptors(pendingActions);
  const allPendingTokens = new Set();
  for (const desc of descriptors) {
    for (const tok of desc.allTokens) allPendingTokens.add(tok);
  }

  // Tolak angka yang tidak muncul di kartu pending (misal nominal harga / qty baru)
  const hasUnexpectedNumber = descriptiveTokens.some(
    (t) => /\d/.test(t) && !allPendingTokens.has(t),
  );
  if (hasUnexpectedNumber) return null;

  // Tanpa daftar pendingActions (misal pemanggilan unit-test 1 argumen):
  // terima jika ada perintah eksekusi langsung + quantifier batch + rujukan kartu pending
  if (descriptors.length === 0) {
    if (hasBatchQuantifier && hasExplicitCardRef) {
      return { kind: 'approve_all' };
    }
    return null;
  }

  const descriptiveSet = new Set(descriptiveTokens);
  const matchedCardsCount = descriptors.filter((desc) =>
    desc.subjectTokenGroups.some((group) =>
      group.every((tok) => descriptiveSet.has(tok)),
    ),
  ).length;

  const overlappingDescTokens = descriptiveTokens.filter((t) =>
    allPendingTokens.has(t),
  );
  const overlapRatio = overlappingDescTokens.length / descriptiveTokens.length;

  // 1. User eksplisit menyebut quantifier batch ("semua", "ketiga", "kedua kartu", dll.)
  if (hasBatchQuantifier) {
    // Pastikan deskripsi item memang relevan dengan kartu pending (toleransi typo STT kecil jika kartu dirujuk eksplisit)
    const isRelevant =
      matchedCardsCount > 0 ||
      overlapRatio >= 0.5 ||
      (hasExplicitCardRef && overlappingDescTokens.length >= 1);
    if (!isRelevant) return null;
    return {
      kind: descriptors.length === 1 ? 'approve' : 'approve_all',
    };
  }

  // 2. Tanpa quantifier batch: wajib cocok dengan nama item pada kartu pending,
  //    dan TIDAK boleh approve_all bila user hanya memilih 1 item spesifik dari banyak kartu pending!
  if (overlapRatio < 0.75 || matchedCardsCount === 0) {
    return null;
  }

  if (descriptors.length === 1) {
    return { kind: 'approve' };
  }

  if (matchedCardsCount === descriptors.length) {
    return { kind: 'approve_all' };
  }

  // User hanya menyebut sebagian kartu dari beberapa kartu pending -> serahkan ke LLM agar tidak salah simpan semua
  return null;
}

/**
 * Deteksi deterministik intent konfirmasi lisan/cepat Bahasa Indonesia:
 * - { kind: 'reject_all' }
 * - { kind: 'reject' }
 * - { kind: 'approve_all' }
 * - { kind: 'approve' }
 * - { kind: 'approve_and_chain', followUpMessage, hasExplicitConnector, approveAll }
 * - { kind: 'none' }
 */
export function parseConfirmationIntent(rawMessage, pendingActions = []) {
  const rawStr = String(rawMessage || '').trim();
  const normalized = normalizeConfirmationPhrase(rawStr);
  if (!normalized) return { kind: 'none' };

  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length === 0) return { kind: 'none' };

  // Kalimat tanya ("Sudah benar?", "Oke berapa totalnya?") tidak boleh otomatis mengeksekusi kartu
  if (rawStr.includes('?') || tokens.some((t) => QUESTION_WORDS.has(t))) {
    return { kind: 'none' };
  }

  const canonNormalized = canonicalizeBatchPhrase(normalized);
  const canonTokens = canonNormalized.split(' ').filter(Boolean);

  // Frasa penolakan eksplisit multi-kata diperiksa lebih dulu sebelum hesitation words
  if (REJECT_PHRASES.has(normalized) || REJECT_PHRASES.has(canonNormalized)) {
    return { kind: 'reject' };
  }

  // Kata kontras/pengecualian/keraguan ("tapi", "belum", "kurang", "salah", "keliru", "bukan") -> teruskan ke LLM
  if (canonTokens.some((t) => CONTRAST_HESITATION_WORDS.has(t))) {
    return { kind: 'none' };
  }

  const hasAnyDigit = /\d/.test(normalized);
  const isRejectToken = (t) => isRejectSingleToken(t);
  const isBatchToken = (t) => BATCH_QUANTIFIER_WORDS.has(t);
  const isConfirmToken = (t) =>
    isStrongApprovalToken(t) ||
    (!hasAnyDigit && isPureOnlyApprovalToken(t)) ||
    isAmbiguousContinuationToken(t) ||
    isSaveApprovalToken(t) ||
    isSoftApprovalToken(t);
  const isValidationToken = (t) => isValidationWordToken(t);

  const isPureRejectAllowed = (t) =>
    isRejectToken(t) ||
    REJECT_MODIFIER_WORDS.has(t) ||
    isOkFamilyToken(t) ||
    isBatchToken(t) ||
    PENDING_REF_WORDS.has(t) ||
    isApprovalFillerToken(t) ||
    INLINE_APPROVAL_CONNECTORS.has(t);

  const isPureApprovalAllowed = (t) =>
    isConfirmToken(t) ||
    isValidationToken(t) ||
    isBatchToken(t) ||
    PENDING_REF_WORDS.has(t) ||
    isApprovalFillerToken(t) ||
    INLINE_APPROVAL_CONNECTORS.has(t);

  // 1. Penolakan murni / penolakan batch (mis. "batal", "batal semua", "gak oke", "tidak setuju", "jangan disimpan")
  if (canonTokens.every(isPureRejectAllowed) && canonTokens.some(isRejectToken)) {
    return {
      kind: canonTokens.some(isBatchToken) ? 'reject_all' : 'reject',
    };
  }

  // Jika ada kata negasi + kata validasi ("tidak sesuai", "ga bener", "nggak pas") -> revisi lewat LLM, JANGAN approve
  if (canonTokens.some(isRejectToken) && canonTokens.some(isValidationToken)) {
    return { kind: 'none' };
  }

  // 2. Persetujuan murni / persetujuan batch (termasuk frasa validasi natural)
  // Contoh:
  // - "ok semuanya sudah sesuai, simpan ke tiganya" -> approve_all
  // - "oke simpan semuanya" -> approve_all
  // - "semuanya sudah sesuai, simpan ke tiganya" -> approve_all
  // - "sudah sesuai", "udah pas", "sudah benar", "acc", "oke simpan" -> approve
  if (
    canonTokens.every(isPureApprovalAllowed) &&
    canonTokens.some((t) => isConfirmToken(t) || isValidationToken(t))
  ) {
    return {
      kind:
        canonTokens.some(isBatchToken) &&
        (!Array.isArray(pendingActions) || pendingActions.length !== 1)
          ? 'approve_all'
          : 'approve',
    };
  }

  // 2b. Perintah eksekusi langsung tanpa wajib "ok"/"oke" yang merujuk kartu pending / menyebut ulang nama item
  // Contoh:
  // - "Simpan ketiga kartu konfirmasi Aqua kecil sedang dan besar." -> approve_all
  // - "Setujui kartu konfirmasi Aqua kecil" (saat hanya 1 kartu pending) -> approve
  const directPendingMatch = matchDirectPendingApproval({
    rawTokens: tokens,
    canonTokens,
    pendingActions,
    isBatchToken,
  });
  if (directPendingMatch) {
    return directPendingMatch;
  }

  // 3. Evaluasi prefix persetujuan + perintah lanjutan (approve_and_chain) menggunakan token asli
  let consumed = 0;
  let strongCount = 0;
  let ambiguousCount = 0;
  let saveCount = 0;
  let softCount = 0;
  let hasBatchInPrefix = false;

  while (consumed < tokens.length) {
    const tok = tokens[consumed];
    if (isStrongApprovalToken(tok)) {
      strongCount += 1;
      consumed += 1;
      continue;
    }
    if (isAmbiguousContinuationToken(tok)) {
      ambiguousCount += 1;
      consumed += 1;
      continue;
    }
    if (isSaveApprovalToken(tok)) {
      saveCount += 1;
      consumed += 1;
      continue;
    }
    if (isSoftApprovalToken(tok)) {
      softCount += 1;
      consumed += 1;
      continue;
    }
    if (consumed > 0 && isValidationWordToken(tok)) {
      consumed += 1;
      continue;
    }
    if (consumed > 0 && BATCH_QUANTIFIER_WORDS.has(tok)) {
      hasBatchInPrefix = true;
      consumed += 1;
      continue;
    }
    if (
      consumed > 0 &&
      tok === 'ke' &&
      consumed + 1 < tokens.length &&
      BATCH_QUANTIFIER_WORDS.has(tokens[consumed + 1])
    ) {
      hasBatchInPrefix = true;
      consumed += 2;
      continue;
    }
    if (consumed > 0 && isApprovalFillerToken(tok)) {
      consumed += 1;
      continue;
    }
    break;
  }

  if (
    strongCount === 0 &&
    ambiguousCount === 0 &&
    saveCount === 0 &&
    softCount === 0
  ) {
    return { kind: 'none' };
  }

  // Seluruh ucapan adalah kata/frasa persetujuan murni
  if (consumed >= tokens.length) {
    return { kind: hasBatchInPrefix ? 'approve_all' : 'approve' };
  }

  const remainderTokens = tokens.slice(consumed);
  const firstRem = remainderTokens[0] || '';
  const remNormalized = remainderTokens.join(' ');
  const remCanonTokens = canonicalizeBatchPhrase(remNormalized)
    .split(' ')
    .filter(Boolean);

  // Jika setelah kata "oke/ya" langsung diikuti penolakan (mis. "oke batal", "oke batal semua", "ya ga jadi")
  if (
    remCanonTokens.length > 0 &&
    remCanonTokens.every(isPureRejectAllowed) &&
    remCanonTokens.some(isRejectToken)
  ) {
    return {
      kind:
        hasBatchInPrefix || remCanonTokens.some(isBatchToken)
          ? 'reject_all'
          : 'reject',
    };
  }
  if (REJECT_PHRASES.has(remNormalized) || isRejectSingleToken(firstRem)) {
    return {
      kind:
        hasBatchInPrefix || remCanonTokens.some(isBatchToken)
          ? 'reject_all'
          : 'reject',
    };
  }

  // Jika berupa koreksi/penundaan (mis. "oke tapi ganti qty jadi 5", "ya tunggu dulu") -> teruskan ke LLM
  if (HESITATION_STARTERS.has(firstRem)) {
    return { kind: 'none' };
  }

  // Cek apakah sisa hanya filler / validasi / kata konfirmasi / batch (mis. "oke deh ya")
  if (remCanonTokens.length > 0 && remCanonTokens.every(isPureApprovalAllowed)) {
    return {
      kind:
        hasBatchInPrefix || remCanonTokens.some(isBatchToken)
          ? 'approve_all'
          : 'approve',
    };
  }

  const rawRemainder = sliceOriginalAfterTokens(rawMessage, consumed);
  const followUpMessage = stripLeadingConnectors(rawRemainder);
  if (!followUpMessage || followUpMessage.length < 2) {
    return { kind: hasBatchInPrefix ? 'approve_all' : 'approve' };
  }

  // Cegah false positive jika hanya memakai kata ambigu/soft/simpan ("lanjut", "sip", "ya", "iya", "simpan", "catat")
  // diikuti perintah baru (mis. "lanjut buat po restock rokok surya 16 nya", "sip buat po baru", "ya ganti nomor wa")
  const hasPunctAfterStarter =
    /^\s*(?:yaa?|iyaa?|yes|simpan|simpen|catat|catet|lanjut|lanjutkan|sip)\s*[,;:.!]/i.test(
      String(rawMessage || ''),
    );
  const startsWithConnector = CHAIN_CONNECTORS.has(firstRem);
  const firstFollowUpToken = normalizeConfirmationPhrase(followUpMessage).split(' ')[0] || '';
  const isFreshStandaloneCommand = FRESH_COMMAND_STARTERS.has(firstFollowUpToken);

  if (
    PENDING_REF_WORDS.has(firstRem) ||
    COLLECTIVE_NUMERAL_WORDS.has(firstRem) ||
    firstRem === 'konfirmasi' ||
    (!startsWithConnector &&
      remainderTokens.some((t) =>
        ['ganti', 'ubah', 'revisi', 'edit', 'koreksi'].includes(t),
      ))
  ) {
    return { kind: 'none' };
  }

  if (strongCount === 0) {
    if (!startsWithConnector && (!hasPunctAfterStarter || isFreshStandaloneCommand)) {
      return { kind: 'none' };
    }
  }

  // Pastikan sisa teks benar-benar berupa perintah lanjutan yang dapat ditindaklanjuti
  // (bukan sekadar dorongan/basa-basi singkat seperti "Oke bos cepet" atau "Oke mantap jiwa").
  if (!hasActionableFollowUpIntent(followUpMessage)) {
    const followUpTokens = normalizeConfirmationPhrase(followUpMessage)
      .split(' ')
      .filter(Boolean);
    if (strongCount > 0 && followUpTokens.length <= 3) {
      return { kind: hasBatchInPrefix ? 'approve_all' : 'approve' };
    }
    return { kind: 'none' };
  }

  return {
    kind: 'approve_and_chain',
    followUpMessage,
    hasExplicitConnector: startsWithConnector,
    ...(hasBatchInPrefix ? { approveAll: true } : {}),
  };
}

function formatIndonesianList(items) {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  if (list.length === 0) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} dan ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, dan ${list[list.length - 1]}`;
}

function buildBatchItemLabels(rows) {
  const cards = (Array.isArray(rows) ? rows : []).map((row) =>
    serializeHitlCard(row),
  );
  const splitParts = cards.map((card) => {
    const raw = String(card?.title || '').trim();
    const parts = raw.split(/\s*·\s*/);
    return {
      full: raw.replace(/\s*·\s*/g, ' ').trim() || card?.toolName || 'Aksi',
      prefix: parts.length >= 2 ? parts[0].trim() : '',
      suffix: parts.length >= 2 ? parts.slice(1).join(' ').trim() : '',
    };
  });

  const firstPrefix = splitParts[0]?.prefix || '';
  const shareCommonPrefix =
    Boolean(firstPrefix) &&
    splitParts.every((p) => p.prefix === firstPrefix && Boolean(p.suffix));

  return splitParts.map((p) => (shareCommonPrefix ? p.suffix : p.full));
}

function selectSameBatchPendingRows(pendingRows) {
  if (!Array.isArray(pendingRows) || pendingRows.length === 0) return [];
  const latest = pendingRows[0];
  const latestTs = latest.createdAt ? new Date(latest.createdAt).getTime() : Date.now();
  const latestPrompt = String(latest.rawPrompt || '').trim().toLowerCase();

  return pendingRows.filter((row) => {
    if (row.id === latest.id) return true;
    const rowTs = row.createdAt ? new Date(row.createdAt).getTime() : 0;
    const diffMs = Math.abs(latestTs - rowTs);
    const rowPrompt = String(row.rawPrompt || '').trim().toLowerCase();
    if (latestPrompt && rowPrompt && rowPrompt === latestPrompt && diffMs <= 60_000) {
      return true;
    }
    return diffMs <= 15_000;
  });
}

function buildHighRiskPinNotice(skippedHighRows, { standalone = false } = {}) {
  if (!Array.isArray(skippedHighRows) || skippedHighRows.length === 0) return '';
  const cards = skippedHighRows.map((row) => serializeHitlCard(row));
  const cleanTitle = (t) => String(t || '').replace(/\s*[·•]\s*/g, ' ').trim();
  if (standalone) {
    if (cards.length === 1) {
      return `Tindakan "${cleanTitle(cards[0].title)}" berisiko tinggi sehingga tidak bisa dikonfirmasi lewat suara atau chat. Silakan periksa kartu di layar dan masukkan PIN 6 digit Anda.`;
    }
    const labels = formatIndonesianList(buildBatchItemLabels(skippedHighRows));
    return `Ada ${cards.length} tindakan berisiko tinggi (${labels}) yang tidak bisa dikonfirmasi lewat suara atau chat. Silakan periksa kartu di layar dan masukkan PIN 6 digit Anda.`;
  }

  if (cards.length === 1) {
    return `Untuk "${cleanTitle(cards[0].title)}" yang berisiko tinggi, tetap wajib konfirmasi dengan PIN 6 digit di layar.`;
  }
  return `Ada ${cards.length} aksi berisiko tinggi yang dilewati karena tetap wajib konfirmasi dengan PIN 6 digit di layar.`;
}

function isSendDraftPoFollowUp(text) {
  const norm = String(text || '').toLowerCase();
  if (!norm) return false;
  if (
    /\b(ubah|ganti|edit|hapus|batal|batalkan|tambah|cek|lihat)\b/.test(norm) &&
    !/\b(kirim|kirimkan|send)\b/.test(norm)
  ) {
    return false;
  }
  return /\b(kirim|kirimkan|send|wa|whatsapp|supplier)\b/.test(norm) &&
    /\b(kirim|kirimkan|send|wa|whatsapp|draf(?:nya)?|draft(?:nya)?|po|pesanan|supplier)\b/.test(norm) &&
    (/\b(kirim|kirimkan|send|wa|whatsapp)\b/.test(norm) ||
      /\b(ke\s+supplier|ke\s+agen)\b/.test(norm));
}

function claimsCardOrPinReady(replyText) {
  const text = String(replyText || '').toLowerCase();
  if (!text) return false;
  return (
    /\bkartu\s+konfirmasi\b/.test(text) ||
    /\b(?:silakan|mohon|tolong)\s+(?:masukkan|input|konfirmasi\s+dengan)\s+pin\b/.test(text) ||
    /\bmasukkan\s+pin\s+6\s+digit\b/.test(text) ||
    /\b(?:sudah|telah)\s+(?:saya\s+)?siapkan\s+(?:draf|kartu)\b/.test(text) ||
    /\bsaya\s+siapkan\s+draf\s+po\b/.test(text) ||
    /\btekan\s+konfirmasi\s+atau\s+(?:ucapkan|ketik)\s+(?:ok|oke)\b/.test(text)
  );
}

function isRepeatingSimilarPendingAction(pendingToolName, followUpMessage) {
  const norm = String(followUpMessage || '').toLowerCase();
  if (!norm) return false;
  if (pendingToolName === 'draftPurchaseOrder') {
    return (
      /\b(?:buat|buatkan|bikin|bikinin|siapkan|order|pesan|pesankan)\b/.test(norm) &&
      /\b(?:po|draf|draft|pesanan|restock)\b/.test(norm) &&
      !/\b(kirim|kirimkan|send|wa|whatsapp)\b/.test(norm)
    );
  }
  return false;
}

export async function postChat(req, res, next) {
  try {
    const parsed = chatBodySchema.parse(req.body || {});
    const inputSource =
      parsed.inputSource ||
      (parsed.triggerType === 'voice' ? 'voice' : 'text');

    const pendingRows = await listPendingActionRows(req.store.id);
    const intent =
      pendingRows.length > 0
        ? parseConfirmationIntent(parsed.message, pendingRows)
        : { kind: 'none' };

    // Konfirmasi lisan/cepat deterministik untuk aksi HITL 'pending' terbaru
    if (intent.kind !== 'none' && pendingRows.length > 0) {
      {
        const latest = pendingRows[0];

        // Hindari mengeksekusi kartu pending lama bila user ternyata mengulang perintah sejenis
        // tanpa konektor lanjutan eksplisit (mis. membuat PO baru saat sudah ada pending draftPurchaseOrder).
        const shouldSkipChainedApproval =
          intent.kind === 'approve_and_chain' &&
          !intent.hasExplicitConnector &&
          isRepeatingSimilarPendingAction(latest.toolName, intent.followUpMessage);

        if (!shouldSkipChainedApproval) {

        if (intent.kind === 'reject_all') {
          const toReject = [...pendingRows].reverse();
          const rejectedResults = [];
          const rejectedRows = [];
          for (const row of toReject) {
            try {
              const rej = await rejectPendingAction(req.store.id, row);
              rejectedResults.push(rej);
              rejectedRows.push(row);
            } catch (rejErr) {
              console.error('Batch reject item gagal:', rejErr?.message || rejErr);
            }
          }
          const remaining = await listPendingActions(req.store.id);
          const rejectReply =
            rejectedResults.length === 0
              ? 'Tidak ada aksi tertunda yang dibatalkan.'
              : rejectedResults.length === 1
                ? rejectedResults[0].reply
                : `${rejectedResults.length} aksi dibatalkan: ${formatIndonesianList(buildBatchItemLabels(rejectedRows))}.`;
          return res.json(withSpokenText({
            reply: rejectReply,
            cancelledAction: rejectedResults[0]?.card || null,
            cancelledActions: rejectedResults.map((r) => r.card).filter(Boolean),
            pendingAction: remaining[0] || null,
            pendingApprovals: remaining,
            executedTools: ['rejectPendingAction'],
            shouldRefreshData: rejectedResults.length > 0,
            requiresPin: remaining.some((c) => c.riskLevel === 'high'),
            syncPending: true,
          }));
        }

        if (intent.kind === 'reject') {
          const rejected = await rejectPendingAction(req.store.id, latest);
          const remaining = await listPendingActions(req.store.id);
          return res.json(withSpokenText({
            reply: rejected.reply,
            cancelledAction: rejected.card,
            pendingAction: remaining[0] || null,
            pendingApprovals: remaining,
            executedTools: ['rejectPendingAction'],
            shouldRefreshData: true,
            requiresPin: remaining.some((c) => c.riskLevel === 'high'),
            syncPending: true,
          }));
        }

        // Tentukan kartu target berdasarkan intent:
        // - approve_all (atau approve_and_chain dengan approveAll): seluruh antrean pending
        // - approve / approve_and_chain: seluruh kartu yang dibuat bersama dalam batch/turn yang sama
        const targetRows =
          intent.kind === 'approve_all' || intent.approveAll
            ? pendingRows
            : selectSameBatchPendingRows(pendingRows);

        // Guardrail risiko tinggi: HANYA eksekusi riskLevel 'low' atau 'medium'; lewati semua kartu 'high'
        const executableRows = targetRows
          .filter((r) => r.riskLevel === 'low' || r.riskLevel === 'medium')
          .reverse();
        const skippedHighRows = targetRows
          .filter((r) => r.riskLevel === 'high')
          .reverse();

        if (executableRows.length === 0) {
          const remaining = pendingRows.map(serializeHitlCard);
          const highCard =
            skippedHighRows.length > 0
              ? serializeHitlCard(skippedHighRows[0])
              : remaining[0] || null;
          return res.json(withSpokenText({
            reply: buildHighRiskPinNotice(
              skippedHighRows.length > 0 ? skippedHighRows : [latest],
              { standalone: true },
            ),
            pendingAction: highCard,
            pendingApprovals: remaining,
            executedTools: [],
            shouldRefreshData: false,
            requiresPin: true,
            syncPending: true,
          }));
        }

        const approvalMethod =
          inputSource === 'voice' ? 'voice_ok' : 'direct_click';

        const executedResults = [];
        const executedRows = [];
        const failedItems = [];
        const executedToolNames = [];

        if (executableRows.length === 1) {
          const singleRow = executableRows[0];
          const executed = await executePendingAction(req.store.id, singleRow, {
            approvalMethod,
          });
          executedResults.push(executed);
          executedRows.push(singleRow);
          executedToolNames.push(singleRow.toolName || 'executePendingAction');
        } else {
          for (const row of executableRows) {
            try {
              const resExec = await executePendingAction(req.store.id, row, {
                approvalMethod,
              });
              executedResults.push(resExec);
              executedRows.push(row);
              executedToolNames.push(row.toolName || 'executePendingAction');
            } catch (execErr) {
              failedItems.push({
                row,
                card: serializeHitlCard(row),
                message: execErr?.message || 'Gagal mengeksekusi tindakan.',
              });
            }
          }
        }

        const primaryExecuted =
          executedResults.length === 1
            ? executedResults[0]
            : executedResults.length > 1
              ? {
                  status: 'approved',
                  approvalMethod,
                  count: executedResults.length,
                  executionResult: `${executedResults.length} aksi berhasil disimpan: ${formatIndonesianList(buildBatchItemLabels(executedRows))}.`,
                  actions: executedResults,
                }
              : null;

        const baseExecutionReply = primaryExecuted
          ? primaryExecuted.executionResult
          : failedItems.length > 0
            ? `Gagal menyimpan ${failedItems.length} aksi: ${failedItems.map((f) => f.message).join(' ')}`
            : 'Tidak ada aksi yang berhasil dijalankan.';

        const failedSuffix =
          primaryExecuted && failedItems.length > 0
            ? ` Namun ${failedItems.length} aksi gagal: ${failedItems.map((f) => f.message).join(' ')}`
            : '';

        const highRiskSuffix =
          skippedHighRows.length > 0
            ? ` ${buildHighRiskPinNotice(skippedHighRows, { standalone: false })}`
            : '';

        // Persetujuan murni atau persetujuan batch (0 token LLM terpakai)
        if (intent.kind === 'approve' || intent.kind === 'approve_all') {
          const remaining = await listPendingActions(req.store.id);
          const finalReply = `${baseExecutionReply}${failedSuffix}${highRiskSuffix}`.trim();
          return res.json(withSpokenText({
            reply: finalReply,
            executedAction: primaryExecuted,
            executedActions: executedResults,
            pendingAction: remaining[0] || null,
            pendingApprovals: remaining,
            executedTools: [...new Set(executedToolNames)],
            shouldRefreshData: executedResults.length > 0,
            requiresPin: remaining.some((c) => c.riskLevel === 'high'),
            syncPending: true,
          }));
        }

        // Persetujuan + Perintah Lanjutan (Chained Intent)
        const executedDraftIdx = executedRows.findIndex(
          (r) => r.toolName === 'draftPurchaseOrder',
        );
        const executedDraft =
          executedDraftIdx >= 0 ? executedResults[executedDraftIdx] : null;
        const executed = primaryExecuted || executedResults[0];

        // Jalur deterministik: jika baru saja menyetujui draftPurchaseOrder dan user meminta kirim WA drafnya,
        // langsung buat kartu HITL high-risk sendPurchaseOrderWA tanpa bergantung pada LLM.
        if (
          executedDraft &&
          executedDraft.relatedEntityId &&
          isSendDraftPoFollowUp(intent.followUpMessage)
        ) {
          const waCardRes = await createSendPurchaseOrderWaPendingAction({
            store: req.store,
            purchaseOrderId: executedDraft.relatedEntityId,
            poCode: executedDraft.referenceCode,
            inputSource,
            rawPrompt: parsed.message,
          });
          const remaining = await listPendingActions(req.store.id);
          if (!waCardRes.error && waCardRes.card) {
            return res.json(withSpokenText({
              reply: `${baseExecutionReply}${failedSuffix} Kartu konfirmasi kirim WhatsApp ke ${waCardRes.supplier.name} sudah siap. Karena berisiko tinggi, silakan masukkan PIN 6 digit di layar untuk melanjutkan.`,
              executedAction: executed,
              executedActions: executedResults,
              pendingAction: waCardRes.card,
              pendingApprovals: remaining,
              executedTools: [...new Set([...executedToolNames, 'sendPurchaseOrderWA'])],
              shouldRefreshData: executedResults.length > 0,
              requiresPin: true,
              syncPending: true,
            }));
          }
          return res.json(withSpokenText({
            reply: `${baseExecutionReply}${failedSuffix} ${waCardRes.error || 'Gagal menyiapkan kartu kirim WhatsApp.'}`,
            executedAction: executed,
            executedActions: executedResults,
            pendingAction: remaining[0] || null,
            pendingApprovals: remaining,
            executedTools: [...new Set(executedToolNames)],
            shouldRefreshData: executedResults.length > 0,
            requiresPin: remaining.some((c) => c.riskLevel === 'high'),
            syncPending: true,
          }));
        }

        const executionNote = `Aksi sebelumnya SUDAH selesai disimpan: ${baseExecutionReply}${executed?.referenceCode ? ` (Kode: ${executed.referenceCode})` : ''}. DILARANG mengulangi atau mencatat ulang transaksi/aksi yang barusan disimpan tersebut! Hanya panggil tool jika pesan lanjutan user secara JELAS meminta aksi BARU yang berbeda (mis. kirim WA draf PO atau transaksi/cek lain). Jika pesan lanjutan bukan perintah baru, JANGAN panggil tool apa pun.`;
        try {
          const chainResult = await runJarvisAgent({
            store: req.store,
            message: intent.followUpMessage,
            inputSource,
            history: [
              ...(parsed.history || []),
              { role: 'assistant', content: executionNote },
            ],
            recentExecutionContext: executionNote,
          });

          let remaining = await listPendingActions(req.store.id);
          let resolvedPendingAction =
            chainResult.pendingAction || remaining[0] || null;
          let chainReply = chainResult.reply;
          const chainTools = [...(chainResult.executedTools || [])];

          // Anti-halusinasi: jika LLM mengklaim kartu siap / minta PIN padahal tidak ada pendingAction di DB
          if (
            !chainResult.pendingAction &&
            remaining.length === 0 &&
            claimsCardOrPinReady(chainReply)
          ) {
            if (isSendDraftPoFollowUp(intent.followUpMessage)) {
              const fallbackWa = await createSendPurchaseOrderWaPendingAction({
                store: req.store,
                inputSource,
                rawPrompt: parsed.message,
              });
              if (!fallbackWa.error && fallbackWa.card) {
                remaining = await listPendingActions(req.store.id);
                resolvedPendingAction = fallbackWa.card;
                chainTools.push('sendPurchaseOrderWA');
                chainReply = `Kartu konfirmasi kirim WhatsApp ke ${fallbackWa.supplier.name} sudah siap. Karena berisiko tinggi, silakan masukkan PIN 6 digit di layar untuk melanjutkan.`;
              } else {
                chainReply =
                  'Maaf, kartu konfirmasi untuk perintah lanjutan belum berhasil disiapkan. Silakan ulangi instruksi lanjutannya.';
              }
            } else {
              chainReply =
                'Maaf, kartu konfirmasi untuk perintah lanjutan belum berhasil disiapkan. Silakan ulangi instruksi lanjutannya.';
            }
          }

          const combinedReply = chainReply
            ? `${baseExecutionReply}${failedSuffix}${highRiskSuffix} ${chainReply}`.trim()
            : `${baseExecutionReply}${failedSuffix}${highRiskSuffix}`.trim();

          const mergedExecutedActions = [
            ...executedResults,
            ...(Array.isArray(chainResult.executedActions)
              ? chainResult.executedActions
              : []),
          ];
          const mergedCancelledActions = Array.isArray(chainResult.cancelledActions)
            ? chainResult.cancelledActions
            : [];

          return res.json(withSpokenText({
            ...chainResult,
            reply: combinedReply,
            executedAction: executed || chainResult.executedAction || null,
            executedActions: mergedExecutedActions,
            cancelledAction:
              chainResult.cancelledAction || mergedCancelledActions[0] || null,
            cancelledActions: mergedCancelledActions,
            pendingAction: resolvedPendingAction,
            pendingApprovals: remaining,
            executedTools: [
              ...new Set([
                ...executedToolNames,
                ...chainTools,
              ]),
            ],
            shouldRefreshData:
              executedResults.length > 0 || Boolean(chainResult.shouldRefreshData),
            requiresPin:
              Boolean(resolvedPendingAction?.requiresPin) ||
              remaining.some((c) => c.riskLevel === 'high'),
            syncPending: true,
          }));
        } catch (chainErr) {
          console.error('Chained intent setelah approve gagal:', chainErr?.message || chainErr);
          const remaining = await listPendingActions(req.store.id);
          const isRateLimited =
            chainErr?.statusCode === 429 ||
            chainErr?.status === 429 ||
            chainErr?.data?.error?.code === 'rate_limit_exceeded';
          const fallbackNote = isRateLimited
            ? 'Namun perintah lanjutan tertunda karena batas AI sedang penuh. Coba ulangi sebentar lagi.'
            : 'Namun perintah lanjutan belum selesai diproses. Silakan ulangi instruksi lanjutannya.';

          return res.json(withSpokenText({
            reply: `${baseExecutionReply}${failedSuffix}${highRiskSuffix} ${fallbackNote}`.trim(),
            executedAction: executed,
            executedActions: executedResults,
            pendingAction: remaining[0] || null,
            pendingApprovals: remaining,
            executedTools: [...new Set(executedToolNames)],
            shouldRefreshData: executedResults.length > 0,
            requiresPin: remaining.some((c) => c.riskLevel === 'high'),
            syncPending: true,
          }));
        }
        }
      }
    }

    const result = await runJarvisAgent({
      store: req.store,
      message: parsed.message,
      inputSource,
      history: parsed.history || [],
    });

    let dbPending = await listPendingActions(req.store.id);
    let finalReply = result.reply;
    let finalPendingAction = result.pendingAction || dbPending[0] || null;
    const finalTools = [...(result.executedTools || [])];
    const resolvedExecutedActions = Array.isArray(result.executedActions)
      ? result.executedActions
      : [];
    const resolvedCancelledActions = Array.isArray(result.cancelledActions)
      ? result.cancelledActions
      : [];
    const shouldRefreshData =
      Boolean(result.shouldRefreshData) ||
      resolvedExecutedActions.length > 0 ||
      resolvedCancelledActions.length > 0;

    // Safeguard anti-halusinasi di turn biasa: jangan biarkan respons mengklaim kartu/PIN siap tanpa pendingAction di DB
    if (
      !finalPendingAction &&
      dbPending.length === 0 &&
      !shouldRefreshData &&
      claimsCardOrPinReady(finalReply)
    ) {
      if (isSendDraftPoFollowUp(parsed.message)) {
        const fallbackWa = await createSendPurchaseOrderWaPendingAction({
          store: req.store,
          inputSource,
          rawPrompt: parsed.message,
        });
        if (!fallbackWa.error && fallbackWa.card) {
          dbPending = await listPendingActions(req.store.id);
          finalPendingAction = fallbackWa.card;
          finalTools.push('sendPurchaseOrderWA');
          finalReply = `Kartu konfirmasi kirim WhatsApp ke ${fallbackWa.supplier.name} sudah siap. Karena berisiko tinggi, silakan masukkan PIN 6 digit di layar untuk melanjutkan.`;
        } else {
          finalReply =
            'Maaf, kartu konfirmasi belum berhasil disiapkan. Mohon sebutkan perintahnya lebih spesifik agar saya bisa menyiapkan kartunya.';
        }
      } else {
        finalReply =
          'Maaf, kartu konfirmasi belum berhasil disiapkan. Mohon sebutkan perintahnya lebih spesifik agar saya bisa menyiapkan kartunya.';
      }
    }

    return res.json(withSpokenText({
      ...result,
      reply: finalReply,
      executedAction: result.executedAction || resolvedExecutedActions[0] || null,
      executedActions: resolvedExecutedActions,
      cancelledAction: result.cancelledAction || resolvedCancelledActions[0] || null,
      cancelledActions: resolvedCancelledActions,
      pendingAction: finalPendingAction,
      pendingApprovals: dbPending,
      executedTools: [...new Set(finalTools)],
      shouldRefreshData,
      requiresPin:
        Boolean(finalPendingAction?.requiresPin) ||
        dbPending.some((c) => c.riskLevel === 'high'),
      syncPending: true,
    }));
  } catch (err) {
    if (err?.status === 503 && err?.code === 'AI_NOT_CONFIGURED') {
      return next(err);
    }
    const lastStatus =
      err?.statusCode ||
      err?.status ||
      err?.lastError?.statusCode ||
      err?.cause?.statusCode;
    if (lastStatus === 429 || err?.data?.error?.code === 'rate_limit_exceeded') {
      return next(
        createHttpError(
          429,
          'AI_RATE_LIMITED',
          'Batas permintaan AI sedang penuh (TPM). Tunggu sebentar lalu coba lagi.',
        ),
      );
    }
    if (
      lastStatus === 503 ||
      /high demand|unavailable|overloaded/i.test(String(err?.message || ''))
    ) {
      console.error('AI provider overloaded (503):', err?.message || err);
      return next(
        createHttpError(
          503,
          'AI_OVERLOADED',
          'Server AI sedang padat. Silakan coba lagi beberapa detik lagi.',
        ),
      );
    }
    if (
      err?.name === 'TimeoutError' ||
      err?.name === 'AbortError' ||
      err?.code === 20
    ) {
      return next(
        createHttpError(
          504,
          'AI_TIMEOUT',
          'Permintaan AI terlalu lama merespons. Silakan coba lagi sebentar.',
        ),
      );
    }
    if (
      err?.name === 'APICallError' ||
      err?.name === 'AI_APICallError' ||
      err?.name === 'AI_RetryError' ||
      err?.name === 'RetryError'
    ) {
      console.error('AI provider error:', err.message);
      return next(
        createHttpError(
          502,
          'AI_PROVIDER_ERROR',
          'Layanan AI sedang mengalami gangguan. Silakan coba lagi sebentar.',
        ),
      );
    }
    next(err);
  }
}

export async function getPending(req, res, next) {
  try {
    const cards = await listPendingActions(req.store.id);
    return res.json({
      pending: cards,
      count: cards.length,
    });
  } catch (err) {
    next(err);
  }
}

export async function postApproveAction(req, res, next) {
  try {
    const row = await getPendingActionById(req.store.id, req.params.id);
    if (!row) {
      throw createHttpError(404, 'ACTION_NOT_FOUND', 'Aksi HITL tidak ditemukan.');
    }
    if (row.status === 'processing') {
      throw createHttpError(
        409,
        'ACTION_IN_PROGRESS',
        'Aksi sedang diproses, mohon tunggu sebentar.',
      );
    }
    if (row.status !== 'pending') {
      throw createHttpError(
        409,
        'ACTION_ALREADY_PROCESSED',
        `Aksi ini sudah diproses sebelumnya (status: ${row.status}).`,
      );
    }
    if (row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now()) {
      await expirePendingAction(req.store.id, row.id);
      throw createHttpError(
        410,
        'ACTION_EXPIRED',
        'Kartu persetujuan sudah kedaluwarsa (lebih dari 15 menit). Silakan ulangi perintah.',
      );
    }

    let approvalMethod = 'direct_click';
    if (row.riskLevel === 'high') {
      const pin = req.body?.pin;
      if (typeof pin !== 'string' || !PIN_REGEX.test(pin)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_PIN_FORMAT',
          message: 'Aksi risiko tinggi wajib menyertakan PIN 6 digit angka.',
        });
      }
      const isMatch = await bcrypt.compare(pin, req.store.pinHash);
      if (!isMatch) {
        return res.status(403).json({
          success: false,
          code: 'INVALID_PIN',
          message: 'PIN keamanan tidak sesuai. Silakan coba lagi.',
        });
      }
      approvalMethod = 'pin_verified';
    } else if (req.body?.approvalMethod === 'voice_ok') {
      approvalMethod = 'voice_ok';
    }

    // Klaim atomik di level SQL (WHERE id = ... AND store_id = ... AND status = 'pending')
    // sebelum eksekusi mutasi agar kebal double-tap lintas instance serverless Vercel.
    const claimedRow = await claimPendingAction(req.store.id, row.id);
    if (!claimedRow) {
      await throwConflictForUnclaimedAction(req.store.id, row.id);
    }

    const result = await executePendingAction(req.store.id, claimedRow, {
      approvalMethod,
      alreadyClaimed: true,
    });

    return res.json(withSpokenText({
      ok: true,
      ...result,
      shouldRefreshData: true,
    }));
  } catch (err) {
    next(err);
  }
}

export async function postRejectAction(req, res, next) {
  try {
    const row = await getPendingActionById(req.store.id, req.params.id);
    // rejectPendingAction menjalankan UPDATE kondisional atomik
    // WHERE id = ... AND store_id = ... AND status = 'pending' RETURNING *
    const result = await rejectPendingAction(req.store.id, row);
    return res.json(withSpokenText({
      ok: true,
      ...result,
      shouldRefreshData: true,
    }));
  } catch (err) {
    next(err);
  }
}
