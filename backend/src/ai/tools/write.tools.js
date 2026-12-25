import { tool } from 'ai';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.js';
import {
  customers,
  products,
  purchaseOrderItems,
  purchaseOrders,
  supplierPriceHistory,
  suppliers,
  transactionItems,
  transactions,
} from '../../db/schema.js';
import { getKasbonSummary } from '../../services/kasbon.service.js';
import { findSimilarProducts } from '../../services/product.service.js';
import { getRestockRecommendations } from '../../services/restock.service.js';
import {
  formatProductDisplayName,
  formatRupiahPlain,
  isActiveRealSupplier,
  isValidUuid,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  parseAliases,
  parseStringArray,
} from '../../utils/serializers.js';
import { executePendingAction, rejectPendingAction } from './executor.js';
import { createPendingAction, listPendingActionRows } from './hitl-card.js';

const UNIT_SYNONYM_MAP = new Map([
  ['kardus', 'dus'],
  ['dos', 'dus'],
  ['duz', 'dus'],
  ['duss', 'dus'],
  ['krt', 'karton'],
  ['carton', 'karton'],
  ['btl', 'botol'],
  ['bks', 'bungkus'],
  ['bgks', 'bungkus'],
  ['rtg', 'renceng'],
  ['rcg', 'renceng'],
  ['ball', 'bal'],
  ['pack', 'pak'],
  ['pax', 'pak'],
  ['kilo', 'kg'],
  ['kilogram', 'kg'],
  ['gr', 'gram'],
  ['g', 'gram'],
  ['ltr', 'liter'],
  ['l', 'liter'],
  ['saset', 'sachet'],
  ['sct', 'sachet'],
  ['lsn', 'lusin'],
  ['pc', 'pcs'],
  ['piece', 'pcs'],
  ['pieces', 'pcs'],
]);

const WHOLESALE_PACK_UNITS = new Set([
  'dus',
  'karton',
  'box',
  'kotak',
  'slop',
  'bal',
  'pak',
  'renceng',
  'lusin',
  'kodi',
  'gross',
  'krat',
  'peti',
  'sak',
  'karung',
  'ikat',
  'tray',
  'papan',
  'roll',
  'gulung',
]);

const PROMPT_UNIT_PATTERN =
  'dus|kardus|dos|duz|karton|krt|box|kotak|slop|bal|ball|pak|pack|pax|renceng|rtg|lusin|lsn|kodi|gross|krat|peti|sak|karung|kg|kilo|kilogram|gram|gr|liter|ltr|botol|btl|pcs|buah|biji|bungkus|bks|sachet|saset|sct|pouch|kaleng|cup|gelas|galon|tabung|ikat|tray|papan|lembar|roll|gulung';

export function normalizeWarungUnit(rawUnit) {
  const clean = String(rawUnit || '').trim().toLowerCase();
  if (!clean) return '';
  return UNIT_SYNONYM_MAP.get(clean) || clean;
}

export function isEquivalentUnit(a, b) {
  const normBase = (u) => {
    const n = normalizeWarungUnit(u);
    if (n === 'buah' || n === 'biji') return 'pcs';
    return n;
  };
  const na = normBase(a);
  const nb = normBase(b);
  return Boolean(na && nb && na === nb);
}

function escapeRegexLiteral(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractRequestedUnitFromPrompt(
  rawPrompt,
  productName,
  qty,
  { isSingleItem = false } = {},
) {
  const prompt = String(rawPrompt || '').trim();
  if (!prompt) return '';

  const prodClean = String(productName || '').trim();
  const prodEsc = prodClean ? escapeRegexLiteral(prodClean) : '';
  const qtyNum = Number(qty);
  const qtyPattern =
    Number.isFinite(qtyNum) && qtyNum > 0 ? String(Math.floor(qtyNum)) : '\\d+';

  if (prodEsc) {
    // Pola 1: "3 dus Aqua besar" atau "3 dus buat Aqua besar"
    const beforeProd = new RegExp(
      `\\b${qtyPattern}\\s+(${PROMPT_UNIT_PATTERN})\\b(?:\\s+(?:untuk|buat|produk|barang))?\\s+${prodEsc}\\b`,
      'i',
    );
    const m1 = prompt.match(beforeProd);
    if (m1?.[1]) return normalizeWarungUnit(m1[1]);

    // Pola 2: "Aqua besar 3 dus" / "Aqua besar sebanyak 3 dus" / "Aqua besar sejumlah 3 dus"
    const afterProd = new RegExp(
      `\\b${prodEsc}\\b[^.,;\\n]{0,24}?\\b${qtyPattern}\\s+(${PROMPT_UNIT_PATTERN})\\b`,
      'i',
    );
    const m2 = prompt.match(afterProd);
    if (m2?.[1]) return normalizeWarungUnit(m2[1]);
  }

  // Pola 3 (khusus single-item PO): cari "<qty> <satuan>" di kalimat user
  if (isSingleItem) {
    const qtyUnitRe = new RegExp(
      `\\b${qtyPattern}\\s+(${PROMPT_UNIT_PATTERN})\\b`,
      'i',
    );
    const m3 = prompt.match(qtyUnitRe);
    if (m3?.[1]) return normalizeWarungUnit(m3[1]);
  }

  return '';
}

export function extractPackConversionFromPrompt(rawPrompt, unitLabel = '') {
  const prompt = String(rawPrompt || '').trim();
  if (!prompt) return null;
  const unitPat = unitLabel
    ? `(?:${escapeRegexLiteral(unitLabel)}|dus|kardus|karton|slop|pak|bal|renceng|lusin|krat|sak|box)`
    : '(?:dus|kardus|karton|slop|pak|bal|renceng|lusin|krat|sak|box)';

  // "1 dus isi 12", "per dus isi 24 botol", "isi 12 pcs per dus", "1 dusnya 24"
  const p1 = new RegExp(
    `(?:1|satu|per|tiap|setiap)\\s+${unitPat}(?:nya)?\\s+(?:isi(?:nya)?|berisi|ada|=)?\\s*(\\d{1,4})\\b`,
    'i',
  );
  const m1 = prompt.match(p1);
  if (m1?.[1]) {
    const val = Number.parseInt(m1[1], 10);
    if (val > 1 && val <= 1000) return val;
  }

  const p2 = new RegExp(
    `\\bisi(?:nya)?\\s+(\\d{1,4})\\s*(?:pcs|buah|botol|btl|bungkus|bks|sachet|pouch|kaleng|cup|gelas)?\\s*(?:per|\\/|tiap|dalam\\s+(?:1|satu))\\s*${unitPat}\\b`,
    'i',
  );
  const m2 = prompt.match(p2);
  if (m2?.[1]) {
    const val = Number.parseInt(m2[1], 10);
    if (val > 1 && val <= 1000) return val;
  }

  return null;
}

export function resolvePoItemUnitAndConversion({
  product,
  requestedUnit = null,
  requestedUnitsPerPack = null,
  rawPrompt = '',
  qtyPacks = 1,
  isSingleItem = false,
}) {
  const displayName = formatProductDisplayName(product?.name, product?.variant);
  const explicitUnit = normalizeWarungUnit(requestedUnit);
  const inferredUnit =
    explicitUnit ||
    extractRequestedUnitFromPrompt(rawPrompt, displayName, qtyPacks, {
      isSingleItem,
    }) ||
    extractRequestedUnitFromPrompt(rawPrompt, product?.name, qtyPacks, {
      isSingleItem,
    });
  const sellUnit = String(product?.unit || 'pcs').trim() || 'pcs';
  const productPackUnit = product?.packUnit
    ? String(product.packUnit).trim()
    : '';
  const productPackConv = Math.max(1, Number(product?.packConversion || 1));

  const parsedUnitsPerPack =
    requestedUnitsPerPack != null && Number(requestedUnitsPerPack) > 1
      ? Math.floor(Number(requestedUnitsPerPack))
      : extractPackConversionFromPrompt(rawPrompt, inferredUnit || productPackUnit);

  if (!inferredUnit) {
    const effectiveUnit = productPackUnit || sellUnit;
    const effectiveConv = productPackUnit ? productPackConv : 1;
    const conversionUnknown =
      Boolean(productPackUnit) &&
      !isEquivalentUnit(productPackUnit, sellUnit) &&
      effectiveConv <= 1;
    return {
      purchaseUnit: effectiveUnit,
      unitsPerPurchase: effectiveConv,
      conversionUnknown,
    };
  }

  if (isEquivalentUnit(inferredUnit, sellUnit)) {
    return {
      purchaseUnit: sellUnit,
      unitsPerPurchase: 1,
      conversionUnknown: false,
    };
  }

  if (productPackUnit && isEquivalentUnit(inferredUnit, productPackUnit)) {
    const effectiveConv =
      parsedUnitsPerPack && parsedUnitsPerPack > 1
        ? parsedUnitsPerPack
        : productPackConv;
    return {
      purchaseUnit: productPackUnit,
      unitsPerPurchase: effectiveConv,
      conversionUnknown: effectiveConv <= 1,
    };
  }

  // User meminta satuan grosir/kemasan yang berbeda dari satuan dasar dan belum diatur di produk
  const effectiveConv =
    parsedUnitsPerPack && parsedUnitsPerPack > 1 ? parsedUnitsPerPack : 1;
  return {
    purchaseUnit: inferredUnit,
    unitsPerPurchase: effectiveConv,
    conversionUnknown: effectiveConv <= 1,
  };
}

const STANDARD_PRODUCT_CATEGORIES = [
  'Air Mineral',
  'Minuman Kemasan',
  'Makanan Ringan',
  'Sembako',
  'Rokok',
  'Lainnya',
];

function normalizeNameKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const GENERIC_PLACEHOLDER_CUSTOMER_NAMES = new Set([
  'umum',
  'pelanggan umum',
  'customer umum',
  'pembeli umum',
  'konsumen umum',
  'tamu umum',
  'walk in',
  'walk-in',
  'walkin',
  'customer',
  'kostumer',
  'kastemer',
  'kustomer',
  'pelanggan',
  'pembeli',
  'konsumen',
  'buyer',
  'client',
  'klien',
  'pengunjung',
  'tamu',
  'guest',
  'orang',
  'seseorang',
  'seorang',
  'tetangga',
  'warga',
  'penghutang',
  'pengutang',
  'peminjam',
  'nasabah',
  'kasbon',
  'utang',
  'hutang',
  'customer baru',
  'pelanggan baru',
  'pembeli baru',
  'konsumen baru',
  'orang baru',
  'penghutang baru',
  'pengutang baru',
  'tanpa nama',
  'belum ada nama',
  'belum ada',
  'belum diketahui',
  'tidak diketahui',
  'tak diketahui',
  'tidak dikenal',
  'tak dikenal',
  'anonim',
  'anonymous',
  'unknown',
  'null',
  'none',
  'n/a',
  'na',
  'kosong',
  'siapa',
  'belum disebut',
  'belum disebutkan',
  'tidak disebutkan',
  'dia',
  'orangnya',
  'pembelinya',
  'pelanggannya',
  'customernya',
  'customer nya',
  'orang itu',
  'orang ini',
  'yang ngutang',
  'yang utang',
  'yang beli',
  'ibu',
  'bu',
  'bapak',
  'pak',
  'mas',
  'mbak',
  'mba',
  'bang',
  'abang',
  'kak',
  'kakak',
  'om',
  'tante',
  'adek',
  'adik',
  'anak',
  'ibu ibu',
  'ibu-ibu',
  'bapak bapak',
  'bapak-bapak',
  'mbak mbak',
  'mbak-mbak',
  'mas mas',
  'mas-mas',
  'anak anak',
  'anak-anak',
  'orang orang',
  'orang-orang',
]);

const GENERIC_PLACEHOLDER_CUSTOMER_REGEX =
  /^(?:customer|kostumer|kastemer|kustomer|pelanggan|pembeli|konsumen|guest|tamu|orang|user|anonim|unknown|umum|penghutang|pengutang)\s*(?:#?\d+|baru|umum|ini|itu|nya)$/i;

export function isGenericPlaceholderCustomerName(rawName) {
  const cleaned = String(rawName || '')
    .trim()
    .replace(/^[\s"'`.,:;!?()[\]{}\-–—]+|[\s"'`.,:;!?()[\]{}\-–—]+$/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
  if (!cleaned || cleaned.length < 2) return true;
  if (!/\p{L}/u.test(cleaned)) return true;
  if (GENERIC_PLACEHOLDER_CUSTOMER_NAMES.has(cleaned)) return true;
  if (GENERIC_PLACEHOLDER_CUSTOMER_REGEX.test(cleaned)) return true;
  return false;
}

const PLACEHOLDER_PHONE_VALUES = new Set([
  '-',
  '--',
  '0',
  'kosong',
  'tidak ada',
  'tak ada',
  'belum ada',
  'gak ada',
  'ga ada',
  'nggak ada',
  'ngga ada',
  'tanpa nomor',
  'tanpa hp',
  'tanpa wa',
  'none',
  'null',
  'n/a',
  'na',
  'unknown',
  'belum diketahui',
  'tidak diketahui',
]);

export function isPlaceholderPhoneValue(rawPhone) {
  const trimmed = String(rawPhone || '').trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (PLACEHOLDER_PHONE_VALUES.has(lower)) return true;
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return true;
  if (/^0+$/.test(digits)) return true;
  return false;
}

export function extractPhoneNumberFromPrompt(rawPrompt) {
  const text = String(rawPrompt || '');
  if (!text) return '';
  const regex = /(?<!\d)(?:\+?62[\s.-]?8|08)(?:[\s.-]?\d){8,12}(?!\d)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const before = text.slice(Math.max(0, match.index - 6), match.index);
    if (/\brp\.?\s*$/i.test(before)) continue;
    const normalized = normalizeWhatsAppNumber(match[0]);
    if (isValidWhatsAppNumber(normalized)) {
      return normalized;
    }
  }
  return '';
}

export function isExplicitSkipCustomerPhone(rawPrompt) {
  const text = String(rawPrompt || '').trim();
  if (!text) return false;

  const phoneKeywords =
    '(?:nomor|nomer|no\\.?|hp|handphone|wa|whatsapp|telepon|telpon|telp|kontak)';
  const negWords =
    '(?:gak?|tidak|tdk|nggak?|enggak?|ngga|belum|blm|tak|belom)';

  const hasKeywordNegBefore = new RegExp(
    `\\b${negWords}\\s+(?:ada|punya|tau|tahu|hafal|inget|ingat|bawa|pakai|pake|nyimpen|simpan|pegang)\\s+${phoneKeywords}\\b`,
    'i',
  ).test(text);
  if (hasKeywordNegBefore) return true;

  const hasKeywordNegAfter = new RegExp(
    `\\b${phoneKeywords}(?:-?nya)?\\s+(?:${negWords}|kosong(?:in|kan)?|nanti|skip|menyusul|nyusul|lupa)\\b`,
    'i',
  ).test(text);
  if (hasKeywordNegAfter) return true;

  const hasKeywordSkipVerb = new RegExp(
    `\\b(?:tanpa|kosongin|kosongkan|lewati|lewatkan|skip)\\s+${phoneKeywords}\\b`,
    'i',
  ).test(text);
  if (hasKeywordSkipVerb) return true;

  const hasGeneralSkipPhrase =
    /\b(?:kosongin|kosongkan|isi\s+nanti|nanti\s+(?:saja|aja|dulu)|menyusul|nyusul|skip(?:\s+(?:aja|saja|dulu))?)\b/i.test(
      text,
    );
  if (hasGeneralSkipPhrase) return true;

  // Balasan langsung saat user ditanya nomor telepon ("Gak ada", "Dia ga punya", "Belum ada", "Lupa", "Namanya Budi, gak punya")
  if (!/\b(?:uang|duit|cash|tunai|kembalian|stok|barang|produk)\b/i.test(text)) {
    const directNoPhone = new RegExp(
      `(?:^|,\\s*|\\btapi\\s+|\\bcuma\\s+)(?:(?:oh\\s+|iya\\s+|ya\\s+)?(?:dia\\s+|orangnya\\s+|pelanggannya\\s+|beliau\\s+)?)?(?:${negWords}\\s+(?:ada|punya|tau|tahu|hafal|inget|ingat)|lupa)(?:\\s+(?:nih|sih|kok|ya|yah|bos|kak|tara|notara|aja|saja|dulu))*\\s*[.!?]*$`,
      'i',
    ).test(text);
    if (directNoPhone) return true;
  }

  return false;
}

export function validateKasbonCustomerInput({
  customerId = null,
  customerName = '',
  customerPhone = '',
  resolvedCustomer = null,
  rawPrompt = '',
  itemSummaryText = '',
  totalAmount = 0,
  allowMissingPhoneFromExistingPending = false,
} = {}) {
  const rawPhoneStr = String(customerPhone || '').trim();
  const nonPlaceholderInputPhone = isPlaceholderPhoneValue(rawPhoneStr)
    ? ''
    : rawPhoneStr;
  const fallbackPromptPhone = nonPlaceholderInputPhone
    ? ''
    : extractPhoneNumberFromPrompt(rawPrompt);

  let normalizedInputPhone = '';
  if (nonPlaceholderInputPhone) {
    const normalized = normalizeWhatsAppNumber(nonPlaceholderInputPhone);
    if (!isValidWhatsAppNumber(normalized)) {
      return {
        ok: false,
        needsClarification: true,
        code: 'INVALID_CUSTOMER_PHONE',
        missingFields: ['nomor telepon/WA'],
        message: `Format nomor telepon atau WA "${nonPlaceholderInputPhone}" belum valid (gunakan nomor Indonesia seperti 08... atau 628...). JANGAN buat kartu dulu — tanyakan ulang nomor telepon atau WA penghutang kepada user.`,
      };
    }
    normalizedInputPhone = normalized;
  } else if (fallbackPromptPhone) {
    normalizedInputPhone = fallbackPromptPhone;
  }

  const trimmedName = String(customerName || '').trim();
  const hasExplicitId = Boolean(customerId && isValidUuid(customerId));
  const nameIsInvalid =
    (!hasExplicitId && isGenericPlaceholderCustomerName(trimmedName)) ||
    (resolvedCustomer && isGenericPlaceholderCustomerName(resolvedCustomer.name));

  const contextDetail = itemSummaryText
    ? ` (${itemSummaryText}${totalAmount > 0 ? `, total ${formatRupiahPlain(totalAmount)}` : ''})`
    : '';

  if (nameIsInvalid) {
    if (normalizedInputPhone) {
      return {
        ok: false,
        needsClarification: true,
        code: 'MISSING_CUSTOMER_NAME',
        missingFields: ['nama pelanggan'],
        message: `Untuk mencatat kasbon${contextDetail}, nama asli penghutang belum disebutkan. JANGAN buat kartu dulu dan JANGAN gunakan nama generik seperti "Umum" atau "Customer" — tanyakan ke user atas nama siapa kasbon ini dicatat.`,
      };
    }
    return {
      ok: false,
      needsClarification: true,
      code: 'MISSING_CUSTOMER_IDENTITY',
      missingFields: ['nama pelanggan', 'nomor telepon/WA'],
      message: `Untuk mencatat kasbon${contextDetail}, nama asli dan nomor telepon atau WhatsApp penghutang belum disebutkan. JANGAN buat kartu dulu dan JANGAN gunakan nama generik seperti "Umum" atau "Customer" — tanyakan ke user secara ringkas dan ramah siapa nama penghutang dan berapa nomor telepon atau WA-nya.`,
    };
  }

  const effectiveName = resolvedCustomer?.name || trimmedName;
  const existingPhoneRaw = String(resolvedCustomer?.phone || '').trim();
  const existingPhone = !isPlaceholderPhoneValue(existingPhoneRaw)
    ? normalizeWhatsAppNumber(existingPhoneRaw)
    : '';
  const validExistingPhone = isValidWhatsAppNumber(existingPhone)
    ? existingPhone
    : '';

  const finalCustomerPhone = normalizedInputPhone || validExistingPhone || '';

  if (
    !finalCustomerPhone &&
    !allowMissingPhoneFromExistingPending &&
    !isExplicitSkipCustomerPhone(rawPrompt)
  ) {
    const statusDesc = resolvedCustomer
      ? `Pelanggan ${effectiveName} belum memiliki nomor telepon atau WA tersimpan di data warung`
      : `Pelanggan baru ${effectiveName} belum memiliki nomor telepon atau WA`;
    return {
      ok: false,
      needsClarification: true,
      code: 'MISSING_CUSTOMER_PHONE',
      missingFields: ['nomor telepon/WA'],
      customerName: effectiveName,
      message: `${statusDesc}. JANGAN buat kartu dulu — tanyakan nomor telepon atau WA ${effectiveName} secara ringkas dalam 1 kalimat ramah (dan beri tahu kalau belum ada boleh dikosongkan atau diisi nanti).`,
    };
  }

  return {
    ok: true,
    customerId: resolvedCustomer?.id || null,
    customerName: effectiveName,
    customerPhone: finalCustomerPhone,
  };
}

function normalizeProductCategory(rawCategory, extraCategories = []) {
  const clean = String(rawCategory || '').trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  const candidates = [...STANDARD_PRODUCT_CATEGORIES, ...extraCategories];
  const matched = candidates.find(
    (cat) => String(cat || '').trim().toLowerCase() === lower,
  );
  return matched || clean;
}

async function findPendingProductCreate(storeId, nameQuery = '') {
  const pendingRows = await listPendingActionRows(storeId);
  const createRows = pendingRows.filter(
    (row) =>
      row.toolName === 'manageProduct' &&
      row.actionPayload?.action === 'create',
  );
  if (createRows.length === 0) return null;

  const q = normalizeNameKey(nameQuery);
  if (!q) {
    return createRows.length === 1 ? createRows[0] : null;
  }

  const exact = createRows.find((row) => {
    const target = normalizeNameKey(
      row.actionPayload?.name || row.actionPayload?.productData?.name,
    );
    return target && target === q;
  });
  if (exact) return exact;

  const partial = createRows.filter((row) => {
    const target = normalizeNameKey(
      row.actionPayload?.name || row.actionPayload?.productData?.name,
    );
    return target && (target.includes(q) || q.includes(target));
  });
  return partial.length === 1 ? partial[0] : null;
}

// Groq (gpt-oss-120b) sering mengirim null untuk field opsional; gunakan .nullish() agar validasi JSON Schema tidak gagal 400.
const optStr = () => z.string().nullish();
const optIntPos = () => z.number().int().positive().nullish();
const optIntNonNeg = () => z.number().int().nonnegative().nullish();
const optBool = () => z.boolean().nullish();
const optStrArr = () => z.array(z.string()).nullish();

async function matchSupplierForProduct3Tier(storeId, product, activeSuppliers) {
  if (!product) return null;

  // 1. Prioritaskan defaultSupplierId aktif jika ada
  if (product.defaultSupplierId) {
    const directDefault = activeSuppliers.find(
      (s) => s.id === product.defaultSupplierId,
    );
    if (directDefault) return directDefault;
  }

  // 2. Tier 1: riwayat harga beli terbaru/termurah dari supplier aktif
  const priceRows = await db
    .select()
    .from(supplierPriceHistory)
    .where(
      and(
        eq(supplierPriceHistory.storeId, storeId),
        eq(supplierPriceHistory.productId, product.id),
      ),
    )
    .orderBy(desc(supplierPriceHistory.recordedAt));

  const seenSupplierIds = new Set();
  const candidates = [];
  for (const entry of priceRows) {
    if (seenSupplierIds.has(entry.supplierId)) continue;
    const sup = activeSuppliers.find((s) => s.id === entry.supplierId);
    if (!sup) continue;
    seenSupplierIds.add(entry.supplierId);
    candidates.push({
      supplier: sup,
      price: computeRefPackPrice(entry, product) ?? Number.MAX_SAFE_INTEGER,
      recordedAt: new Date(entry.recordedAt).getTime(),
    });
  }
  if (candidates.length > 0) {
    candidates.sort((a, b) =>
      a.price !== b.price ? a.price - b.price : b.recordedAt - a.recordedAt,
    );
    return candidates[0].supplier;
  }

  // 3. Tier 2: kecocokan kategori produk dengan specialtyCategories supplier
  const prodCat = String(product.category || '').trim().toLowerCase();
  if (prodCat) {
    const sectorMatch = activeSuppliers.find((sup) => {
      const cats = Array.isArray(sup.specialtyCategories)
        ? sup.specialtyCategories
        : [];
      return cats.some(
        (c) => String(c || '').trim().toLowerCase() === prodCat,
      );
    });
    if (sectorMatch) return sectorMatch;
  }

  return null;
}

async function resolveSupplier(
  storeId,
  { supplierId, supplierName, allowProductFallback = false },
) {
  const rows = await db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.storeId, storeId), eq(suppliers.isActive, true)));
  const active = rows.filter(isActiveRealSupplier);

  if (supplierId && isValidUuid(supplierId)) {
    const found = active.find((s) => s.id === supplierId.trim());
    if (found) return { supplier: found };
  }

  const rawName = String(supplierName || '').trim();
  const query = rawName.toLowerCase();
  if (query) {
    const exact = active.find((s) => s.name.trim().toLowerCase() === query);
    if (exact) return { supplier: exact };
    const partial = active.filter((s) => s.name.toLowerCase().includes(query));
    if (partial.length === 1) return { supplier: partial[0] };
    if (partial.length > 1) {
      return {
        error: `Nama supplier "${supplierName}" ambigu: ${partial.map((s) => s.name).join(', ')}.`,
      };
    }

    if (allowProductFallback) {
      const cleanedProductQuery =
        rawName
          .replace(
            /^(?:supplier|suplier|agen|distributor|pemasok)\s+(?:untuk|buat|produk|barang)?\s*/i,
            '',
          )
          .trim() || rawName;
      const prodRes = await resolveActiveProduct(storeId, {
        productName: cleanedProductQuery,
      });
      if (prodRes.product) {
        const matchedSup = await matchSupplierForProduct3Tier(
          storeId,
          prodRes.product,
          active,
        );
        if (matchedSup) {
          return {
            supplier: matchedSup,
            matchedViaProduct: prodRes.product,
          };
        }
        return {
          error: `Produk ${formatProductDisplayName(prodRes.product.name, prodRes.product.variant)} belum terhubung ke supplier aktif mana pun.`,
        };
      }
    }
  }

  return { supplier: null };
}

