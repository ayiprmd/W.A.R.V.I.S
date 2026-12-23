const ONES = [
  '',
  'satu',
  'dua',
  'tiga',
  'empat',
  'lima',
  'enam',
  'tujuh',
  'delapan',
  'sembilan',
  'sepuluh',
  'sebelas',
];

function numberToIndonesianWords(num) {
  const n = Math.floor(Math.abs(Number(num) || 0));
  if (n === 0) return 'nol';
  if (n < 12) return ONES[n];
  if (n < 20) return `${numberToIndonesianWords(n - 10)} belas`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const rem = n % 10;
    return rem === 0
      ? `${ONES[tens]} puluh`
      : `${ONES[tens]} puluh ${ONES[rem]}`;
  }
  if (n < 200) {
    const rem = n - 100;
    return rem === 0 ? 'seratus' : `seratus ${numberToIndonesianWords(rem)}`;
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rem = n % 100;
    return rem === 0
      ? `${ONES[hundreds]} ratus`
      : `${ONES[hundreds]} ratus ${numberToIndonesianWords(rem)}`;
  }
  if (n < 2000) {
    const rem = n - 1000;
    return rem === 0 ? 'seribu' : `seribu ${numberToIndonesianWords(rem)}`;
  }
  if (n < 1_000_000) {
    const thousands = Math.floor(n / 1000);
    const rem = n % 1000;
    return rem === 0
      ? `${numberToIndonesianWords(thousands)} ribu`
      : `${numberToIndonesianWords(thousands)} ribu ${numberToIndonesianWords(rem)}`;
  }
  if (n < 1_000_000_000) {
    const millions = Math.floor(n / 1_000_000);
    const rem = n % 1_000_000;
    return rem === 0
      ? `${numberToIndonesianWords(millions)} juta`
      : `${numberToIndonesianWords(millions)} juta ${numberToIndonesianWords(rem)}`;
  }
  if (n < 1_000_000_000_000) {
    const billions = Math.floor(n / 1_000_000_000);
    const rem = n % 1_000_000_000;
    return rem === 0
      ? `${numberToIndonesianWords(billions)} miliar`
      : `${numberToIndonesianWords(billions)} miliar ${numberToIndonesianWords(rem)}`;
  }
  return String(n);
}

function digitsToWords(digitStr) {
  return String(digitStr || '')
    .split('')
    .map((ch) => (ch === '0' ? 'nol' : ONES[Number(ch)] || ch))
    .join(' ');
}

function phoneNumberToIndonesianWords(rawPhone) {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return null;
  if (digits.startsWith('628')) {
    digits = `0${digits.slice(2)}`;
  } else if (!digits.startsWith('08')) {
    return null;
  }

  const groups = [];
  for (let i = 0; i < digits.length; i += 4) {
    groups.push(digitsToWords(digits.slice(i, i + 4)));
  }
  return groups.join(', ');
}

function decimalNumberToWords(rawIntPart, rawDecPart) {
  const intVal = Number(String(rawIntPart || '0').replace(/\./g, ''));
  const intWords = numberToIndonesianWords(intVal);
  if (!rawDecPart) return intWords;
  const trimmedDec = String(rawDecPart).trim();
  if (!trimmedDec) return intWords;
  return `${intWords} koma ${digitsToWords(trimmedDec)}`;
}

function unitQuantityToIndonesianWords(rawQty) {
  const value = String(rawQty || '').trim();
  if (!value) return '';

  // Format desimal Indonesia dengan koma, mis. "1,5" atau "1.000,5"
  if (value.includes(',')) {
    const [intPart, decPart] = value.split(',');
    return decimalNumberToWords(intPart, decPart);
  }

  // Format desimal titik: 0.xxx atau X.x / X.xx (mis. "1.5L", "0.25kg", "0.125kg")
  const zeroDecMatch = value.match(/^0\.(\d+)$/);
  if (zeroDecMatch) {
    return decimalNumberToWords('0', zeroDecMatch[1]);
  }
  const dotDecMatch = value.match(/^(\d+)\.(\d{1,2})$/);
  if (dotDecMatch) {
    return decimalNumberToWords(dotDecMatch[1], dotDecMatch[2]);
  }

  // Format ribuan Indonesia dengan titik, mis. "1.000" atau "1.500"
  if (/^\d{1,3}(?:\.\d{3})+$/.test(value)) {
    return numberToIndonesianWords(Number(value.replace(/\./g, '')));
  }

  // Bilangan bulat biasa
  if (/^\d+$/.test(value)) {
    return numberToIndonesianWords(Number(value));
  }

  return value;
}

