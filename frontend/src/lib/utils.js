import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const customTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'display',
            'metric',
            'title',
            'section',
            'card',
            'body',
            'body-sm',
            'label',
            'caption',
          ],
        },
      ],
    },
  },
});

export function cn(...inputs) {
  return customTwMerge(clsx(inputs));
}

const rupiahFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
});

/**
 * Format angka ke Rupiah Indonesia sesuai DESIGN.md §3.3:
 * contoh: Rp 1.245.000, angka nol ditulis Rp 0.
 */
export function formatRupiah(value) {
  const num = Number(value);
  const safeValue = Number.isFinite(num) ? Math.round(num) : 0;
  return rupiahFormatter.format(safeValue).replace('Rp', 'Rp\u00A0').replace(/\u00A0+/g, '\u00A0');
}

/**
 * Format angka bulat dengan pemisah ribuan Indonesia (contoh: 1.245).
 */
export function formatNumber(value) {
  const num = Number(value);
  return numberFormatter.format(Number.isFinite(num) ? Math.round(num) : 0);
}

/**
 * Format persentase maksimal 1 desimal dengan koma Indonesia (contoh: 33,3%).
 */
export function formatPercent(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0%';
  const rounded = Math.round(num * 10) / 10;
  const formatted = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(1).replace('.', ',');
  return `${formatted}%`;
}

/**
 * Format tanda selisih eksplisit sesuai DESIGN.md §3.3:
 * +1, −3 (U+2212), atau "Sesuai" jika 0.
 */
export function formatSignedDiff(diff) {
  const num = Number(diff) || 0;
  if (num === 0) return 'Sesuai';
  if (num > 0) return `+${formatNumber(num)}`;
  return `\u2212${formatNumber(Math.abs(num))}`;
}

const SHORT_MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

function toWIBParts(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return {
    day: Number(map.day),
    monthIndex: Number(map.month) - 1,
    year: map.year,
    hour: map.hour === '24' ? '00' : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Format jam WIB 24-jam (HH:mm) untuk hari ini.
 */
export function formatTimeWIB(dateInput) {
  const parts = toWIBParts(dateInput);
  if (!parts) return '--:--';
  return `${parts.hour}:${parts.minute}`;
}

/**
 * Format tanggal & jam riwayat (contoh: 10 Des, 14:32).
 */
export function formatDateTimeWIB(dateInput) {
  const parts = toWIBParts(dateInput);
  if (!parts) return '-';
  const monthLabel = SHORT_MONTHS_ID[parts.monthIndex] || 'Jan';
  return `${parts.day} ${monthLabel}, ${parts.hour}:${parts.minute}`;
}

/**
 * Format timestamp audit trail untuk JetBrains Mono (contoh: 10 Des, 14:32:08).
 */
export function formatAuditTimestamp(dateInput) {
  const parts = toWIBParts(dateInput);
  if (!parts) return '-';
  const monthLabel = SHORT_MONTHS_ID[parts.monthIndex] || 'Jan';
  return `${parts.day} ${monthLabel}, ${parts.hour}:${parts.minute}:${parts.second}`;
}

/**
 * Sapaan waktu harian untuk Hero Voice Card di Beranda.
 */
export function getTimeGreeting(date = new Date()) {
  const parts = toWIBParts(date);
  const hour = parts ? Number(parts.hour) : date.getHours();
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

function normalizeSizeTokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/(\d+)\s*(?:liter|ltr)\b/g, '$1l')
    .replace(/(\d+)\s*(?:kilogram|kilo|kg)\b/g, '$1kg')
    .replace(/(\d+)\s*(?:gram|gr|g)\b/g, '$1g')
    .replace(/(\d+)\s*(?:mililiter|ml)\b/g, '$1ml')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Gabungkan nama produk + varian tanpa duplikasi
 * (contoh: ("Aqua", "Kecil") -> "Aqua Kecil"; ("Aqua 600ml", "600ml") -> "Aqua 600ml").
 * Menerima objek produk { name, variant, displayName } atau pasangan (name, variant).
 */
export function formatProductDisplayName(nameOrProduct, variantArg = '') {
  if (nameOrProduct && typeof nameOrProduct === 'object') {
    if (nameOrProduct.displayName) return String(nameOrProduct.displayName).trim();
    return formatProductDisplayName(
      nameOrProduct.name ?? nameOrProduct.productName ?? '',
      nameOrProduct.variant ?? '',
    );
  }
  const cleanName = String(nameOrProduct || '').trim();
  const cleanVariant = String(variantArg || '').trim();
  if (!cleanName) return cleanVariant;
  if (!cleanVariant) return cleanName;

  const normName = normalizeSizeTokens(cleanName);
  const normVariant = normalizeSizeTokens(cleanVariant);
  const escaped = normVariant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(?:^|[\\s\\-/(])${escaped}(?:$|[\\s\\-/),])`, 'i').test(normName)) {
    return cleanName;
  }

  const variantSizeMatch = normVariant.match(
    /^(?:isi\s+)?(\d+(?:[.,]\d+)?(?:ml|l|kg|g)?)\b/,
  );
  if (variantSizeMatch?.[1]) {
    const sizeTok = variantSizeMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|\\s)${sizeTok}(?:$|\\s)`, 'i').test(normName)) {
      return cleanName;
    }
  }

  return `${cleanName} ${cleanVariant}`;
}

/**
 * Normalisasi nomor WhatsApp Indonesia ke format 628...
 */
export function normalizeWhatsAppNumber(raw) {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function isValidWhatsAppNumber(raw) {
  const normalized = normalizeWhatsAppNumber(raw);
  return /^628\d{7,12}$/.test(normalized);
}