async function resolveActiveProduct(storeId, { productId, productName }) {
  if (productId && isValidUuid(productId)) {
    const [found] = await db
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, productId.trim()),
          eq(products.storeId, storeId),
          eq(products.isActive, true),
        ),
      )
      .limit(1);
    if (found) return { product: found };
  }

  const query = String(productName || productId || '').trim();
  if (query.length >= 2) {
    // 1. Prioritaskan kecocokan persis (case-insensitive) pada nama lengkap + varian atau SKU
    const lowerQ = query.toLowerCase().replace(/\s+/g, ' ');
    const activeRows = await db
      .select()
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.isActive, true)));

    const exactDisplayMatches = activeRows.filter(
      (p) =>
        formatProductDisplayName(p.name, p.variant).trim().toLowerCase().replace(/\s+/g, ' ') ===
          lowerQ ||
        String(p.sku || '').trim().toLowerCase() === lowerQ,
    );
    if (exactDisplayMatches.length === 1) {
      return { product: exactDisplayMatches[0] };
    }

    const exactRawNameMatches = activeRows.filter(
      (p) => p.name.trim().toLowerCase().replace(/\s+/g, ' ') === lowerQ,
    );
    if (exactRawNameMatches.length === 1) {
      return { product: exactRawNameMatches[0] };
    }
    if (exactRawNameMatches.length > 1) {
      return {
        error: `Nama produk "${query}" memiliki beberapa varian: ${exactRawNameMatches
          .map((m) => formatProductDisplayName(m.name, m.variant))
          .join(', ')}. Mohon sebutkan varian yang dimaksud.`,
      };
    }

    // 2. Fallback pencarian fuzzy pg_trgm (nama + varian & alias, termasuk stok === 0)
    const matches = await findSimilarProducts(storeId, query, { limit: 5 });
    const topClearlyWins =
      matches.length === 1 ||
      (matches.length > 1 &&
        matches[0].similarity >= 0.7 &&
        matches[0].similarity - matches[1].similarity >= 0.08);
    if (topClearlyWins) {
      const [found] = await db
        .select()
        .from(products)
        .where(
          and(
            eq(products.id, matches[0].id),
            eq(products.storeId, storeId),
            eq(products.isActive, true),
          ),
        )
        .limit(1);
      if (found) return { product: found };
    }
    if (matches.length > 1) {
      return {
        error: `Nama produk "${query}" cocok dengan beberapa barang: ${matches
          .map((m) => m.displayName || formatProductDisplayName(m.name, m.variant))
          .join(', ')}. Mohon sebutkan lebih spesifik.`,
      };
    }
  }

  return {
    error: `Produk "${productName || productId || ''}" tidak ditemukan di daftar produk aktif warung.`,
  };
}

async function resolveCustomer(storeId, { customerId, customerName }) {
  if (customerId && isValidUuid(customerId)) {
    const [found] = await db
      .select()
      .from(customers)
      .where(
        and(eq(customers.id, customerId.trim()), eq(customers.storeId, storeId)),
      )
      .limit(1);
    if (found) return { customer: found };
  }

  const nameQuery = String(customerName || '').trim().toLowerCase();
  if (nameQuery) {
    const allCustomers = await db
      .select()
      .from(customers)
      .where(eq(customers.storeId, storeId));

    const exact = allCustomers.find(
      (c) => c.name.trim().toLowerCase() === nameQuery,
    );
    if (exact) return { customer: exact };

    const partialMatches = allCustomers.filter((c) =>
      c.name.toLowerCase().includes(nameQuery),
    );
    if (partialMatches.length === 1) return { customer: partialMatches[0] };
    if (partialMatches.length > 1) {
      return {
        error: `Nama pelanggan "${customerName}" ambigu: ${partialMatches
          .map((c) => c.name)
          .join(', ')}. Mohon sebutkan nama lengkapnya.`,
      };
    }
  }

  return { customer: null };
}

async function resolveTransaction(storeId, { transactionId, transactionCode }) {
  if (transactionId && isValidUuid(transactionId)) {
    const [trx] = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.id, transactionId.trim()),
          eq(transactions.storeId, storeId),
        ),
      )
      .limit(1);
    if (trx) return trx;
  }

  const code = String(transactionCode || transactionId || '').trim().toLowerCase();
  if (code) {
    const rows = await db
      .select()
      .from(transactions)
      .where(eq(transactions.storeId, storeId))
      .orderBy(desc(transactions.createdAt))
      .limit(100);
    const matched = rows.find(
      (r) => String(r.transactionCode || '').toLowerCase() === code,
    );
    if (matched) return matched;
  }

  return null;
}

async function resolvePurchaseOrder(storeId, { purchaseOrderId, poCode }) {
  if (purchaseOrderId && isValidUuid(purchaseOrderId)) {
    const [po] = await db
      .select()
      .from(purchaseOrders)
      .where(
        and(
          eq(purchaseOrders.id, purchaseOrderId.trim()),
          eq(purchaseOrders.storeId, storeId),
        ),
      )
      .limit(1);
    if (po) return po;
  }

  const code = String(poCode || purchaseOrderId || '').trim().toLowerCase();
  if (code) {
    const rows = await db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.storeId, storeId))
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(100);
    const matched = rows.find(
      (r) => String(r.poCode || '').toLowerCase() === code,
    );
    if (matched) return matched;
  }

  return null;
}

export function computeRefPackPrice(
  historyEntry,
  product,
  {
    purchaseUnitOverride = null,
    unitsPerPurchaseOverride = null,
    conversionUnknown = false,
  } = {},
) {
  if (!historyEntry) return null;
  const price = Number(historyEntry.unitPrice || 0);
  const effectivePackUnit =
    purchaseUnitOverride || product.packUnit || product.unit;
  const packConversion = Math.max(
    1,
    Number(unitsPerPurchaseOverride || product.packConversion || 1),
  );
  const entryLabel = normalizeWarungUnit(historyEntry.unitLabel);
  const packLabel = normalizeWarungUnit(effectivePackUnit);
  const baseLabel = normalizeWarungUnit(product.unit);

  if (!packLabel || isEquivalentUnit(entryLabel, packLabel)) return price;
  if (isEquivalentUnit(entryLabel, baseLabel)) {
    if (isEquivalentUnit(packLabel, baseLabel)) return price;
    if (!conversionUnknown && packConversion > 1) return price * packConversion;
    return null;
  }
  return null;
}

export function buildWaPoDraft(storeName, supplierName, items, estimatedTotal) {
  const hasMissingPrice = items.some(
    (it) => it.unitPriceEstimate === null || it.unitPriceEstimate === undefined,
  );
  const lines = items.map((it) => {
    const showConversion =
      !it.conversionUnknown &&
      Number(it.unitsPerPurchase || 1) > 1 &&
      !isEquivalentUnit(it.purchaseUnit, it.sellUnit);
    return showConversion
      ? `- ${it.productName}: ${it.qtyPacks} ${it.purchaseUnit} (${it.qtyPacks * it.unitsPerPurchase} ${it.sellUnit})`
      : `- ${it.productName}: ${it.qtyPacks} ${it.purchaseUnit}`;
  });
  const closing = hasMissingPrice
    ? 'Mohon info total harga terbaru dan jadwal kirim ya. Terima kasih.'
    : `Estimasi total sekitar ${formatRupiahPlain(estimatedTotal)}. Mohon konfirmasi ketersediaan dan jadwal kirim ya. Terima kasih.`;

  return `Halo ${supplierName}, saya dari ${storeName} mau pesan:\n${lines.join('\n')}\n${closing}`;
}

export async function createSendPurchaseOrderWaPendingAction({
  store,
  purchaseOrderId = null,
  poCode = null,
  waMessage = null,
  inputSource = 'text',
  rawPrompt = '',
}) {
  const storeId = store.id;
  let po = await resolvePurchaseOrder(storeId, { purchaseOrderId, poCode });

  // Fallback: jika kode tidak diberikan, cari draf PO terbaru yang masih berstatus draft
  if (!po && !purchaseOrderId && !poCode) {
    const [latestDraft] = await db
      .select()
      .from(purchaseOrders)
      .where(
        and(
          eq(purchaseOrders.storeId, storeId),
          eq(purchaseOrders.status, 'draft'),
        ),
      )
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(1);
    po = latestDraft || null;
  }

  if (!po) {
    return {
      error: 'Purchase Order tidak ditemukan. Buat draf PO terlebih dahulu.',
    };
  }
  if (po.status !== 'draft') {
    return {
      error: `Pesanan ${po.poCode} tidak berstatus draft (status saat ini: ${po.status}).`,
    };
  }

  const [supplier] = await db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.id, po.supplierId), eq(suppliers.storeId, storeId)))
    .limit(1);

  if (!supplier || !isActiveRealSupplier(supplier)) {
    return {
      error: 'Supplier pada PO ini tidak aktif atau tidak memiliki nomor WhatsApp.',
    };
  }

  const finalWaMessage =
    waMessage && waMessage.trim() ? waMessage.trim() : po.waMessageDraft;

  const { card, deduplicated, updated } = await createPendingAction({
    storeId,
    toolName: 'sendPurchaseOrderWA',
    riskLevel: 'high',
    inputSource,
    rawPrompt,
    referenceCode: po.poCode,
    actionSummary: `Kirim WA ${po.poCode} ke ${supplier.name}`,
    reasoning:
      'Mengirim pesan WhatsApp ke supplier adalah aksi eksternal berisiko tinggi sehingga wajib verifikasi PIN 6 digit.',
    actionPayload: {
      toolName: 'sendPurchaseOrderWA',
      purchaseOrderId: po.id,
      poCode: po.poCode,
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierPhone: supplier.whatsappNumber,
      waMessageOverride:
        waMessage && waMessage.trim() ? waMessage.trim() : null,
      waMessage: finalWaMessage,
      cardTitle: `Kirim WA ${po.poCode}`,
      cardDescription: `Mengirim pesanan ke WhatsApp ${supplier.name} (mode ${store.waMode}).`,
      primaryLabel: 'Konfirmasi dengan PIN',
      cardArgs: {
        purchaseOrderId: po.id,
        poCode: po.poCode,
        supplierName: supplier.name,
        supplierPhone: supplier.whatsappNumber,
        waMessage: finalWaMessage,
        estimatedTotal: Number(po.estimatedTotal || 0),
      },
    },
    payloadBefore: {
      poCode: po.poCode,
      status: po.status,
    },
  });

  return { card, deduplicated, updated, po, supplier };
}