function capitalizeFirstLetter(str) {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Mengubah teks balasan mentah menjadi ejaan lisan Bahasa Indonesia yang natural
 * khusus untuk dikirim ke engine TTS (ElevenLabs / Web Speech fallback).
 * Tidak mengubah teks respons yang ditampilkan pada UI chat.
 */
export function normalizeTextForIndonesianTTS(rawText) {
  if (!rawText) return '';

  let text = String(rawText)
    // Normalkan spasi non-breaking Unicode (\u00A0, \u202F) dan semua varian Unicode dash
    // (hyphen, non-breaking hyphen, figure/en/em dash, minus) ke ASCII
    // agar pola kode PO/TRX seperti "PO‑2026‑0143" atau "TRX–2026–0413" selalu terdeteksi.
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    // Ubah link markdown [label](url) menjadi label saja.
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Ubah panah perubahan (mis. "0 -> 3" atau "0 → 3") sebelum strip karakter markdown.
    .replace(/\s*(?:->|→)\s*/g, ' menjadi ')
    // Bersihkan simbol markdown (*, _, `, #, >) tanpa menghapus tanda minus angka.
    .replace(/[`*_#>]+/g, ' ');

  // 0. Skip kode transaksi & PO (TRX-YYYY-NNNN, PO-YYYY-NNNN, dll.) agar tidak dibacakan TTS.
  text = text
    .replace(
      /\(\s*(?:(?:kode|no\.?|nomor)\s*:?\s*)?(?:TRX|PO)\s*-\s*(?:\d{4}|DIR|OPN)\s*-\s*\d+(?:\s*,\s*(?:TRX|PO)\s*-\s*(?:\d{4}|DIR|OPN)\s*-\s*\d+)*\s*\)/gi,
      ' ',
    )
    .replace(
      /(?:\s*[·•—–-]\s*)?#?\b(?:TRX|PO)\s*-\s*(?:\d{4}|DIR|OPN)\s*-\s*\d+\b(?:\s*[·•—–-](?=\s|$))?/gi,
      ' ',
    );

  // 0b. Eja nomor telepon/WA (628..., +628..., 08..., panjang 9-15 digit) per digit
  //     dengan jeda koma tiap 4 digit agar tidak dibacakan sebagai bilangan triliunan.
  text = text
    .replace(
      /(?<=[\p{L}\p{N}])\s*\(\s*(\+?628[\d-]{6,16}|08[\d-]{7,16})\s*\)/gu,
      (match, rawPhone) => {
        const spelled = phoneNumberToIndonesianWords(rawPhone);
        return spelled ? `, ${spelled}` : match;
      },
    )
    .replace(
      /(?<![\p{L}\p{N}])(\+?628[\d-]{6,16}|08[\d-]{7,16})(?![\p{L}\p{N}])/gu,
      (match, rawPhone) => {
        const spelled = phoneNumberToIndonesianWords(rawPhone);
        return spelled || match;
      },
    );

  // 1. Nominal Rupiah -> terbilang penuh Bahasa Indonesia.
  // Contoh: "Rp25.000", "Rp 154.500", "Rp. 1.000", "Rp0", "-Rp5.000", "Rp25.000,-", "Rp25.000,50"
  text = text.replace(
    /(?<=^|[\s([,:;/—–"'])(-?)Rp\.?\s*(-?)\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(-|\d{1,2}))?(?:\s*rupiah\b)?/gi,
    (match, negBefore, negAfter, intPart, decPart) => {
      const isNegative = Boolean(negBefore || negAfter);
      const numericInt = Number(intPart.replace(/\./g, ''));
      if (!Number.isFinite(numericInt)) return match;

      let words = numberToIndonesianWords(numericInt);
      if (decPart && decPart !== '-' && !/^0+$/.test(decPart)) {
        words += ` koma ${digitsToWords(decPart)}`;
      }
      if (isNegative && numericInt > 0) {
        words = `minus ${words}`;
      }
      return `${words} rupiah`;
    },
  );

  // 2. Persentase & desimal Indonesia -> terbilang persen.
  // Contoh: "19,3%" / "19.3%" -> "sembilan belas koma tiga persen", "20%" -> "dua puluh persen"
  text = text.replace(
    /(?<=^|[\s([,:;/—–"'])(-?)(\d+)(?:[,.](\d+))?\s*%/g,
    (match, neg, intPart, decPart) => {
      const words = decimalNumberToWords(intPart, decPart);
      const sign = neg ? 'minus ' : '';
      return `${sign}${words} persen`;
    },
  );

  // 3. Angka + spasi opsional + satuan warung -> terbilang penuh Bahasa Indonesia + satuan lengkap.
  // Contoh: "250 g" / "250g" -> "dua ratus lima puluh gram", "600ml" -> "enam ratus mililiter", "1,5 L" -> "satu koma lima liter"
  text = text
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*ml\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} mililiter`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*mg\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} miligram`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*kg\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} kilogram`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*(?:gr|g)\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} gram`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*l\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} liter`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*pcs\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} buah`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*btl\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} botol`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*bks\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} bungkus`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*rtg\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} renceng`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*krt\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} karton`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*lsn\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} lusin`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*sct\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} saset`,
    )
    .replace(
      /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)*)\s*ltr\b/giu,
      (_, qty) => `${unitQuantityToIndonesianWords(qty)} liter`,
    )
    .replace(/\s*\/\s*hari\b/gi, ' per hari')
    .replace(/\bpcs\b/gi, 'buah')
    .replace(/\bbtl\b/gi, 'botol')
    .replace(/\bbks\b/gi, 'bungkus')
    .replace(/\brtg\b/gi, 'renceng')
    .replace(/\bref\.?(?=\s|$|[,.;:!?])/gi, 'referensi')
    .replace(/\bWA\b/gi, 'WhatsApp')
    .replace(/\bPO\b/gi, 'pesanan')
    .replace(/\bOK\b/g, 'oke')
    .replace(/\bpesanan\s+pesanan\b/gi, 'pesanan')
    .replace(
      /(?<=[\p{L}\p{N}])\s*\(\s*(?:mode\s+)?sandbox\s*\)/giu,
      ', mode simulasi',
    )
    .replace(/\(\s*(?:mode\s+)?sandbox\s*\)/gi, 'mode simulasi')
    .replace(/(?:\(\s*)?\b(?:mode\s+)?sandbox\b(?:\s*\))?/gi, 'mode simulasi');

  // 4. Angka bulat & desimal umum yang tersisa di kalimat -> terbilang Bahasa Indonesia
  //    (mis. "3 aksi berhasil disimpan..." -> "Tiga aksi berhasil disimpan...", "telat 2 hari" -> "telat dua hari").
  //    Abaikan nomor telepon / kode panjang (>=7 digit tanpa pemisah ribuan) & kode berawalan 0 (mis. "0812...").
  //    Lookbehind melindungi titik desimal/ribuan dengan (?<!\d)\. agar "1.5" / "1.000" tidak terpecah.
  text = text.replace(
    /(?<=^|[\s([{"',:;!?—–]|(?<!\d)\.)([+-]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2})|\.(\d{1,2}))?(?=$|[\s)\]}"';:!?—–]|[.,](?!\d))/g,
    (match, sign, intPart, commaDec, dotDec, offset, fullStr) => {
      const decPart = commaDec ?? dotDec ?? '';
      const hasThousandsDots = intPart.includes('.');
      const rawDigits = intPart.replace(/\./g, '');

      if (
        !hasThousandsDots &&
        (rawDigits.length > 6 || (rawDigits.length > 1 && rawDigits.startsWith('0')))
      ) {
        return match;
      }
      if (sign === '+' && rawDigits.startsWith('62') && rawDigits.length >= 4) {
        return match;
      }

      const numericInt = Number(rawDigits);
      if (!Number.isFinite(numericInt)) return match;

      let words = decPart
        ? decimalNumberToWords(intPart, decPart)
        : numberToIndonesianWords(numericInt);

      const isNonZero = numericInt > 0 || (decPart && !/^0+$/.test(decPart));
      if (sign === '-' && isNonZero) {
        words = `minus ${words}`;
      } else if (sign === '+' && isNonZero) {
        words = `plus ${words}`;
      }

      const beforeText = fullStr.slice(0, offset);
      const isSentenceStart =
        offset === 0 ||
        /^\s*$/.test(beforeText) ||
        /[.!?]\s*$/.test(beforeText);
      if (isSentenceStart) {
        words = capitalizeFirstLetter(words);
      }
      return words;
    },
  );

  // 5. Hilangkan simbol pemisah UI (·, •, |) dan kurung tersisa agar TTS tidak menjeda patah-patah.
  text = text
    .replace(/\(\s*\)/g, ' ')
    // Ubah pemisah middle-dot/bullet/pipe di tengah teks menjadi spasi halus (tanpa jeda kaku)
    .replace(/\s*[·•|]\s*/g, ' ')
    // Ubah kurung tersisa "kata (detail) lanjutan" -> "kata, detail, lanjutan" & "kata (detail)." -> "kata, detail."
    .replace(/(?<=[\p{L}\p{N}])\s*\(\s*([^()]+?)\s*\)(?=\s+[\p{L}\p{N}])/gu, ', $1,')
    .replace(/(?<=[\p{L}\p{N}])\s*\(\s*([^()]+?)\s*\)/gu, ', $1')
    .replace(/\(\s*([^()]+?)\s*\)/g, '$1')
    // Rapikan ellipsis / titik ganda agar tidak memicu jeda panjang tak wajar
    .replace(/\.{2,}/g, '.')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s+[—–-]\s+(?=[,.;:!?]|$)/g, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*([,.;:!?])/g, '$1')
    .replace(/^[\s,.;:·•—–-]+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}