export function createWriteTools({
  store,
  inputSource,
  rawPrompt,
  executedTools,
  collectedPendingCards,
  resolvedPendingEvents = null,
  includeResolvePending = true,
}) {
  const storeId = store.id;

  const upsertCollectedCard = (card) => {
    const idx = collectedPendingCards.findIndex(
      (c) => c.toolCallId === card.toolCallId,
    );
    if (idx >= 0) {
      collectedPendingCards[idx] = card;
    } else {
      collectedPendingCards.push(card);
    }
  };

  const registerPending = async (config) => {
    const { card, deduplicated, updated } = await createPendingAction({
      storeId,
      inputSource,
      rawPrompt,
      ...config,
    });
    upsertCollectedCard({
      ...card,
      deduplicated: Boolean(deduplicated),
      updated: Boolean(updated),
    });
    return {
      status: 'pending_hitl',
      deduplicated: Boolean(deduplicated),
      updated: Boolean(updated),
      risk: card.riskLevel,
      title: card.title,
      note: updated
        ? card.riskLevel === 'high'
          ? 'Kartu pending yang sama SUDAH diperbarui dengan data terbaru. Wajib PIN 6 digit di layar.'
          : 'Kartu pending yang sama SUDAH diperbarui dengan data terbaru. Minta user cek lalu konfirmasi atau ucapkan oke.'
        : deduplicated
          ? 'Kartu pending yang sama SUDAH ada di layar tanpa perubahan baru. JANGAN buat duplikat; minta user mengonfirmasi kartu tersebut.'
          : card.riskLevel === 'high'
            ? 'BELUM dijalankan. Wajib PIN 6 digit di layar.'
            : 'BELUM disimpan. Minta konfirmasi atau ucapkan oke.',
    };
  };

  return {
    // ── RESOLUSI KARTU PENDING (FALLBACK KONFIRMASI / BATAL CERDAS) ────
    ...(includeResolvePending
      ? {
          resolvePendingAction: tool({
            description:
              'HANYA panggil tool ini jika user secara JELAS menyatakan setuju/konfirmasi untuk menyimpan kartu pending yang sudah ada ATAU secara JELAS meminta membatalkan kartu pending. DILARANG memanggil saat user bertanya, meminta perubahan/revisi data, ragu-ragu, atau memberi perintah baru tanpa persetujuan eksplisit. GUARDRAIL MUTLAK: kartu risiko high TIDAK PERNAH bisa di-approve lewat tool ini (wajib PIN 6 digit di layar).',
            inputSchema: z.object({
              decision: z.enum(['approve', 'reject']),
              scope: z
                .enum(['latest_batch', 'all', 'specific'])
                .nullish()
                .describe(
                  'latest_batch = kartu dari giliran terakhir (default), all = semua kartu pending, specific = kartu tertentu sesuai targetName.',
                ),
              targetName: optStr().describe(
                'Nama produk, supplier, pelanggan, atau judul kartu jika scope="specific".',
              ),
            }),
            execute: async ({ decision, scope, targetName }) => {
              executedTools.push('resolvePendingAction');
              const promptStr = String(rawPrompt || '').trim();
              const isQuestionPrompt =
                promptStr.includes('?') ||
                /^(?:apa|apakah|berapa|gimana|bagaimana|kenapa|mengapa|siapa|kapan|mana)\b/i.test(
                  promptStr,
                );
              if (isQuestionPrompt) {
                return {
                  status: 'validation_error',
                  message:
                    'Pesan user adalah pertanyaan, bukan persetujuan atau pembatalan. Jawab pertanyaan user tanpa mengeksekusi atau membatalkan kartu pending.',
                };
              }

              if (
                decision === 'approve' &&
                scope !== 'specific' &&
                /\b(?:ganti|ubah|revisi|edit|koreksi|salah|keliru|belum|kurang)\b/i.test(
                  promptStr,
                )
              ) {
                return {
                  status: 'validation_error',
                  message:
                    'User tampak ingin merevisi atau mengoreksi data kartu, bukan menyetujui langsung. Panggil write tool terkait untuk memperbarui kartu atau tanyakan detail perubahannya.',
                };
              }

              const pendingRows = await listPendingActionRows(storeId);
              if (pendingRows.length === 0) {
                return {
                  status: 'validation_error',
                  message: 'Saat ini tidak ada kartu konfirmasi yang sedang menunggu.',
                };
              }

              const effectiveScope =
                scope || (targetName ? 'specific' : 'latest_batch');
              let targetRows = [];

              if (effectiveScope === 'all') {
                targetRows = [...pendingRows];
              } else if (
                effectiveScope === 'specific' &&
                String(targetName || '').trim()
              ) {
                const needle = String(targetName).trim().toLowerCase();
                targetRows = pendingRows.filter((row) => {
                  const p =
                    row.actionPayload && typeof row.actionPayload === 'object'
                      ? row.actionPayload
                      : {};
                  const haystack = [
                    row.actionSummary,
                    p.cardTitle,
                    p.name,
                    p.productName,
                    p.supplierName,
                    p.customerName,
                    p.productData?.name,
                  ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                  return haystack.includes(needle);
                });
                if (targetRows.length === 0) {
                  return {
                    status: 'validation_error',
                    message: `Kartu pending untuk "${targetName}" tidak ditemukan di antrean saat ini.`,
                  };
                }
              } else {
                const latest = pendingRows[0];
                const latestTs = latest.createdAt
                  ? new Date(latest.createdAt).getTime()
                  : Date.now();
                const latestPrompt = String(latest.rawPrompt || '')
                  .trim()
                  .toLowerCase();
                targetRows = pendingRows.filter((row) => {
                  if (row.id === latest.id) return true;
                  const rowTs = row.createdAt
                    ? new Date(row.createdAt).getTime()
                    : 0;
                  const diffMs = Math.abs(latestTs - rowTs);
                  const rowPrompt = String(row.rawPrompt || '')
                    .trim()
                    .toLowerCase();
                  if (
                    latestPrompt &&
                    rowPrompt &&
                    rowPrompt === latestPrompt &&
                    diffMs <= 60_000
                  ) {
                    return true;
                  }
                  return diffMs <= 15_000;
                });
              }

              if (decision === 'reject') {
                const cancelled = [];
                for (const row of [...targetRows].reverse()) {
                  try {
                    const rej = await rejectPendingAction(storeId, row);
                    cancelled.push(rej);
                    if (resolvedPendingEvents?.cancelled) {
                      resolvedPendingEvents.cancelled.push(rej);
                    }
                  } catch (err) {
                    console.error(
                      'resolvePendingAction reject error:',
                      err?.message || err,
                    );
                  }
                }
                return {
                  status: 'resolved',
                  decision: 'reject',
                  count: cancelled.length,
                  message:
                    cancelled.length === 1
                      ? cancelled[0].reply
                      : `${cancelled.length} kartu konfirmasi berhasil dibatalkan.`,
                };
              }

              // decision === 'approve': GUARDRAIL KETAT, lewati semua high-risk
              const executableRows = targetRows
                .filter((r) => r.riskLevel === 'low' || r.riskLevel === 'medium')
                .reverse();
              const skippedHighRows = targetRows
                .filter((r) => r.riskLevel === 'high')
                .reverse();

              if (executableRows.length === 0) {
                return {
                  status: 'validation_error',
                  requiresPin: true,
                  message:
                    'Kartu konfirmasi tersebut berisiko tinggi sehingga tidak bisa disetujui lewat suara atau chat. Minta user memeriksa kartu di layar dan memasukkan PIN 6 digit.',
                };
              }

              const approvalMethod =
                inputSource === 'voice' ? 'voice_ok' : 'direct_click';
              const executed = [];
              const errors = [];

              for (const row of executableRows) {
                try {
                  const resExec = await executePendingAction(storeId, row, {
                    approvalMethod,
                  });
                  executed.push(resExec);
                  if (resolvedPendingEvents?.executed) {
                    resolvedPendingEvents.executed.push(resExec);
                  }
                } catch (err) {
                  errors.push(err?.message || 'Gagal mengeksekusi tindakan.');
                }
              }

              const resultsSummary = executed
                .map((e) => e.executionResult)
                .filter(Boolean)
                .join(' ');
              const highNote =
                skippedHighRows.length > 0
                  ? ` Ada ${skippedHighRows.length} aksi berisiko tinggi yang dilewati karena wajib verifikasi PIN 6 digit di layar.`
                  : '';
              const errNote =
                errors.length > 0 ? ` Gagal: ${errors.join(' ')}` : '';

              return {
                status: 'resolved',
                decision: 'approve',
                count: executed.length,
                skippedHighCount: skippedHighRows.length,
                message: `${resultsSummary}${errNote}${highNote}`.trim(),
              };
            },
          }),
        }
      : {}),

    // ── RISIKO RENDAH ──────────────────────────────────────────────────
    recordSale: tool({
      description:
        'HITL low: catat penjualan (tunai/kasbon). Isi unit jika user menyebut satuan kemasan grosir (mis. dus/slop/pak). Untuk kasbon, WAJIB sertakan customerName asli (JANGAN isi "Umum"/"Customer"/"Pelanggan") dan customerPhone untuk pelanggan baru atau yang belum punya WA kecuali user eksplisit bilang belum ada/kosongkan.',
      inputSchema: z.object({
        paymentMethod: z.enum(['tunai', 'kasbon']),
        items: z
          .array(
            z.object({
              productName: z.string(),
              qty: z.number().int().positive(),
              unit: optStr().describe(
                'Satuan jika user menyebut kemasan grosir seperti dus, slop, pak, atau renceng.',
              ),
            }),
          )
          .min(1),
        customerName: optStr().describe(
          'Nama asli pelanggan (wajib untuk kasbon; dilarang memakai placeholder seperti Umum, Customer, Pelanggan, atau Pembeli).',
        ),
        customerPhone: optStr().describe(
          'Nomor telepon atau WhatsApp pelanggan kasbon (mis. 0812... atau 62812...). Wajib diisi untuk pelanggan baru atau yang belum punya nomor WA, kecuali user eksplisit menyatakan belum ada/kosongkan.',
        ),
        notes: optStr(),
      }),
      execute: async ({
        paymentMethod,
        items,
        customerId,
        customerName,
        customerPhone,
        notes,
      }) => {
        executedTools.push('recordSale');

        const incomingById = new Map();
        for (const reqItem of items) {
          const resolved = await resolveActiveProduct(storeId, reqItem);
          if (resolved.error) {
            return { status: 'validation_error', message: resolved.error };
          }
          const prod = resolved.product;
          let effectiveQty = Number(reqItem.qty);
          const reqUnit = normalizeWarungUnit(reqItem.unit);
          if (reqUnit && !isEquivalentUnit(reqUnit, prod.unit)) {
            if (
              prod.packUnit &&
              isEquivalentUnit(reqUnit, prod.packUnit) &&
              Number(prod.packConversion || 1) > 1
            ) {
              effectiveQty = effectiveQty * Number(prod.packConversion);
            } else if (WHOLESALE_PACK_UNITS.has(reqUnit)) {
              const prodLabel = formatProductDisplayName(prod.name, prod.variant);
              return {
                status: 'validation_error',
                message: `Produk ${prodLabel} belum memiliki pengaturan isi per ${reqUnit} (satuan jualnya ${prod.unit}). Tanyakan ke user 1 ${reqUnit} ${prodLabel} isinya berapa ${prod.unit} supaya jumlah penjualan dan stoknya tepat.`,
              };
            }
          }
          const prev = incomingById.get(prod.id);
          incomingById.set(prod.id, {
            product: prod,
            qty: (prev?.qty || 0) + effectiveQty,
          });
        }

        // Server-side additive merge: jika ada kartu recordSale pending dan prompt user bersifat aditif
        // (mis. "sama Indomie Goreng 1 ya", "tambah Aqua Sedang 1"), pertahankan item lama yang mungkin
        // tidak ikut dikirim LLM agar tidak pernah hilang tertimpa.
        let effectivePaymentMethod = paymentMethod;
        let effectiveCustomerId = customerId;
        let effectiveCustomerName = customerName;
        let effectiveCustomerPhone = customerPhone;
        let effectiveNotes = notes;
        let allowMissingPhoneFromExistingPending = false;
        const mergedById = new Map();

        const promptStr = String(rawPrompt || '').trim();
        const isReplacementPrompt =
          /\b(?:ganti|ubah|revisi|koreksi|bukan|hapus|kurangi|cancel|batal|jadinya)\b/i.test(
            promptStr,
          );
        const isAdditiveSalePrompt =
          !isReplacementPrompt &&
          /^(?:(?:oh\s+iya|eh|iya|ya|oke|ok|jarvis|vis)\s*,?\s*)?(?:sama|tambah(?:in|kan)?|nambah(?:in)?|plus|sekalian|dan(?:\s+juga)?|juga|trus|terus|satu\s+lagi|ada\s+lagi)\b/i.test(
            promptStr,
          );

        let activePendingSale = null;
        if (isAdditiveSalePrompt || effectivePaymentMethod === 'kasbon') {
          const pendingRows = await listPendingActionRows(storeId);
          activePendingSale =
            pendingRows.find((r) => r.toolName === 'recordSale') || null;
        }
        const prevPayload =
          activePendingSale?.actionPayload &&
          typeof activePendingSale.actionPayload === 'object'
            ? activePendingSale.actionPayload
            : null;

        if (isAdditiveSalePrompt && prevPayload) {
          const prevItems = Array.isArray(prevPayload.items)
            ? prevPayload.items
            : [];

          for (const prevItem of prevItems) {
            const prevProdId = String(prevItem?.productId || '').trim();
            const prevQty = Number(prevItem?.qty || 0);
            if (!prevProdId || prevQty <= 0 || incomingById.has(prevProdId)) {
              continue;
            }
            const resolvedPrev = await resolveActiveProduct(storeId, {
              productId: prevProdId,
            });
            if (resolvedPrev.product) {
              mergedById.set(resolvedPrev.product.id, {
                product: resolvedPrev.product,
                qty: prevQty,
              });
            }
          }

          if (
            prevPayload.paymentMethod === 'kasbon' &&
            effectivePaymentMethod === 'tunai' &&
            !/\b(?:tunai|cash)\b/i.test(promptStr)
          ) {
            effectivePaymentMethod = 'kasbon';
            if (!effectiveCustomerId && prevPayload.customerId) {
              effectiveCustomerId = prevPayload.customerId;
            }
            if (!effectiveCustomerName && prevPayload.customerName) {
              effectiveCustomerName = prevPayload.customerName;
            }
            if (!effectiveCustomerPhone && prevPayload.customerPhone) {
              effectiveCustomerPhone = prevPayload.customerPhone;
            }
          }
          if (!effectiveNotes && prevPayload.notes) {
            effectiveNotes = prevPayload.notes;
          }
        }

        // Jika merevisi kartu pending kasbon untuk pelanggan yang SAMA, pertahankan nomor HP sebelumnya
        // dan jangan menanyakan ulang nomor HP yang sebelumnya memang sudah disetujui kosong.
        if (
          effectivePaymentMethod === 'kasbon' &&
          prevPayload?.paymentMethod === 'kasbon'
        ) {
          const prevNameKey = normalizeNameKey(prevPayload.customerName);
          const currNameKey = normalizeNameKey(effectiveCustomerName);
          const samePendingCustomer =
            (effectiveCustomerId &&
              prevPayload.customerId &&
              effectiveCustomerId === prevPayload.customerId) ||
            (prevNameKey && (!currNameKey || prevNameKey === currNameKey));

          if (samePendingCustomer) {
            if (!effectiveCustomerName && prevPayload.customerName) {
              effectiveCustomerName = prevPayload.customerName;
            }
            if (!effectiveCustomerId && prevPayload.customerId) {
              effectiveCustomerId = prevPayload.customerId;
            }
            if (!effectiveCustomerPhone && prevPayload.customerPhone) {
              effectiveCustomerPhone = prevPayload.customerPhone;
            }
            allowMissingPhoneFromExistingPending = true;
          }
        }

        for (const [prodId, entry] of incomingById.entries()) {
          mergedById.set(prodId, entry);
        }

        const preparedItems = [];
        let totalAmount = 0;
        let totalCost = 0;

        for (const { product, qty } of mergedById.values()) {
          const prodLabel = formatProductDisplayName(product.name, product.variant);
          if (product.stock < qty) {
            return {
              status: 'validation_error',
              message: `Stok ${prodLabel} tidak cukup. Tersedia ${product.stock} ${product.unit}, diminta ${qty} ${product.unit}.`,
            };
          }
          const sellPrice = Number(product.sellPrice);
          const costPrice = Number(product.costPrice);
          const subtotal = sellPrice * qty;
          totalAmount += subtotal;
          totalCost += costPrice * qty;
          preparedItems.push({
            productId: product.id,
            productName: prodLabel,
            sellUnit: product.unit,
            qty,
            sellPrice,
            costPrice,
            subtotal,
            stockBefore: Number(product.stock),
            stockAfter: Number(product.stock) - qty,
          });
        }

        const itemSummaryText = preparedItems
          .map((i) => `${i.productName} ${i.qty} ${i.sellUnit}`)
          .join(', ');

        let resolvedCustomer = null;
        let validatedKasbonCustomer = null;
        if (effectivePaymentMethod === 'kasbon') {
          const hasValidLookupName =
            Boolean(effectiveCustomerName?.trim()) &&
            !isGenericPlaceholderCustomerName(effectiveCustomerName);
          if (effectiveCustomerId || hasValidLookupName) {
            const custResult = await resolveCustomer(storeId, {
              customerId: effectiveCustomerId,
              customerName: hasValidLookupName ? effectiveCustomerName : '',
            });
            if (custResult.error) {
              return { status: 'validation_error', message: custResult.error };
            }
            resolvedCustomer = custResult.customer;
          }

          validatedKasbonCustomer = validateKasbonCustomerInput({
            customerId: effectiveCustomerId,
            customerName: effectiveCustomerName,
            customerPhone: effectiveCustomerPhone,
            resolvedCustomer,
            rawPrompt,
            itemSummaryText,
            totalAmount,
            allowMissingPhoneFromExistingPending,
          });

          if (!validatedKasbonCustomer.ok) {
            return {
              status: 'validation_error',
              needsClarification: Boolean(validatedKasbonCustomer.needsClarification),
              code: validatedKasbonCustomer.code,
              missingFields: validatedKasbonCustomer.missingFields,
              message: validatedKasbonCustomer.message,
            };
          }
        }

        const isKasbon = effectivePaymentMethod === 'kasbon';
        const effectiveCustName = isKasbon
          ? validatedKasbonCustomer.customerName
          : '';
        const effectiveCustPhone = isKasbon
          ? validatedKasbonCustomer.customerPhone
          : '';
        const actionSummary = isKasbon
          ? `Catat kasbon ${effectiveCustName}: ${itemSummaryText} (${formatRupiahPlain(totalAmount)})`
          : `Catat penjualan tunai: ${itemSummaryText} (${formatRupiahPlain(totalAmount)})`;

        return registerPending({
          toolName: 'recordSale',
          riskLevel: 'low',
          actionSummary,
          reasoning: `Validasi stok lolos. ${isKasbon ? `Akan menambah saldo kasbon ${effectiveCustName}${effectiveCustPhone ? ` (${effectiveCustPhone})` : ''}.` : 'Akan masuk ke kas tunai hari ini.'}`,
          actionPayload: {
            toolName: 'recordSale',
            paymentMethod: effectivePaymentMethod,
            items: preparedItems.map((i) => ({
              productId: i.productId,
              qty: i.qty,
            })),
            customerId: isKasbon ? validatedKasbonCustomer.customerId : null,
            customerName: isKasbon ? effectiveCustName : '',
            customerPhone: isKasbon ? effectiveCustPhone : '',
            totalAmount,
            totalCost,
            notes: effectiveNotes ? String(effectiveNotes).trim() : '',
            cardTitle: isKasbon
              ? `Catat Kasbon · ${effectiveCustName}`
              : 'Catat Penjualan Tunai',
            cardDescription: `${itemSummaryText} · Total ${formatRupiahPlain(totalAmount)}`,
            primaryLabel: 'OK / Simpan',
            cardArgs: {
              paymentMethod: effectivePaymentMethod,
              customerId: isKasbon ? validatedKasbonCustomer.customerId : null,
              customerName: effectiveCustName || undefined,
              customerPhone: isKasbon && effectiveCustPhone ? effectiveCustPhone : undefined,
              items: preparedItems,
              totalAmount,
              notes: effectiveNotes ? String(effectiveNotes).trim() : '',
            },
          },
          payloadBefore: {
            products: preparedItems.map((i) => ({
              productId: i.productId,
              productName: i.productName,
              stock: i.stockBefore,
            })),
          },
        });
      },
    }),

    recordKasbonPayment: tool({
      description: 'HITL low: bayar/cicilan kasbon.',
      inputSchema: z.object({
        customerName: z.string(),
        amount: z.number().int().positive(),
        notes: optStr(),
      }),
      execute: async ({ customerId, customerName, amount, notes }) => {
        executedTools.push('recordKasbonPayment');

        const custRes = await resolveCustomer(storeId, { customerId, customerName });
        if (custRes.error) {
          return { status: 'validation_error', message: custRes.error };
        }
        if (!custRes.customer) {
          return {
            status: 'validation_error',
            message: `Pelanggan "${customerName || customerId || ''}" tidak ditemukan.`,
          };
        }

        const kasbonSummary = await getKasbonSummary(storeId, { filter: 'all' });
        const custSummary = kasbonSummary.customers.find(
          (c) => c.id === custRes.customer.id,
        );
        const beforeBalance = Number(custSummary?.remainingBalance || 0);

        if (beforeBalance <= 0) {
          return {
            status: 'validation_error',
            message: `${custRes.customer.name} tidak memiliki kasbon aktif saat ini.`,
          };
        }

        const payAmount = Math.floor(Number(amount));
        if (payAmount > beforeBalance) {
          return {
            status: 'validation_error',
            message: `Nominal ${formatRupiahPlain(payAmount)} melebihi sisa kasbon ${custRes.customer.name} yaitu ${formatRupiahPlain(beforeBalance)}.`,
          };
        }

        const afterBalance = beforeBalance - payAmount;
        const actionSummary = `Catat bayar kasbon ${custRes.customer.name} sebesar ${formatRupiahPlain(payAmount)}`;

        return registerPending({
          toolName: 'recordKasbonPayment',
          riskLevel: 'low',
          actionSummary,
          reasoning: `Pembayaran FIFO terhadap nota kasbon aktif ${custRes.customer.name}. Sisa menjadi ${formatRupiahPlain(afterBalance)}.`,
          actionPayload: {
            toolName: 'recordKasbonPayment',
            customerId: custRes.customer.id,
            customerName: custRes.customer.name,
            amount: payAmount,
            beforeBalance,
            afterBalance,
            notes: notes ? String(notes).trim() : 'Pembayaran kasbon via Notara',
            cardTitle: `Bayar Kasbon · ${custRes.customer.name}`,
            cardDescription:
              afterBalance === 0
                ? `Pelunasan penuh sebesar ${formatRupiahPlain(payAmount)}`
                : `Cicilan ${formatRupiahPlain(payAmount)}, sisa ${formatRupiahPlain(afterBalance)}`,
            primaryLabel: 'OK / Simpan',
            cardArgs: {
              customerId: custRes.customer.id,
              customerName: custRes.customer.name,
              amount: payAmount,
              beforeBalance,
              afterBalance,
            },
          },
          payloadBefore: {
            customerId: custRes.customer.id,
            customerName: custRes.customer.name,
            remainingBalance: beforeBalance,
          },
        });
      },
    }),

    // ── RISIKO SEDANG ──────────────────────────────────────────────────
    prepareStockOpname: tool({
      description:
        'HITL medium: WAJIB untuk semua revisi/koreksi/ubah jumlah stok fisik di rak (termasuk stok 0, mis. "revisi stok jadi 3", "ubah stok jadi 10", "masih ada 3 di rak", "stok opname"). BUKAN manageProduct.',
      inputSchema: z.object({
        items: z
          .array(
            z.object({
              productId: optStr(),
              productName: optStr(),
              physicalStock: z.number().int().min(0),
              reason: optStr(),
            }),
          )
          .min(1)
          .nullish(),
        productId: optStr(),
        productName: optStr(),
        physicalStock: optIntNonNeg(),
        reason: optStr(),
      }),
      execute: async ({ items, productId, productName, physicalStock, reason }) => {
        executedTools.push('prepareStockOpname');

        const rawItems =
          Array.isArray(items) && items.length > 0
            ? items
            : (productName || productId) && physicalStock != null
              ? [{ productId, productName, physicalStock, reason }]
              : [];

        if (rawItems.length === 0) {
          return {
            status: 'validation_error',
            message:
              'Sebutkan produk dan jumlah stok fisik baru (bilangan bulat minimal 0) untuk revisi stok opname.',
          };
        }

        const seen = new Set();
        const opnameItems = [];
        const changes = [];
        const impacts = [];

        for (const reqItem of rawItems) {
          if (!reqItem?.productName && !reqItem?.productId) {
            return {
              status: 'validation_error',
              message: 'Nama atau ID produk wajib diisi untuk revisi stok opname.',
            };
          }
          const parsedStock = Number(reqItem.physicalStock);
          if (!Number.isInteger(parsedStock) || parsedStock < 0) {
            return {
              status: 'validation_error',
              message: 'Jumlah stok fisik (physicalStock) harus berupa bilangan bulat minimal 0.',
            };
          }

          const resolved = await resolveActiveProduct(storeId, {
            productId: reqItem.productId,
            productName: reqItem.productName,
          });
          if (resolved.error) {
            const pendingCreate = await findPendingProductCreate(
              storeId,
              reqItem.productName || reqItem.productId,
            );
            if (pendingCreate) {
              const pendingName =
                pendingCreate.actionPayload?.name ||
                pendingCreate.actionPayload?.productData?.name ||
                reqItem.productName;
              return {
                status: 'validation_error',
                message: `Produk "${pendingName}" belum tersimpan di katalog karena masih ada di kartu Pending Tambah Produk. Panggil manageProduct dengan action "create" untuk memperbarui stok awal pada kartu pending tersebut.`,
              };
            }
            return { status: 'validation_error', message: resolved.error };
          }
          const prod = resolved.product;
          if (seen.has(prod.id)) continue;
          seen.add(prod.id);

          const beforeQty = Number(prod.stock ?? 0);
          const afterQty = Math.max(0, Math.floor(parsedStock));
          const diff = afterQty - beforeQty;
          const diffText = diff >= 0 ? `+${diff}` : `${diff}`;
          const cleanReason =
            (reqItem.reason && String(reqItem.reason).trim()) ||
            (reason && String(reason).trim()) ||
            'penyesuaian_fisik';

          const prodLabel = formatProductDisplayName(prod.name, prod.variant);
          opnameItems.push({
            productId: prod.id,
            physicalStock: afterQty,
            reason: cleanReason,
          });
          changes.push({
            productId: prod.id,
            productName: prodLabel,
            sellUnit: prod.unit,
            beforeQty,
            afterQty,
            diff,
          });
          impacts.push(
            `${prodLabel}: ${beforeQty} -> ${afterQty} ${prod.unit} (selisih ${diffText})`,
          );
        }

        const actionSummary = `Stok opname ${changes.length} produk (${changes
          .map((c) => c.productName)
          .join(', ')})`;

        return registerPending({
          toolName: 'prepareStockOpname',
          riskLevel: 'medium',
          actionSummary,
          reasoning:
            'Penyesuaian stok fisik akan menimpa stok sistem dan dicatat ke riwayat stok opname.',
          actionPayload: {
            toolName: 'prepareStockOpname',
            items: opnameItems,
            cardTitle: 'Konfirmasi Stok Opname',
            cardDescription: `Menyesuaikan stok fisik ${changes.length} barang di sistem.`,
            primaryLabel: 'Konfirmasi Opname',
            cardArgs: {
              changes,
              impacts,
            },
          },
          payloadBefore: {
            stocks: changes.map((c) => ({
              productId: c.productId,
              productName: c.productName,
              systemStock: c.beforeQty,
            })),
          },
        });
      },
    }),

    prepareTransactionCorrection: tool({
      description: 'HITL medium: koreksi nota transaksi.',
      inputSchema: z.object({
        transactionCode: z.string(),
        items: z
          .array(
            z.object({
              productName: z.string(),
              qty: z.number().int().min(0),
            }),
          )
          .nullish(),
        paymentMethod: z.enum(['tunai', 'kasbon']).nullish(),
        customerName: optStr().describe(
          'Nama asli pelanggan jika mengubah ke kasbon atau mengganti pelanggan kasbon.',
        ),
        customerPhone: optStr().describe(
          'Nomor telepon/WA pelanggan jika mengubah ke kasbon untuk pelanggan baru atau yang belum punya WA.',
        ),
        notes: optStr(),
        reason: optStr(),
      }),
      execute: async ({
        transactionId,
        transactionCode,
        items,
        paymentMethod,
        customerId,
        customerName,
        customerPhone,
        notes,
        reason,
      }) => {
        executedTools.push('prepareTransactionCorrection');

        const existingTrx = await resolveTransaction(storeId, {
          transactionId,
          transactionCode,
        });
        if (!existingTrx) {
          return {
            status: 'validation_error',
            message: 'Transaksi yang dimaksud tidak ditemukan. Sebutkan kode nota yang benar.',
          };
        }
        if (existingTrx.status === 'dibatalkan') {
          return {
            status: 'validation_error',
            message: `Transaksi ${existingTrx.transactionCode} sudah dibatalkan sehingga tidak bisa dikoreksi.`,
          };
        }
        if (
          existingTrx.type === 'kasbon_payment' &&
          (items != null || paymentMethod != null)
        ) {
          return {
            status: 'validation_error',
            message: 'Koreksi item/metode bayar tidak berlaku untuk catatan pembayaran kasbon.',
          };
        }

        const existingItems = await db
          .select()
          .from(transactionItems)
          .where(eq(transactionItems.transactionId, existingTrx.id));

        const existingByProd = new Map(existingItems.map((i) => [i.productId, i]));
        const changes = [];
        const impacts = [];
        let nextTotalAmount = Number(existingTrx.totalAmount);
        let correctedItemsPayload = undefined;

        if (Array.isArray(items)) {
          const newQtyByProd = new Map();
          for (const reqItem of items) {
            const resolved = await resolveActiveProduct(storeId, reqItem);
            if (resolved.error) {
              return { status: 'validation_error', message: resolved.error };
            }
            newQtyByProd.set(resolved.product.id, Number(reqItem.qty));
          }

          // Jika user hanya menyebutkan 1 barang yang diubah pada nota multi-item,
          // pertahankan item lain yang tidak disebutkan agar koreksi tidak menghapusnya.
          for (const oldItem of existingItems) {
            if (!newQtyByProd.has(oldItem.productId)) {
              newQtyByProd.set(oldItem.productId, Number(oldItem.qty));
            }
          }

          const finalItems = [...newQtyByProd.entries()]
            .filter(([, q]) => q > 0)
            .map(([pid, qty]) => ({ productId: pid, qty }));

          if (existingItems.length > 0 && finalItems.length === 0) {
            return {
              status: 'validation_error',
              message:
                'Koreksi menyisakan 0 item. Jika ingin membatalkan seluruh nota, gunakan cancelTransaction.',
            };
          }

          const allIds = [
            ...new Set([...existingByProd.keys(), ...newQtyByProd.keys()]),
          ];
          const prodRows = allIds.length
            ? await db
                .select()
                .from(products)
                .where(and(eq(products.storeId, storeId), inArray(products.id, allIds)))
            : [];
          const prodMap = new Map(prodRows.map((p) => [p.id, p]));

          nextTotalAmount = 0;
          for (const [pid, newQty] of newQtyByProd.entries()) {
            const oldItem = existingByProd.get(pid);
            const oldQty = oldItem ? Number(oldItem.qty) : 0;
            const prod = prodMap.get(pid);
            const prodLabel = prod
              ? formatProductDisplayName(prod.name, prod.variant)
              : 'Produk';
            const stockDelta = oldQty - newQty;
            if (stockDelta < 0 && prod && Number(prod.stock) + stockDelta < 0) {
              return {
                status: 'validation_error',
                message: `Stok ${prodLabel} tidak cukup untuk tambahan ${Math.abs(stockDelta)} ${prod.unit} (tersedia ${prod.stock}).`,
              };
            }
            const sellPrice = oldItem
              ? Number(oldItem.sellPrice)
              : Number(prod?.sellPrice || 0);
            nextTotalAmount += newQty * sellPrice;

            if (oldQty !== newQty) {
              changes.push({
                productId: pid,
                productName: oldItem?.productNameSnapshot || prodLabel,
                sellUnit: oldItem?.unitSnapshot || prod?.unit || 'pcs',
                beforeQty: oldQty,
                afterQty: newQty,
              });
              impacts.push(
                `Stok ${oldItem?.productNameSnapshot || prodLabel}: ${stockDelta > 0 ? `+${stockDelta}` : stockDelta} ${oldItem?.unitSnapshot || prod?.unit || ''}`,
              );
            }
          }

          correctedItemsPayload = finalItems;
        }

        const nextPaymentMethod = paymentMethod || existingTrx.paymentMethod;
        if (nextPaymentMethod !== existingTrx.paymentMethod) {
          impacts.push(
            `Metode bayar: ${existingTrx.paymentMethod} -> ${nextPaymentMethod}`,
          );
        }

        let resolvedCustomer = null;
        let validatedCorrectionCustomer = null;
        const needsKasbonCustomerValidation =
          nextPaymentMethod === 'kasbon' &&
          (!existingTrx.customerId || Boolean(customerId || customerName?.trim() || customerPhone?.trim()));

        if (needsKasbonCustomerValidation) {
          const hasValidLookupName =
            Boolean(customerName?.trim()) &&
            !isGenericPlaceholderCustomerName(customerName);
          const lookupCustomerId =
            customerId || (!customerName?.trim() ? existingTrx.customerId : null);
          if (lookupCustomerId || hasValidLookupName) {
            const cRes = await resolveCustomer(storeId, {
              customerId: lookupCustomerId,
              customerName: hasValidLookupName ? customerName : '',
            });
            if (cRes.error) return { status: 'validation_error', message: cRes.error };
            resolvedCustomer = cRes.customer;
          }

          validatedCorrectionCustomer = validateKasbonCustomerInput({
            customerId: lookupCustomerId,
            customerName,
            customerPhone,
            resolvedCustomer,
            rawPrompt,
            totalAmount: nextTotalAmount,
          });
          if (!validatedCorrectionCustomer.ok) {
            return {
              status: 'validation_error',
              needsClarification: Boolean(validatedCorrectionCustomer.needsClarification),
              code: validatedCorrectionCustomer.code,
              missingFields: validatedCorrectionCustomer.missingFields,
              message: validatedCorrectionCustomer.message,
            };
          }
        }

        impacts.push(
          `Total nota: ${formatRupiahPlain(existingTrx.totalAmount)} -> ${formatRupiahPlain(nextTotalAmount)}`,
        );

        const payload = {
          toolName: 'prepareTransactionCorrection',
          transactionId: existingTrx.id,
          transactionCode: existingTrx.transactionCode,
          items: correctedItemsPayload,
          paymentMethod: paymentMethod || undefined,
          customerId: validatedCorrectionCustomer?.customerId || undefined,
          customerName:
            validatedCorrectionCustomer && !validatedCorrectionCustomer.customerId
              ? validatedCorrectionCustomer.customerName
              : undefined,
          customerPhone: validatedCorrectionCustomer?.customerPhone || undefined,
          notes: notes != null ? String(notes).trim() : undefined,
          reason: reason ? String(reason).trim() : 'Koreksi via Notara',
        };

        return registerPending({
          toolName: 'prepareTransactionCorrection',
          riskLevel: 'medium',
          referenceCode: existingTrx.transactionCode,
          actionSummary: `Koreksi transaksi ${existingTrx.transactionCode}`,
          reasoning: payload.reason,
          actionPayload: {
            ...payload,
            cardTitle: `Koreksi ${existingTrx.transactionCode}`,
            cardDescription: `Perubahan nota dari ${formatRupiahPlain(existingTrx.totalAmount)} menjadi ${formatRupiahPlain(nextTotalAmount)}.`,
            primaryLabel: 'Konfirmasi Koreksi',
            cardArgs: {
              transactionId: existingTrx.id,
              transactionCode: existingTrx.transactionCode,
              customerName: validatedCorrectionCustomer?.customerName || undefined,
              customerPhone: validatedCorrectionCustomer?.customerPhone || undefined,
              changes,
              impacts,
              totalAmount: nextTotalAmount,
            },
          },
          payloadBefore: {
            transactionCode: existingTrx.transactionCode,
            totalAmount: Number(existingTrx.totalAmount),
            paymentMethod: existingTrx.paymentMethod,
            items: existingItems.map((i) => ({
              productId: i.productId,
              productName: i.productNameSnapshot,
              qty: Number(i.qty),
            })),
          },
        });
      },
    }),

    draftPurchaseOrder: tool({
      description:
        'HITL medium: buat draf PO restock & teks WA ke supplier (3-Tier matching). WAJIB isi purchaseUnit sesuai satuan yang diminta user (mis. dus, karton, slop, pak, botol, pcs) dan unitsPerPack bila user menyebut isi per kemasannya.',
      inputSchema: z.object({
        items: z
          .array(
            z.object({
              productName: z.string(),
              qtyPacks: optIntPos().describe(
                'Jumlah yang dipesan dalam purchaseUnit (mis. 3 untuk "3 dus").',
              ),
              qty: optIntPos().describe('Alias untuk qtyPacks.'),
              purchaseUnit: optStr().describe(
                'Satuan pembelian persis sesuai permintaan user (mis. dus, karton, slop, bal, pak, renceng, lusin, kg, botol, pcs). Jangan ganti dus menjadi pcs.',
              ),
              unit: optStr().describe('Alias untuk purchaseUnit.'),
              unitsPerPack: optIntPos().describe(
                'Isi satuan jual per 1 purchaseUnit jika disebutkan user (mis. 12 atau 24).',
              ),
            }),
          )
          .min(1),
        supplierName: optStr(),
        waMessageDraft: optStr(),
      }),
      execute: async ({ items, supplierId, supplierName, waMessageDraft }) => {
        executedTools.push('draftPurchaseOrder');

        const restockData = await getRestockRecommendations(storeId);
        const recByProductId = new Map(
          (restockData.recommendations || []).map((r) => [r.productId, r]),
        );

        const isSingleItem = items.length === 1;
        const resolvedProducts = [];
        for (const reqItem of items) {
          const resolved = await resolveActiveProduct(storeId, reqItem);
          if (resolved.error) {
            return { status: 'validation_error', message: resolved.error };
          }
          const rec = recByProductId.get(resolved.product.id);
          const rawQty = reqItem.qtyPacks ?? reqItem.qty;
          const qtyPacks = rawQty
            ? Math.max(1, Math.floor(rawQty))
            : rec?.suggestedPackQty || 1;
          const unitInfo = resolvePoItemUnitAndConversion({
            product: resolved.product,
            requestedUnit: reqItem.purchaseUnit || reqItem.unit || null,
            requestedUnitsPerPack: reqItem.unitsPerPack ?? null,
            rawPrompt,
            qtyPacks,
            isSingleItem,
          });
          resolvedProducts.push({
            product: resolved.product,
            qtyPacks,
            rec,
            ...unitInfo,
          });
        }

        // Tentukan supplier memakai argumen eksplisit atau 3-Tier matching dari produk pertama
        let targetSupplier = null;
        let matchNote = '';
        if ((supplierId && isValidUuid(supplierId)) || (supplierName && supplierName.trim())) {
          const supRes = await resolveSupplier(storeId, { supplierId, supplierName });
          if (supRes.error) return { status: 'validation_error', message: supRes.error };
          if (!supRes.supplier) {
            return {
              status: 'validation_error',
              message: `Supplier "${supplierName || supplierId}" tidak ditemukan atau tidak aktif.`,
            };
          }
          targetSupplier = supRes.supplier;
          matchNote = 'Supplier dipilih sesuai permintaan.';
        } else {
          const matchedRec = resolvedProducts.find((rp) => rp.rec?.supplier?.id)?.rec;
          if (matchedRec?.supplier?.id) {
            const [sup] = await db
              .select()
              .from(suppliers)
              .where(
                and(eq(suppliers.id, matchedRec.supplier.id), eq(suppliers.storeId, storeId)),
              )
              .limit(1);
            if (sup && isActiveRealSupplier(sup)) {
              targetSupplier = sup;
              matchNote = matchedRec.matchNote || `3-Tier matching (Tier ${matchedRec.matchedTier}).`;
            }
          }
          if (!targetSupplier) {
            const prodWithDefault = resolvedProducts.find(
              (rp) => rp.product.defaultSupplierId,
            );
            if (prodWithDefault?.product.defaultSupplierId) {
              const [sup] = await db
                .select()
                .from(suppliers)
                .where(
                  and(
                    eq(suppliers.id, prodWithDefault.product.defaultSupplierId),
                    eq(suppliers.storeId, storeId),
                    eq(suppliers.isActive, true),
                  ),
                )
                .limit(1);
              if (sup && isActiveRealSupplier(sup)) {
                targetSupplier = sup;
                matchNote = 'Tier 2: Supplier default produk.';
              }
            }
          }
        }

        if (!targetSupplier) {
          return {
            status: 'validation_error',
            message:
              'Belum ada supplier aktif yang cocok (Tier 3) untuk produk ini. Mohon tambahkan atau pilih supplier terlebih dahulu.',
          };
        }

        const productIds = resolvedProducts.map((rp) => rp.product.id);
        const priceRows = await db
          .select()
          .from(supplierPriceHistory)
          .where(
            and(
              eq(supplierPriceHistory.storeId, storeId),
              eq(supplierPriceHistory.supplierId, targetSupplier.id),
              inArray(supplierPriceHistory.productId, productIds),
            ),
          )
          .orderBy(desc(supplierPriceHistory.recordedAt));

        const latestPriceByProd = new Map();
        for (const row of priceRows) {
          if (!latestPriceByProd.has(row.productId)) {
            latestPriceByProd.set(row.productId, row);
          }
        }

        let estimatedTotal = 0;
        let hasPrice = false;
        const cardItems = [];
        for (const {
          product,
          qtyPacks,
          purchaseUnit,
          unitsPerPurchase,
          conversionUnknown,
        } of resolvedProducts) {
          const refUnitPrice = computeRefPackPrice(
            latestPriceByProd.get(product.id),
            product,
            {
              purchaseUnitOverride: purchaseUnit,
              unitsPerPurchaseOverride: unitsPerPurchase,
              conversionUnknown,
            },
          );
          if (refUnitPrice !== null) {
            estimatedTotal += refUnitPrice * qtyPacks;
            hasPrice = true;
          }
          cardItems.push({
            productId: product.id,
            productName: formatProductDisplayName(product.name, product.variant),
            qtyPacks,
            qtyOrdered: qtyPacks,
            purchaseUnit,
            unitsPerPurchase,
            conversionUnknown,
            sellUnit: product.unit,
            unitPriceEstimate: refUnitPrice ?? 0,
            hasRefPrice: refUnitPrice !== null,
          });
        }

        const finalDraftMsg =
          waMessageDraft && waMessageDraft.trim()
            ? waMessageDraft.trim()
            : buildWaPoDraft(
                store.name,
                targetSupplier.name,
                cardItems.map((c) => ({
                  ...c,
                  unitPriceEstimate: c.hasRefPrice ? c.unitPriceEstimate : null,
                })),
                estimatedTotal,
              );

        return registerPending({
          toolName: 'draftPurchaseOrder',
          riskLevel: 'medium',
          actionSummary: `Draf PO restock ke ${targetSupplier.name} (${cardItems.length} item)`,
          reasoning: `${matchNote} Pesanan akan disimpan sebagai Draf PO dan belum dikirim ke WhatsApp.`,
          actionPayload: {
            toolName: 'draftPurchaseOrder',
            supplierId: targetSupplier.id,
            supplierName: targetSupplier.name,
            items: cardItems.map((c) => ({
              productId: c.productId,
              qtyPacks: c.qtyPacks,
              packUnit: c.purchaseUnit,
              packConversion: c.unitsPerPurchase,
            })),
            waMessageDraft: finalDraftMsg,
            estimatedTotal: hasPrice ? estimatedTotal : null,
            cardTitle: `Draf PO · ${targetSupplier.name}`,
            cardDescription: `Menyimpan draf pesanan ${cardItems.length} produk (belum dikirim WA).`,
            primaryLabel: 'Simpan Draf PO',
            cardArgs: {
              supplierId: targetSupplier.id,
              supplierName: targetSupplier.name,
              supplierPhone: targetSupplier.whatsappNumber,
              items: cardItems,
              estimatedTotal: hasPrice ? estimatedTotal : 0,
              waMessage: finalDraftMsg,
            },
          },
        });
      },
    }),

    // ── RISIKO TINGGI (WAJIB PIN 6 DIGIT) ──────────────────────────────
    sendPurchaseOrderWA: tool({
      description: 'HITL high (PIN): kirim WA draf PO ke supplier.',
      inputSchema: z.object({
        poCode: optStr(),
        waMessage: optStr(),
      }),
      execute: async ({ purchaseOrderId, poCode, waMessage }) => {
        executedTools.push('sendPurchaseOrderWA');

        const res = await createSendPurchaseOrderWaPendingAction({
          store,
          purchaseOrderId,
          poCode,
          waMessage,
          inputSource,
          rawPrompt,
        });
        if (res.error) {
          return { status: 'validation_error', message: res.error };
        }
        const { card, deduplicated, updated } = res;
        upsertCollectedCard({
          ...card,
          deduplicated: Boolean(deduplicated),
          updated: Boolean(updated),
        });
        return {
          status: 'pending_hitl',
          deduplicated: Boolean(deduplicated),
          updated: Boolean(updated),
          risk: card.riskLevel,
          title: card.title,
          note: updated
            ? 'Kartu pending yang sama SUDAH diperbarui dengan data terbaru. Wajib PIN 6 digit di layar.'
            : deduplicated
              ? 'Kartu pending yang sama SUDAH ada di layar tanpa perubahan baru. JANGAN buat duplikat; minta user mengonfirmasi kartu tersebut dengan PIN 6 digit.'
              : 'BELUM dijalankan. Wajib PIN 6 digit di layar.',
        };
      },
    }),

    sendKasbonReminderWA: tool({
      description: 'HITL high (PIN): kirim WA pengingat kasbon.',
      inputSchema: z.object({
        customerName: z.string(),
        waMessage: optStr(),
      }),
      execute: async ({ customerId, customerName, waMessage }) => {
        executedTools.push('sendKasbonReminderWA');

        const custRes = await resolveCustomer(storeId, { customerId, customerName });
        if (custRes.error) return { status: 'validation_error', message: custRes.error };
        if (!custRes.customer) {
          return {
            status: 'validation_error',
            message: `Pelanggan "${customerName || customerId || ''}" tidak ditemukan.`,
          };
        }

        const kasbonSummary = await getKasbonSummary(storeId, { filter: 'all' });
        const detail = kasbonSummary.customers.find((c) => c.id === custRes.customer.id);
        const remainingBalance = Number(detail?.remainingBalance || 0);

        if (remainingBalance <= 0) {
          return {
            status: 'validation_error',
            message: `${custRes.customer.name} tidak memiliki sisa kasbon aktif.`,
          };
        }

        if (!custRes.customer.phone || custRes.customer.phone === '-') {
          return {
            status: 'validation_error',
            message: `Nomor WhatsApp ${custRes.customer.name} belum tercatat.`,
          };
        }

        const finalMsg =
          waMessage && waMessage.trim()
            ? waMessage.trim()
            : `Assalamualaikum ${custRes.customer.name}, izin mengingatkan catatan kasbon di ${store.name} sebesar ${formatRupiahPlain(remainingBalance)}. Jika sudah sempat bisa mampir ke warung ya. Terima kasih banyak.`;

        return registerPending({
          toolName: 'sendKasbonReminderWA',
          riskLevel: 'high',
          actionSummary: `Kirim pengingat kasbon WA ke ${custRes.customer.name} (${formatRupiahPlain(remainingBalance)})`,
          reasoning:
            'Mengirim pesan tagihan WhatsApp ke pelanggan menyangkut komunikasi eksternal sehingga wajib verifikasi PIN 6 digit.',
          actionPayload: {
            toolName: 'sendKasbonReminderWA',
            customerId: custRes.customer.id,
            customerName: custRes.customer.name,
            customerPhone: custRes.customer.phone,
            remainingBalance,
            customMessage: finalMsg,
            cardTitle: `Tagih Kasbon WA · ${custRes.customer.name}`,
            cardDescription: `Sisa kasbon ${formatRupiahPlain(remainingBalance)} (mode ${store.waMode}).`,
            primaryLabel: 'Kirim WA & Verifikasi PIN',
            cardArgs: {
              customerId: custRes.customer.id,
              customerName: custRes.customer.name,
              customerPhone: custRes.customer.phone,
              amount: remainingBalance,
              totalAmount: remainingBalance,
              waMessage: finalMsg,
            },
          },
        });
      },
    }),

    deleteProduct: tool({
      description: 'HITL high (PIN): hapus (nonaktifkan) produk.',
      inputSchema: z.object({
        productName: z.string(),
        reason: optStr(),
      }),
      execute: async ({ productId, productName, reason }) => {
        executedTools.push('deleteProduct');

        const resolved = await resolveActiveProduct(storeId, {
          productId,
          productName,
        });
        if (resolved.error) {
          return { status: 'validation_error', message: resolved.error };
        }
        const prod = resolved.product;

        const activePoItems = await db
          .select({ poCode: purchaseOrders.poCode })
          .from(purchaseOrderItems)
          .innerJoin(
            purchaseOrders,
            eq(purchaseOrders.id, purchaseOrderItems.purchaseOrderId),
          )
          .where(
            and(
              eq(purchaseOrders.storeId, storeId),
              eq(purchaseOrders.status, 'sent'),
              eq(purchaseOrderItems.productId, prod.id),
            ),
          )
          .limit(1);

        const prodLabel = formatProductDisplayName(prod.name, prod.variant);
        if (activePoItems.length > 0) {
          return {
            status: 'validation_error',
            message: `Produk ${prodLabel} masih ada di pesanan aktif ${activePoItems[0].poCode}. Selesaikan atau batalkan PO terlebih dahulu.`,
          };
        }

        return registerPending({
          toolName: 'deleteProduct',
          riskLevel: 'high',
          referenceCode: prod.sku,
          actionSummary: `Hapus produk ${prodLabel} (${prod.sku})`,
          reasoning:
            reason?.trim() ||
            'Menonaktifkan produk akan menyembunyikannya dari daftar kasir aktif (histori transaksi tetap aman). Wajib PIN 6 digit.',
          actionPayload: {
            toolName: 'deleteProduct',
            productId: prod.id,
            productName: prodLabel,
            sku: prod.sku,
            destructive: true,
            cardTitle: `Hapus Produk · ${prodLabel}`,
            cardDescription: `SKU ${prod.sku} · Sisa stok saat ini ${prod.stock} ${prod.unit}.`,
            primaryLabel: 'Hapus Permanen',
            cardArgs: {
              productId: prod.id,
              productName: prodLabel,
              sku: prod.sku,
              impacts: [
                `${prodLabel} akan dinonaktifkan dari katalog aktif.`,
                'Riwayat transaksi lama tetap tersimpan.',
              ],
            },
          },
          payloadBefore: {
            productId: prod.id,
            name: prodLabel,
            isActive: true,
            stock: Number(prod.stock),
          },
        });
      },
    }),

    cancelTransaction: tool({
      description: 'HITL high (PIN): batalkan nota & kembalikan stok.',
      inputSchema: z.object({
        transactionCode: z.string(),
        reason: optStr(),
      }),
      execute: async ({ transactionId, transactionCode, reason }) => {
        executedTools.push('cancelTransaction');

        const trx = await resolveTransaction(storeId, {
          transactionId,
          transactionCode,
        });
        if (!trx) {
          return {
            status: 'validation_error',
            message: 'Transaksi tidak ditemukan. Mohon sebutkan kode nota yang benar.',
          };
        }
        if (trx.status === 'dibatalkan') {
          return {
            status: 'validation_error',
            message: `Transaksi ${trx.transactionCode} sudah berstatus dibatalkan.`,
          };
        }
        if (
          trx.type === 'sale' &&
          trx.paymentMethod === 'kasbon' &&
          Number(trx.paidAmount) > 0
        ) {
          return {
            status: 'validation_error',
            message: `Kasbon ${trx.transactionCode} sudah dibayar sebagian sehingga tidak dapat langsung dibatalkan.`,
          };
        }

        const items = await db
          .select()
          .from(transactionItems)
          .where(eq(transactionItems.transactionId, trx.id));

        const cleanReason =
          reason && reason.trim() ? reason.trim() : 'Dibatalkan atas permintaan pemilik via Notara';

        const impacts = [
          `Nilai transaksi dibatalkan: ${formatRupiahPlain(trx.totalAmount)}.`,
          ...items.map(
            (i) =>
              `Stok ${i.productNameSnapshot} kembali +${i.qty} ${i.unitSnapshot}.`,
          ),
        ];

        return registerPending({
          toolName: 'cancelTransaction',
          riskLevel: 'high',
          referenceCode: trx.transactionCode,
          actionSummary: `Batalkan transaksi ${trx.transactionCode} (${formatRupiahPlain(trx.totalAmount)})`,
          reasoning: cleanReason,
          actionPayload: {
            toolName: 'cancelTransaction',
            transactionId: trx.id,
            transactionCode: trx.transactionCode,
            reason: cleanReason,
            destructive: true,
            cardTitle: `Batalkan ${trx.transactionCode}`,
            cardDescription: `Membatalkan nota ${formatRupiahPlain(trx.totalAmount)} dan mengembalikan stok barang.`,
            primaryLabel: 'Batalkan Transaksi',
            cardArgs: {
              transactionId: trx.id,
              transactionCode: trx.transactionCode,
              totalAmount: Number(trx.totalAmount),
              impacts,
            },
          },
          payloadBefore: {
            transactionCode: trx.transactionCode,
            status: trx.status,
            totalAmount: Number(trx.totalAmount),
          },
        });
      },
    }),

    // ── GROUPED VOICE-TO-ACTION TOOLS ──────────────────────────────────
    manageSupplier: tool({
      description:
        'HITL supplier: create/update (medium), delete (high PIN). Sertakan productNames jika user sekalian ingin menghubungkan satu atau beberapa produk ke supplier ini dalam 1 kartu.',
      inputSchema: z.object({
        action: z.enum(['create', 'update', 'delete']),
        supplierName: optStr(),
        name: optStr(),
        whatsappNumber: optStr(),
        specialtyCategories: optStrArr(),
        notes: optStr(),
        productNames: optStrArr().describe(
          'Daftar nama produk yang ingin langsung dihubungkan (default supplier) ke supplier ini pada saat create atau update.',
        ),
      }),
      execute: async ({
        action,
        supplierId,
        supplierName,
        name,
        whatsappNumber,
        specialtyCategories,
        notes,
        productNames,
      }) => {
        executedTools.push('manageSupplier');

        const resolveLinkedProducts = async (namesArr) => {
          const list = parseStringArray(namesArr);
          if (list.length === 0) return { products: [] };
          const seenIds = new Set();
          const matched = [];
          for (const prodQuery of list) {
            const res = await resolveActiveProduct(storeId, {
              productName: prodQuery,
            });
            if (res.error) return { error: res.error };
            if (res.product && !seenIds.has(res.product.id)) {
              seenIds.add(res.product.id);
              matched.push(res.product);
            }
          }
          return { products: matched };
        };

        if (action === 'create') {
          const cleanName = String(name || supplierName || '').trim();
          const normalizedWa = normalizeWhatsAppNumber(whatsappNumber);
          if (!cleanName) {
            return { status: 'validation_error', message: 'Nama supplier wajib diisi.' };
          }
          if (!isValidWhatsAppNumber(normalizedWa)) {
            return {
              status: 'validation_error',
              message: 'Nomor WA/telepon supplier tidak valid (gunakan 08... atau 628...).',
            };
          }
          const linkedRes = await resolveLinkedProducts(productNames);
          if (linkedRes.error) {
            return { status: 'validation_error', message: linkedRes.error };
          }
          const linkedProducts = linkedRes.products;
          const linkedProductIds = linkedProducts.map((p) => p.id);
          const linkedProductNames = linkedProducts.map((p) =>
            formatProductDisplayName(p.name, p.variant),
          );

          const categories = parseStringArray(specialtyCategories);
          const cleanNotes = notes ? String(notes).trim() : null;

          return registerPending({
            toolName: 'manageSupplier',
            riskLevel: 'medium',
            actionSummary:
              linkedProductNames.length > 0
                ? `Tambah supplier ${cleanName} (${normalizedWa}) & hubungkan ${linkedProductNames.length} produk`
                : `Tambah supplier ${cleanName} (${normalizedWa})`,
            reasoning:
              linkedProductNames.length > 0
                ? `Menambahkan supplier baru sekaligus menghubungkannya ke ${linkedProductNames.join(', ')}.`
                : 'Menambahkan supplier baru ke direktori warung.',
            actionPayload: {
              toolName: 'manageSupplier',
              action: 'create',
              name: cleanName,
              whatsappNumber: normalizedWa,
              specialtyCategories: categories,
              notes: cleanNotes,
              linkProductIds: linkedProductIds,
              linkedProductNames,
              cardTitle: `Tambah Supplier · ${cleanName}`,
              cardDescription:
                linkedProductNames.length > 0
                  ? `Menyimpan supplier baru & menghubungkan ${linkedProductNames.length} produk.`
                  : 'Menyimpan kontak supplier baru.',
              primaryLabel: 'Simpan Supplier',
              cardArgs: {
                supplierName: cleanName,
                supplierPhone: normalizedWa,
                linkedProducts: linkedProductNames,
                fieldChanges: [
                  { label: 'Nama Supplier', before: '-', after: cleanName },
                  { label: 'Nomor WhatsApp', before: '-', after: normalizedWa },
                  ...(categories.length > 0
                    ? [{ label: 'Kategori', before: '-', after: categories.join(', ') }]
                    : []),
                  ...(linkedProductNames.length > 0
                    ? [
                        {
                          label: 'Produk Terhubung',
                          before: '-',
                          after: linkedProductNames.join(', '),
                        },
                      ]
                    : []),
                  ...(cleanNotes ? [{ label: 'Catatan', before: '-', after: cleanNotes }] : []),
                ],
              },
            },
          });
        }

        const resolved = await resolveSupplier(storeId, {
          supplierId,
          supplierName: supplierName || name,
          allowProductFallback: true,
        });
        if (resolved.error) return { status: 'validation_error', message: resolved.error };
        if (!resolved.supplier) {
          return {
            status: 'validation_error',
            message: `Supplier "${supplierName || supplierId || name || ''}" tidak ditemukan.`,
          };
        }
        const sup = resolved.supplier;

        if (action === 'delete') {
          return registerPending({
            toolName: 'manageSupplier',
            riskLevel: 'high',
            referenceCode: sup.whatsappNumber,
            actionSummary: `Hapus supplier ${sup.name}`,
            reasoning: 'Menonaktifkan supplier akan melepas relasi supplier default pada produk terkait. Wajib PIN 6 digit.',
            actionPayload: {
              toolName: 'manageSupplier',
              action: 'delete',
              supplierId: sup.id,
              supplierName: sup.name,
              whatsappNumber: sup.whatsappNumber,
              destructive: true,
              cardTitle: `Hapus Supplier · ${sup.name}`,
              cardDescription: `Menonaktifkan supplier ${sup.name} (${sup.whatsappNumber}).`,
              primaryLabel: 'Hapus Permanen',
              cardArgs: {
                supplierId: sup.id,
                supplierName: sup.name,
                supplierPhone: sup.whatsappNumber,
                impacts: [
                  `${sup.name} akan dinonaktifkan dari daftar supplier aktif.`,
                  'Produk yang menunjuk supplier ini akan dilepas relasi default-nya.',
                ],
              },
            },
            payloadBefore: {
              supplierId: sup.id,
              name: sup.name,
              isActive: true,
            },
          });
        }

        // action === 'update'
        const updates = {};
        const fieldChanges = [];
        const cleanNewName =
          name != null && (supplierId || supplierName)
            ? String(name).trim()
            : '';
        if (cleanNewName && cleanNewName !== sup.name) {
          updates.name = cleanNewName;
          fieldChanges.push({ label: 'Nama Supplier', before: sup.name, after: cleanNewName });
        }
        if (whatsappNumber != null && String(whatsappNumber).trim() !== '') {
          const normalizedWa = normalizeWhatsAppNumber(whatsappNumber);
          if (!isValidWhatsAppNumber(normalizedWa)) {
            return {
              status: 'validation_error',
              message: 'Format nomor WA/telepon baru tidak valid (gunakan 08... atau 628...).',
            };
          }
          updates.whatsappNumber = normalizedWa;
          fieldChanges.push({
            label: 'Nomor WhatsApp',
            before: sup.whatsappNumber || '-',
            after: normalizedWa,
          });
        }
        if (specialtyCategories != null) {
          const categories = parseStringArray(specialtyCategories);
          updates.specialtyCategories = categories;
          fieldChanges.push({
            label: 'Kategori',
            before: Array.isArray(sup.specialtyCategories) && sup.specialtyCategories.length > 0
              ? sup.specialtyCategories.join(', ')
              : '-',
            after: categories.join(', ') || '-',
          });
        }
        if (notes != null) {
          const cleanNotes = String(notes).trim();
          updates.notes = cleanNotes || null;
          fieldChanges.push({
            label: 'Catatan',
            before: sup.notes || '-',
            after: cleanNotes || '-',
          });
        }

        const linkedRes = await resolveLinkedProducts(productNames);
        if (linkedRes.error) {
          return { status: 'validation_error', message: linkedRes.error };
        }
        const linkedProducts = linkedRes.products;
        const linkedProductIds = linkedProducts.map((p) => p.id);
        const linkedProductNames = linkedProducts.map((p) => p.name);
        if (linkedProductNames.length > 0) {
          fieldChanges.push({
            label: 'Produk Terhubung',
            before: '-',
            after: linkedProductNames.join(', '),
          });
        }

        if (Object.keys(updates).length === 0 && linkedProductIds.length === 0) {
          const viaText = resolved.matchedViaProduct
            ? `Supplier untuk ${resolved.matchedViaProduct.name} adalah ${sup.name}`
            : `Supplier ${sup.name} ditemukan`;
          return {
            status: 'validation_error',
            supplierName: sup.name,
            currentWhatsappNumber: sup.whatsappNumber,
            matchedProductName: resolved.matchedViaProduct?.name || null,
            message: `${viaText} (WA saat ini ${sup.whatsappNumber}). Nomor atau data baru belum disebutkan — tanyakan dengan ramah ke user mau diganti ke nomor berapa.`,
          };
        }

        return registerPending({
          toolName: 'manageSupplier',
          riskLevel: 'medium',
          referenceCode: updates.whatsappNumber || sup.whatsappNumber,
          actionSummary:
            Object.keys(updates).length === 0 && linkedProductNames.length > 0
              ? `Hubungkan ${linkedProductNames.length} produk ke supplier ${sup.name}`
              : `Ubah data supplier ${sup.name}`,
          reasoning:
            linkedProductNames.length > 0
              ? `Menghubungkan produk (${linkedProductNames.join(', ')}) ke supplier ${sup.name}.`
              : 'Perubahan data kontak atau kategori supplier menunggu konfirmasi pemilik.',
          actionPayload: {
            toolName: 'manageSupplier',
            action: 'update',
            supplierId: sup.id,
            supplierName: updates.name || sup.name,
            whatsappNumber: updates.whatsappNumber || sup.whatsappNumber,
            updates,
            linkProductIds: linkedProductIds,
            linkedProductNames,
            cardTitle: `Ubah Supplier · ${sup.name}`,
            cardDescription: `Memperbarui ${fieldChanges.map((f) => f.label.toLowerCase()).join(', ')} supplier.`,
            primaryLabel: 'Simpan Perubahan',
            cardArgs: {
              supplierId: sup.id,
              supplierName: updates.name || sup.name,
              supplierPhone: updates.whatsappNumber || sup.whatsappNumber,
              linkedProducts: linkedProductNames,
              fieldChanges,
            },
          },
          payloadBefore: {
            name: sup.name,
            whatsappNumber: sup.whatsappNumber,
            specialtyCategories: sup.specialtyCategories,
            notes: sup.notes,
          },
        });
      },
    }),

    manageProduct: tool({
      description:
        'HITL medium: create produk baru (nama, kategori, satuan unit, harga jual sellPrice, harga modal costPrice, stok awal stock/initialStock, stok minimum minStock, alias, supplier default) ATAU update master produk lama (nama, varian, kategori, satuan, harga jual/modal, minStock, alias, supplier default). JANGAN mengarang costPrice=0 atau stock=0 jika user belum menyebut harga modal/stok awal (tanyakan dulu kecuali user bilang "stok 0 dulu"/"isi nanti saja"). JANGAN pakai action update untuk ubah stok produk lama (wajib prepareStockOpname).',
      inputSchema: z.object({
        action: z.enum(['create', 'update']),
        productName: optStr(),
        name: optStr(),
        variant: optStr(),
        category: optStr().describe(
          'Kategori produk warung (Air Mineral, Minuman Kemasan, Makanan Ringan, Sembako, Rokok, atau Lainnya). Pilih otomatis kategori paling cocok jika user tidak menyebut secara eksplisit.',
        ),
        unit: optStr().describe('Satuan jual, misal pcs, botol, bungkus, pouch, kg.'),
        packUnit: optStr().describe(
          'Satuan beli/grosir jika disebutkan (misal dus, karton, slop, bal, renceng, pak).',
        ),
        packConversion: optIntPos().describe(
          'Isi satuan jual per 1 satuan beli/grosir jika disebutkan (misal 24 untuk 1 dus isi 24 botol).',
        ),
        sellPrice: optIntPos(),
        costPrice: optIntNonNeg(),
        stock: optIntNonNeg().describe(
          'Stok awal produk baru (khusus action create). Untuk ubah stok produk lama wajib pakai prepareStockOpname.',
        ),
        initialStock: optIntNonNeg().describe(
          'Alias stok awal produk baru (khusus action create).',
        ),
        minStock: optIntNonNeg(),
        aliases: optStrArr(),
        supplierName: optStr(),
      }),
      execute: async (input) => {
        executedTools.push('manageProduct');

        let resolvedSupplier = null;
        if (input.defaultSupplierId || input.supplierName) {
          const supRes = await resolveSupplier(storeId, {
            supplierId: input.defaultSupplierId,
            supplierName: input.supplierName,
          });
          if (supRes.error) return { status: 'validation_error', message: supRes.error };
          if (!supRes.supplier) {
            return {
              status: 'validation_error',
              message: `Supplier "${input.supplierName || input.defaultSupplierId}" tidak ditemukan.`,
            };
          }
          resolvedSupplier = supRes.supplier;
        }

        const buildAndRegisterProductCreate = async ({
          rawName,
          pendingRow = null,
          resolvedSup = null,
        }) => {
          const existingData = pendingRow?.actionPayload?.productData || null;
          const cleanName = String(rawName || existingData?.name || '').trim();
          if (!cleanName) {
            return { status: 'validation_error', message: 'Nama produk baru wajib diisi.' };
          }

          // Cek duplikat produk aktif di DB (case-insensitive, trimmed, nama + varian) sebelum membuat kartu create baru
          const activeStoreProducts = await db
            .select({
              id: products.id,
              sku: products.sku,
              name: products.name,
              variant: products.variant,
              category: products.category,
              unit: products.unit,
              sellPrice: products.sellPrice,
              costPrice: products.costPrice,
              stock: products.stock,
              minStock: products.minStock,
            })
            .from(products)
            .where(and(eq(products.storeId, storeId), eq(products.isActive, true)));

          const candidateVariant =
            input.variant != null
              ? String(input.variant).trim()
              : String(existingData?.variant || '').trim();
          const targetDisplayKey = normalizeNameKey(
            formatProductDisplayName(cleanName, candidateVariant),
          );
          const duplicateProduct = activeStoreProducts.find(
            (p) =>
              normalizeNameKey(formatProductDisplayName(p.name, p.variant)) ===
              targetDisplayKey,
          );
          if (duplicateProduct) {
            const dupLabel = formatProductDisplayName(
              duplicateProduct.name,
              duplicateProduct.variant,
            );
            return {
              status: 'validation_error',
              code: 'PRODUCT_ALREADY_EXISTS',
              existingProduct: {
                id: duplicateProduct.id,
                sku: duplicateProduct.sku,
                name: dupLabel,
                category: duplicateProduct.category,
                unit: duplicateProduct.unit,
                sellPrice: Number(duplicateProduct.sellPrice),
                costPrice: Number(duplicateProduct.costPrice),
                stock: Number(duplicateProduct.stock),
                minStock: Number(duplicateProduct.minStock),
              },
              message: `Produk "${dupLabel}" sudah terdaftar di katalog aktif (harga jual ${formatRupiahPlain(duplicateProduct.sellPrice)}, harga modal ${formatRupiahPlain(duplicateProduct.costPrice)}, stok saat ini ${duplicateProduct.stock} ${duplicateProduct.unit}). JANGAN buat kartu tambah produk baru — sampaikan ke user bahwa produk ini sudah ada beserta harga & stoknya, atau tanyakan apakah ingin mengubah detail produk (manageProduct update) atau menyesuaikan stok (prepareStockOpname).`,
            };
          }

          const finalSellPrice = input.sellPrice ?? existingData?.sellPrice;
          if (!finalSellPrice || finalSellPrice <= 0) {
            return {
              status: 'validation_error',
              needsClarification: true,
              message: `Harga jual, harga modal, dan stok awal untuk ${cleanName} belum disebutkan. JANGAN membuat kartu dulu — tanyakan ke user secara ringkas dalam 1 kalimat.`,
            };
          }

          const resolvedInputStock =
            input.initialStock != null && input.stock != null
              ? (input.initialStock !== 0 ? input.initialStock : input.stock)
              : (input.initialStock ?? input.stock);

          if (!pendingRow) {
            const promptText = String(rawPrompt || '');
            const explicitSkip =
              /\b(?:stok\s*(?:awal(?:nya)?)?\s*(?:0|nol|kosong)(?:\s*(?:dulu|aja|saja))?|modal(?:nya)?\s*(?:0|nol|kosong)(?:\s*(?:dulu|aja|saja))?|(?:0|nol|kosong)\s*dulu|isi\s*nanti|nanti\s*(?:saja|aja)|belum\s*(?:ada|tahu)|tanpa\s*(?:stok|modal)|skip)\b/i.test(
                promptText,
              );
            const mentionsCost =
              /\b(?:modal(?:nya)?|harga\s*(?:modal|beli|kulak(?:an)?)|kulak(?:an)?|hpp|beli(?:nya)?)\b/i.test(
                promptText,
              );
            const mentionsStock =
              /\b(?:stok(?:nya)?|stock|persediaan|jumlah\s*awal)\b/i.test(
                promptText,
              );

            const hasValidCost =
              input.costPrice != null && (input.costPrice > 0 || mentionsCost);
            const hasValidStock =
              resolvedInputStock != null &&
              (resolvedInputStock > 0 || mentionsStock);

            if (!explicitSkip && (!hasValidCost || !hasValidStock)) {
              const missingParts = [];
              if (!hasValidCost) missingParts.push('harga modal');
              if (!hasValidStock) missingParts.push('stok awal');
              const missingLabel = missingParts.join(' dan ');
              const questionPhrase =
                missingParts.length === 2
                  ? 'Harga modal dan stok awalnya berapa?'
                  : missingParts[0] === 'harga modal'
                    ? 'Harga modalnya berapa?'
                    : 'Stok awalnya berapa?';
              return {
                status: 'validation_error',
                needsClarification: true,
                productName: cleanName,
                sellPrice: finalSellPrice,
                missingFields: missingParts,
                message: `Detail ${missingLabel} untuk ${cleanName} (harga jual ${formatRupiahPlain(finalSellPrice)}) belum disebutkan. JANGAN buat kartu dulu — tanyakan ke user secara ringkas dalam 1 kalimat ramah, contoh: "Boleh, untuk ${cleanName} harga jual ${formatRupiahPlain(finalSellPrice)}. ${questionPhrase}"`,
              };
            }
          }

          // Guardrail sanity check stok awal (cegah bias Rupiah STT Whisper seperti "stok awal Rp5.000" -> 5000 pcs)
          if (resolvedInputStock != null) {
            const promptText = String(rawPrompt || '');
            const hasRupiahStockArtifact =
              /\b(?:stok|stock|persediaan)(?:\s+awal(?:nya)?)?[^.,;\n]{0,30}(?:rp\.?\s*\d|rupiah\b)/i.test(
                promptText,
              );
            const isSuspiciousStock =
              resolvedInputStock >= 500 || hasRupiahStockArtifact;

            if (isSuspiciousStock) {
              const explicitLargeStockConfirm =
                /\b(?:memang|emang|benar[- ]?benar|beneran|betul(?:an)?|serius|yakin|bukan\s+(?:salah|ribuan\s+rupiah)|tetap\s+\d)\b/i.test(
                  promptText,
                ) ||
                (/^\s*(?:iya|ya|benar|bener|betul|ok|oke)\b/i.test(promptText) &&
                  !hasRupiahStockArtifact &&
                  !/\brp\.?\s*\d/i.test(promptText));

              if (hasRupiahStockArtifact || !explicitLargeStockConfirm) {
                const unitPreview =
                  (input.unit && String(input.unit).trim()) ||
                  existingData?.unit ||
                  'pcs';
                const suggestedSmallStock =
                  resolvedInputStock >= 1000 && resolvedInputStock % 1000 === 0
                    ? resolvedInputStock / 1000
                    : hasRupiahStockArtifact && resolvedInputStock < 500
                      ? resolvedInputStock
                      : null;
                const suggestionExample = suggestedSmallStock
                  ? `Maksudnya stok awal ${cleanName} itu ${suggestedSmallStock} ${unitPreview} ya, bukan ribuan?`
                  : `Konfirmasi dulu ya, maksudnya stok awal ${cleanName} benar ${resolvedInputStock.toLocaleString('id-ID')} ${unitPreview}?`;
                return {
                  status: 'validation_error',
                  needsClarification: true,
                  code: 'SUSPICIOUS_INITIAL_STOCK',
                  productName: cleanName,
                  suspectedStock: resolvedInputStock,
                  suggestedStock: suggestedSmallStock,
                  message: `Angka stok awal ${cleanName} mencurigakan (pola Rupiah pada transkrip suara atau jumlah terlalu tinggi: ${resolvedInputStock.toLocaleString('id-ID')} ${unitPreview}). JANGAN buat kartu dulu — tanyakan konfirmasi singkat kepada user, contoh: "${suggestionExample}"`,
                };
              }
            }
          }
          const finalStock =
            resolvedInputStock != null
              ? resolvedInputStock
              : (existingData?.stock ?? existingData?.initialStock ?? 0);
          const finalCostPrice =
            input.costPrice != null
              ? input.costPrice
              : (existingData?.costPrice ?? 0);
          const finalMinStock =
            input.minStock != null
              ? input.minStock
              : (existingData?.minStock ?? 5);

          const cleanInputUnit =
            input.unit && String(input.unit).trim()
              ? String(input.unit).trim()
              : null;
          const finalUnit = cleanInputUnit || existingData?.unit || 'pcs';

          const storeCategories = [
            ...new Set(activeStoreProducts.map((r) => r.category).filter(Boolean)),
          ];
          const normalizedInputCat = normalizeProductCategory(
            input.category,
            storeCategories,
          );
          const promptMentionsLainnya = /\blainnya\b/i.test(String(rawPrompt || ''));
          const shouldKeepExistingCat =
            existingData?.category &&
            existingData.category !== 'Lainnya' &&
            (!normalizedInputCat ||
              (normalizedInputCat === 'Lainnya' && !promptMentionsLainnya));
          const finalCategory = shouldKeepExistingCat
            ? existingData.category
            : (normalizedInputCat || existingData?.category || 'Lainnya');

          const finalVariant =
            input.variant != null
              ? String(input.variant).trim() || null
              : (existingData?.variant ?? null);
          const finalAliases =
            Array.isArray(input.aliases) && input.aliases.length > 0
              ? parseAliases(input.aliases)
              : (Array.isArray(existingData?.aliases) ? existingData.aliases : []);

          let effectiveSupplier = resolvedSup;
          const finalDefaultSupplierId = effectiveSupplier
            ? effectiveSupplier.id
            : (existingData?.defaultSupplierId ?? null);
          if (!effectiveSupplier && finalDefaultSupplierId) {
            const supLookup = await resolveSupplier(storeId, {
              supplierId: finalDefaultSupplierId,
            });
            effectiveSupplier = supLookup.supplier || null;
          }

          const productData = {
            name: cleanName,
            variant: finalVariant,
            category: finalCategory,
            unit: finalUnit,
            packUnit:
              input.packUnit != null
                ? String(input.packUnit).trim() || null
                : (existingData?.packUnit ?? null),
            packConversion:
              input.packConversion || existingData?.packConversion || 1,
            sellPrice: finalSellPrice,
            costPrice: finalCostPrice,
            stock: finalStock,
            initialStock: finalStock,
            minStock: finalMinStock,
            aliases: finalAliases,
            defaultSupplierId: finalDefaultSupplierId,
          };

          const displayLabel = formatProductDisplayName(
            productData.name,
            productData.variant,
          );
          const fieldChanges = [
            { label: 'Nama Produk', before: '-', after: displayLabel },
            { label: 'Kategori', before: '-', after: productData.category },
            { label: 'Harga Jual', before: '-', after: formatRupiahPlain(productData.sellPrice) },
            { label: 'Harga Modal', before: '-', after: formatRupiahPlain(productData.costPrice) },
            { label: 'Stok Awal', before: '-', after: `${productData.stock} ${productData.unit}` },
            { label: 'Stok Minimum', before: '-', after: `${productData.minStock} ${productData.unit}` },
            ...(productData.packUnit
              ? [
                  {
                    label: 'Satuan Kemasan',
                    before: '-',
                    after:
                      productData.packConversion > 1
                        ? `1 ${productData.packUnit} = ${productData.packConversion} ${productData.unit}`
                        : productData.packUnit,
                  },
                ]
              : []),
            ...(effectiveSupplier
              ? [{ label: 'Supplier Default', before: '-', after: effectiveSupplier.name }]
              : []),
          ];

          return registerPending({
            toolName: 'manageProduct',
            riskLevel: 'medium',
            actionSummary: `Tambah produk ${displayLabel} (${formatRupiahPlain(productData.sellPrice)})`,
            reasoning: 'Menambahkan produk baru ke katalog aktif warung.',
            actionPayload: {
              toolName: 'manageProduct',
              action: 'create',
              name: displayLabel,
              productData,
              cardTitle: `Tambah Produk · ${displayLabel}`,
              cardDescription: `Harga jual ${formatRupiahPlain(productData.sellPrice)} per ${productData.unit}.`,
              primaryLabel: 'Simpan Produk',
              cardArgs: {
                productName: displayLabel,
                category: productData.category,
                unit: productData.unit,
                sellPrice: productData.sellPrice,
                costPrice: productData.costPrice,
                stock: productData.stock,
                initialStock: productData.stock,
                minStock: productData.minStock,
                fieldChanges,
              },
            },
          });
        };

        if (input.action === 'create') {
          const requestedName = String(input.name || input.productName || '').trim();
          const pendingRow = await findPendingProductCreate(storeId, requestedName);
          const canonicalName =
            pendingRow && !requestedName
              ? pendingRow.actionPayload?.name || pendingRow.actionPayload?.productData?.name
              : requestedName ||
                pendingRow?.actionPayload?.name ||
                pendingRow?.actionPayload?.productData?.name ||
                '';
          return buildAndRegisterProductCreate({
            rawName:
              pendingRow &&
              normalizeNameKey(requestedName) !==
                normalizeNameKey(
                  pendingRow.actionPayload?.name ||
                    pendingRow.actionPayload?.productData?.name,
                )
                ? pendingRow.actionPayload?.name ||
                  pendingRow.actionPayload?.productData?.name
                : canonicalName,
            pendingRow,
            resolvedSup: resolvedSupplier,
          });
        }

        const resolved = await resolveActiveProduct(storeId, {
          productId: input.productId,
          productName: input.productName || input.name,
        });
        if (resolved.error) {
          // Jika produk belum ada di DB tetapi sedang ada di kartu pending Tambah Produk,
          // arahkan revisi ke kartu pending create tersebut agar tidak gagal/duplikat.
          const pendingRow = await findPendingProductCreate(
            storeId,
            input.productName || input.name || '',
          );
          if (pendingRow) {
            return buildAndRegisterProductCreate({
              rawName:
                pendingRow.actionPayload?.name ||
                pendingRow.actionPayload?.productData?.name,
              pendingRow,
              resolvedSup: resolvedSupplier,
            });
          }
          return { status: 'validation_error', message: resolved.error };
        }
        const prod = resolved.product;
        const updates = {};
        const fieldChanges = [];

        if (input.name != null && input.productName && String(input.name).trim() && String(input.name).trim() !== prod.name) {
          updates.name = String(input.name).trim();
          fieldChanges.push({ label: 'Nama Produk', before: prod.name, after: updates.name });
        }
        if (input.variant != null) {
          updates.variant = String(input.variant).trim() || null;
          fieldChanges.push({ label: 'Varian', before: prod.variant || '-', after: updates.variant || '-' });
        }
        if (input.category != null && String(input.category).trim()) {
          updates.category = String(input.category).trim();
          fieldChanges.push({ label: 'Kategori', before: prod.category, after: updates.category });
        }
        if (input.unit != null && String(input.unit).trim()) {
          updates.unit = String(input.unit).trim();
          fieldChanges.push({ label: 'Satuan Jual', before: prod.unit, after: updates.unit });
        }
        if (input.packUnit != null && String(input.packUnit).trim()) {
          updates.packUnit = normalizeWarungUnit(input.packUnit);
          fieldChanges.push({
            label: 'Satuan Kemasan',
            before: prod.packUnit || '-',
            after: updates.packUnit,
          });
        }
        if (input.packConversion != null && Number(input.packConversion) > 0) {
          updates.packConversion = Math.floor(Number(input.packConversion));
          const packLabel = updates.packUnit || prod.packUnit || 'kemasan';
          fieldChanges.push({
            label: 'Isi per Kemasan',
            before: prod.packConversion ? `${prod.packConversion} ${prod.unit}` : '-',
            after: `${updates.packConversion} ${updates.unit || prod.unit}/${packLabel}`,
          });
        }
        if (input.sellPrice != null) {
          updates.sellPrice = input.sellPrice;
          fieldChanges.push({
            label: 'Harga Jual',
            before: formatRupiahPlain(prod.sellPrice),
            after: formatRupiahPlain(input.sellPrice),
          });
        }
        if (input.costPrice != null) {
          updates.costPrice = input.costPrice;
          fieldChanges.push({
            label: 'Harga Modal',
            before: formatRupiahPlain(prod.costPrice),
            after: formatRupiahPlain(input.costPrice),
          });
        }
        if (input.minStock != null) {
          updates.minStock = input.minStock;
          fieldChanges.push({
            label: 'Stok Minimum',
            before: `${prod.minStock} ${prod.unit}`,
            after: `${input.minStock} ${updates.unit || prod.unit}`,
          });
        }
        if (input.aliases != null) {
          const parsedAliases = parseAliases(input.aliases);
          updates.aliases = parsedAliases;
          fieldChanges.push({
            label: 'Alias Suara',
            before: Array.isArray(prod.aliases) && prod.aliases.length > 0 ? prod.aliases.join(', ') : '-',
            after: parsedAliases.join(', ') || '-',
          });
        }
        if (resolvedSupplier) {
          updates.defaultSupplierId = resolvedSupplier.id;
          fieldChanges.push({
            label: 'Supplier Default',
            before: prod.defaultSupplierId ? 'Supplier lama' : '-',
            after: resolvedSupplier.name,
          });
        }

        if (Object.keys(updates).length === 0) {
          if (input.stock != null || input.initialStock != null) {
            return {
              status: 'validation_error',
              message:
                'manageProduct tidak mengubah jumlah stok aktual produk yang sudah ada. Gunakan tool prepareStockOpname untuk revisi atau penyesuaian stok fisik.',
            };
          }
          return {
            status: 'validation_error',
            message: 'Tidak ada perubahan produk yang disebutkan.',
          };
        }

        const prodLabel = formatProductDisplayName(prod.name, prod.variant);
        return registerPending({
          toolName: 'manageProduct',
          riskLevel: 'medium',
          referenceCode: prod.sku,
          actionSummary: `Ubah produk ${prodLabel}`,
          reasoning: 'Perubahan harga atau detail produk menunggu konfirmasi pemilik.',
          actionPayload: {
            toolName: 'manageProduct',
            action: 'update',
            productId: prod.id,
            productName: prodLabel,
            updates,
            cardTitle: `Ubah Produk · ${prodLabel}`,
            cardDescription: `SKU ${prod.sku} · ${fieldChanges.map((f) => f.label).join(', ')}.`,
            primaryLabel: 'Simpan Perubahan',
            cardArgs: {
              productId: prod.id,
              productName: prodLabel,
              fieldChanges,
            },
          },
          payloadBefore: {
            name: prodLabel,
            sellPrice: prod.sellPrice,
            costPrice: prod.costPrice,
            minStock: prod.minStock,
          },
        });
      },
    }),

    manageCustomer: tool({
      description: 'HITL medium: ubah nama/WA/catatan pelanggan kasbon.',
      inputSchema: z.object({
        action: z.enum(['update']),
        customerName: z.string(),
        name: optStr(),
        phone: optStr(),
        notes: optStr(),
      }),
      execute: async ({ action, customerId, customerName, name, phone, notes }) => {
        executedTools.push('manageCustomer');
        const custRes = await resolveCustomer(storeId, { customerId, customerName });
        if (custRes.error) return { status: 'validation_error', message: custRes.error };
        if (!custRes.customer) {
          return {
            status: 'validation_error',
            message: `Pelanggan "${customerName || customerId || ''}" tidak ditemukan.`,
          };
        }
        const cust = custRes.customer;
        const updates = {};
        const fieldChanges = [];

        if (name != null && String(name).trim() && String(name).trim() !== cust.name) {
          updates.name = String(name).trim();
          fieldChanges.push({ label: 'Nama Pelanggan', before: cust.name, after: updates.name });
        }
        if (phone != null && String(phone).trim() !== '') {
          const normalized = normalizeWhatsAppNumber(phone);
          if (!isValidWhatsAppNumber(normalized)) {
            return {
              status: 'validation_error',
              message: 'Format nomor WA pelanggan tidak valid (gunakan 08... atau 628...).',
            };
          }
          updates.phone = normalized;
          fieldChanges.push({
            label: 'Nomor WhatsApp',
            before: cust.phone || '-',
            after: normalized,
          });
        }
        if (notes != null) {
          const cleanNotes = String(notes).trim();
          updates.notes = cleanNotes || null;
          fieldChanges.push({
            label: 'Catatan',
            before: cust.notes || '-',
            after: cleanNotes || '-',
          });
        }

        if (Object.keys(updates).length === 0) {
          return {
            status: 'validation_error',
            message: 'Tidak ada perubahan data pelanggan yang disebutkan.',
          };
        }

        return registerPending({
          toolName: 'manageCustomer',
          riskLevel: 'medium',
          referenceCode: updates.phone || cust.phone || null,
          actionSummary: `Ubah kontak pelanggan ${cust.name}`,
          reasoning: 'Perubahan data kontak pelanggan kasbon menunggu konfirmasi pemilik.',
          actionPayload: {
            toolName: 'manageCustomer',
            action,
            customerId: cust.id,
            customerName: updates.name || cust.name,
            updates,
            cardTitle: `Ubah Pelanggan · ${cust.name}`,
            cardDescription: `Memperbarui ${fieldChanges.map((f) => f.label.toLowerCase()).join(', ')}.`,
            primaryLabel: 'Simpan Perubahan',
            cardArgs: {
              customerId: cust.id,
              customerName: updates.name || cust.name,
              customerPhone: updates.phone || cust.phone || '',
              fieldChanges,
            },
          },
          payloadBefore: {
            name: cust.name,
            phone: cust.phone,
            notes: cust.notes,
          },
        });
      },
    }),

    receivePurchaseOrder: tool({
      description:
        'HITL medium: terima barang PO (po) atau langsung (direct). Isi unitsPerPack jika menerima kemasan grosir (mis. dus) yang belum memiliki isi per kemasan di data produk.',
      inputSchema: z.object({
        mode: z.enum(['po', 'direct']),
        poCode: optStr(),
        supplierName: optStr(),
        items: z
          .array(
            z.object({
              productName: z.string(),
              qtyPacks: z.number().int().positive(),
              unitPrice: optIntPos(),
              unitsPerPack: optIntPos().describe(
                'Isi satuan jual per 1 kemasan (mis. 12 atau 24) bila belum diatur di produk.',
              ),
            }),
          )
          .nullish(),
        actualTotal: optIntPos(),
        notes: optStr(),
      }),
      execute: async ({
        mode,
        purchaseOrderId,
        poCode,
        supplierId,
        supplierName,
        items,
        actualTotal,
        notes,
      }) => {
        executedTools.push('receivePurchaseOrder');

        if (mode === 'po') {
          const po = await resolvePurchaseOrder(storeId, { purchaseOrderId, poCode });
          if (!po) {
            return {
              status: 'validation_error',
              message: 'PO tidak ditemukan. Sebutkan kode PO yang sudah dikirim.',
            };
          }
          if (po.status !== 'sent') {
            return {
              status: 'validation_error',
              message: `Pesanan ${po.poCode} tidak bisa diterima karena berstatus ${po.status} (harus berstatus sent).`,
            };
          }

          const poItems = await db
            .select()
            .from(purchaseOrderItems)
            .where(eq(purchaseOrderItems.purchaseOrderId, po.id));
          const prodIds = poItems.map((it) => it.productId);
          const prodRows = prodIds.length > 0
            ? await db.select().from(products).where(inArray(products.id, prodIds))
            : [];
          const prodMap = new Map(prodRows.map((p) => [p.id, p]));

          const resolvePoItemReceiveConv = (poItem, prod, explicitUnitsPerPack = null) => {
            if (isEquivalentUnit(poItem.packUnit, prod.unit)) {
              return { conversion: 1, needsClarification: false };
            }
            if (explicitUnitsPerPack && explicitUnitsPerPack > 1) {
              return { conversion: explicitUnitsPerPack, needsClarification: false };
            }
            const inferredFromPrompt = extractPackConversionFromPrompt(
              rawPrompt,
              poItem.packUnit,
            );
            if (inferredFromPrompt && inferredFromPrompt > 1) {
              return { conversion: inferredFromPrompt, needsClarification: false };
            }
            const derivedFromPo =
              Number(poItem.qtyPacks || 0) > 0 && Number(poItem.qtyBaseUnits || 0) > 0
                ? Math.max(
                    1,
                    Math.round(
                      Number(poItem.qtyBaseUnits) / Number(poItem.qtyPacks),
                    ),
                  )
                : 1;
            if (derivedFromPo > 1) {
              return { conversion: derivedFromPo, needsClarification: false };
            }
            if (
              prod.packUnit &&
              isEquivalentUnit(poItem.packUnit, prod.packUnit) &&
              Number(prod.packConversion || 1) > 1
            ) {
              return {
                conversion: Math.max(1, Number(prod.packConversion || 1)),
                needsClarification: false,
              };
            }
            return { conversion: 1, needsClarification: true };
          };

          const serviceItems = [];
          const changes = [];
          const impacts = [];

          if (!items || items.length === 0) {
            for (const poItem of poItems) {
              const remainingPacks = Math.max(
                0,
                Number(poItem.qtyPacks) - Number(poItem.receivedQtyPacks || 0),
              );
              if (remainingPacks <= 0) continue;
              const prod = prodMap.get(poItem.productId);
              if (!prod) continue;
              const prodLabel = formatProductDisplayName(prod.name, prod.variant);
              const convInfo = resolvePoItemReceiveConv(poItem, prod, null);
              if (convInfo.needsClarification) {
                return {
                  status: 'validation_error',
                  needsClarification: true,
                  message: `Untuk mencatat penerimaan ${remainingPacks} ${poItem.packUnit} ${prodLabel}, 1 ${poItem.packUnit} isinya berapa ${prod.unit} ya supaya penambahan stoknya tepat?`,
                };
              }
              const addedBase = remainingPacks * convInfo.conversion;
              serviceItems.push({
                productId: prod.id,
                qtyReceivedNow: remainingPacks,
                ...(convInfo.conversion > 1 ? { unitsPerPack: convInfo.conversion } : {}),
              });
              changes.push({
                productId: prod.id,
                productName: prodLabel,
                beforeQty: Number(prod.stock),
                afterQty: Number(prod.stock) + addedBase,
                sellUnit: prod.unit,
              });
              const unitDetail =
                !isEquivalentUnit(poItem.packUnit, prod.unit) && convInfo.conversion > 1
                  ? ` (+${addedBase} ${prod.unit})`
                  : '';
              impacts.push(
                `${prodLabel}: +${remainingPacks} ${poItem.packUnit}${unitDetail}.`,
              );
            }
          } else {
            for (const reqItem of items) {
              const resolved = await resolveActiveProduct(storeId, reqItem);
              if (resolved.error) return { status: 'validation_error', message: resolved.error };
              const prod = resolved.product;
              const prodLabel = formatProductDisplayName(prod.name, prod.variant);
              const poItem = poItems.find((pi) => pi.productId === prod.id);
              if (!poItem) {
                return {
                  status: 'validation_error',
                  message: `Produk ${prodLabel} tidak ada di pesanan ${po.poCode}.`,
                };
              }
              const convInfo = resolvePoItemReceiveConv(
                poItem,
                prod,
                reqItem.unitsPerPack ?? null,
              );
              if (convInfo.needsClarification) {
                return {
                  status: 'validation_error',
                  needsClarification: true,
                  message: `Untuk mencatat penerimaan ${reqItem.qtyPacks} ${poItem.packUnit} ${prodLabel}, 1 ${poItem.packUnit} isinya berapa ${prod.unit} ya supaya penambahan stoknya tepat?`,
                };
              }
              const addedBase = reqItem.qtyPacks * convInfo.conversion;
              serviceItems.push({
                productId: prod.id,
                qtyReceivedNow: reqItem.qtyPacks,
                ...(convInfo.conversion > 1 ? { unitsPerPack: convInfo.conversion } : {}),
                ...(reqItem.unitPrice ? { actualUnitPrice: reqItem.unitPrice } : {}),
              });
              changes.push({
                productId: prod.id,
                productName: prodLabel,
                beforeQty: Number(prod.stock),
                afterQty: Number(prod.stock) + addedBase,
                sellUnit: prod.unit,
              });
              const unitDetail =
                !isEquivalentUnit(poItem.packUnit, prod.unit) && convInfo.conversion > 1
                  ? ` (+${addedBase} ${prod.unit})`
                  : '';
              impacts.push(
                `${prodLabel}: +${reqItem.qtyPacks} ${poItem.packUnit}${unitDetail}${reqItem.unitPrice ? ` @ ${formatRupiahPlain(reqItem.unitPrice)}` : ''}.`,
              );
            }
          }

          if (serviceItems.length === 0) {
            return {
              status: 'validation_error',
              message: `Seluruh barang pada pesanan ${po.poCode} sudah diterima sebelumnya.`,
            };
          }

          if (actualTotal) {
            impacts.push(`Total aktual dicatat: ${formatRupiahPlain(actualTotal)} (harga referensi ikut diperbarui).`);
          }

          return registerPending({
            toolName: 'receivePurchaseOrder',
            riskLevel: 'medium',
            referenceCode: po.poCode,
            actionSummary: `Terima barang ${po.poCode} (${serviceItems.length} item)`,
            reasoning: 'Penerimaan barang PO akan menambah stok produk dan memperbarui riwayat harga beli.',
            actionPayload: {
              toolName: 'receivePurchaseOrder',
              mode: 'po',
              purchaseOrderId: po.id,
              poCode: po.poCode,
              items: serviceItems,
              actualTotal,
              cardTitle: `Terima Barang · ${po.poCode}`,
              cardDescription: `Mencatat kedatangan ${serviceItems.length} item pesanan.`,
              primaryLabel: 'Konfirmasi Terima Barang',
              cardArgs: {
                poCode: po.poCode,
                changes,
                impacts,
                totalAmount: actualTotal || Number(po.estimatedTotal || 0),
              },
            },
          });
        }

        // mode === 'direct'
        if (!items || items.length === 0) {
          return {
            status: 'validation_error',
            message: 'Sebutkan minimal 1 produk & jumlah untuk barang masuk langsung.',
          };
        }

        let targetSupplier = null;
        if (supplierId || supplierName) {
          const supRes = await resolveSupplier(storeId, { supplierId, supplierName });
          if (supRes.error) return { status: 'validation_error', message: supRes.error };
          targetSupplier = supRes.supplier;
        }

        const serviceItems = [];
        const changes = [];
        const impacts = [];
        for (const reqItem of items) {
          const resolved = await resolveActiveProduct(storeId, reqItem);
          if (resolved.error) return { status: 'validation_error', message: resolved.error };
          const prod = resolved.product;
          const usePurchaseUnit = reqItem.usePurchaseUnit !== false && Boolean(prod.packUnit);
          const unitLabel = usePurchaseUnit ? prod.packUnit : prod.unit;
          const multiplier = usePurchaseUnit ? Math.max(1, Number(prod.packConversion || 1)) : 1;
          const addedBase = reqItem.qtyPacks * multiplier;

          serviceItems.push({
            productId: prod.id,
            qty: reqItem.qtyPacks,
            usePurchaseUnit,
            ...(reqItem.unitPrice ? { pricePerUnit: reqItem.unitPrice } : {}),
          });
          const prodLabel = formatProductDisplayName(prod.name, prod.variant);
          changes.push({
            productId: prod.id,
            productName: prodLabel,
            beforeQty: Number(prod.stock),
            afterQty: Number(prod.stock) + addedBase,
            sellUnit: prod.unit,
          });
          impacts.push(
            `${prodLabel}: +${reqItem.qtyPacks} ${unitLabel} (+${addedBase} ${prod.unit})${reqItem.unitPrice ? ` @ ${formatRupiahPlain(reqItem.unitPrice)}` : ''}.`,
          );
        }

        return registerPending({
          toolName: 'receivePurchaseOrder',
          riskLevel: 'medium',
          actionSummary: `Barang masuk langsung (${serviceItems.length} item)${targetSupplier ? ` dari ${targetSupplier.name}` : ''}`,
          reasoning: 'Pencatatan barang masuk langsung akan menambah stok dan memperbarui harga modal/referensi bila diisi.',
          actionPayload: {
            toolName: 'receivePurchaseOrder',
            mode: 'direct',
            supplierId: targetSupplier?.id || null,
            supplierName: targetSupplier?.name || 'Beli langsung',
            items: serviceItems,
            actualTotal,
            notes: notes || '',
            cardTitle: `Barang Masuk · ${targetSupplier?.name || 'Beli Langsung'}`,
            cardDescription: `Menambah stok dari ${serviceItems.length} produk.`,
            primaryLabel: 'Simpan Barang Masuk',
            cardArgs: {
              supplierName: targetSupplier?.name || 'Beli di pasar / toko',
              changes,
              impacts,
              totalAmount: actualTotal || 0,
            },
          },
        });
      },
    }),

    updateStoreSettings: tool({
      description: 'HITL medium: ubah profil warung, waMode, atau TTS. PIN dilarang.',
      inputSchema: z.object({
        storeName: optStr(),
        address: optStr(),
        phone: optStr(),
        waMode: z.enum(['sandbox', 'real']).nullish(),
        ttsProvider: z.enum(['elevenlabs', 'webspeech']).nullish(),
        ttsAutoPlay: optBool(),
      }),
      execute: async ({ storeName, address, phone, waMode, ttsProvider, ttsAutoPlay }) => {
        executedTools.push('updateStoreSettings');

        const profileUpdates = {};
        const waUpdates = {};
        const ttsUpdates = {};
        const fieldChanges = [];
        const impacts = [];

        if (storeName != null && String(storeName).trim() && String(storeName).trim() !== store.name) {
          profileUpdates.name = String(storeName).trim();
          fieldChanges.push({ label: 'Nama Warung', before: store.name, after: profileUpdates.name });
        }
        if (address != null) {
          const cleanAddr = String(address).trim();
          profileUpdates.address = cleanAddr || null;
          fieldChanges.push({ label: 'Alamat', before: store.address || '-', after: cleanAddr || '-' });
        }
        if (phone != null && String(phone).trim() !== '') {
          const normalized = normalizeWhatsAppNumber(phone);
          if (!isValidWhatsAppNumber(normalized)) {
            return {
              status: 'validation_error',
              message: 'Format nomor HP/WA warung tidak valid (gunakan 08... atau 628...).',
            };
          }
          profileUpdates.phone = normalized;
          fieldChanges.push({ label: 'No. HP/WA Warung', before: store.phone || '-', after: normalized });
        }
        if (waMode != null && waMode !== store.waMode) {
          waUpdates.waMode = waMode;
          fieldChanges.push({
            label: 'Mode WhatsApp',
            before: store.waMode === 'real' ? 'WhatsApp Asli' : 'Sandbox (Simulasi)',
            after: waMode === 'real' ? 'WhatsApp Asli' : 'Sandbox (Simulasi)',
          });
          if (waMode === 'real' && !store.waGatewayToken && !process.env.WA_GATEWAY_TOKEN) {
            impacts.push('Mode WhatsApp Asli akan menyediakan tombol Buka WhatsApp (wa.me) untuk mengirim langsung dari WhatsApp Anda.');
          }
        }
        if (ttsProvider != null && ttsProvider !== store.ttsProvider) {
          ttsUpdates.ttsProvider = ttsProvider;
          fieldChanges.push({ label: 'Mesin Suara TTS', before: store.ttsProvider || 'elevenlabs', after: ttsProvider });
        }
        if (ttsAutoPlay != null && Boolean(ttsAutoPlay) !== Boolean(store.ttsAutoPlay)) {
          ttsUpdates.ttsAutoPlay = Boolean(ttsAutoPlay);
          fieldChanges.push({
            label: 'Auto-Play Suara',
            before: store.ttsAutoPlay ? 'Aktif' : 'Mati',
            after: ttsAutoPlay ? 'Aktif' : 'Mati',
          });
        }

        if (fieldChanges.length === 0) {
          return {
            status: 'validation_error',
            message: 'Tidak ada perubahan pengaturan warung yang disebutkan.',
          };
        }

        return registerPending({
          toolName: 'updateStoreSettings',
          riskLevel: 'medium',
          actionSummary: `Ubah pengaturan warung (${fieldChanges.map((f) => f.label).join(', ')})`,
          reasoning: 'Perubahan profil/mode WhatsApp/suara warung menunggu konfirmasi pemilik.',
          actionPayload: {
            toolName: 'updateStoreSettings',
            profileUpdates,
            waUpdates,
            ttsUpdates,
            cardTitle: `Ubah Pengaturan Warung`,
            cardDescription: fieldChanges.map((f) => f.label).join(', '),
            primaryLabel: 'Simpan Pengaturan',
            cardArgs: {
              fieldChanges,
              impacts,
            },
          },
          payloadBefore: {
            name: store.name,
            address: store.address,
            phone: store.phone,
            waMode: store.waMode,
            ttsProvider: store.ttsProvider,
            ttsAutoPlay: store.ttsAutoPlay,
          },
        });
      },
    }),
  };
}
