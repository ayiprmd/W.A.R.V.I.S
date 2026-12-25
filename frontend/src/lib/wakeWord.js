/**
 * Utilitas murni pelacakan frasa pemicu ("Hi Notara") dan generator sapaan instan.
 * Bebas ketergantungan eksternal agar dapat diuji langsung di Node.js maupun browser.
 */

const GREETING_TOKENS = new Set([
  'hi',
  'hai',
  'hay',
  'hey',
  'hei',
  'halo',
  'hallo',
  'hello',
  'helo',
  'hii',
  'haii',
  'heyy',
  'heii',
  'high',
  'ai',
]);

const MERGED_WAKE_TOKENS = new Set([
  'hinotara',
  'hainotara',
  'haynotara',
  'heynotara',
  'heinotara',
  'halonotara',
  'hallonotara',
  'hellonotara',
  'helonotara',
]);

const EXACT_TARGET_TOKENS = new Set([
  'notara',
  'notarah',
  'notaro',
  'notari',
  'notora',
  'nutara',
  'natara',
  'nodara',
  'notaris',
  'utara',
  'tara',
  'nota',
]);

const HONORIFIC_PREFIXES = new Set([
  'pak',
  'bapak',
  'bu',
  'ibu',
  'mas',
  'mba',
  'mbak',
  'kak',
  'bang',
  'om',
  'tante',
  'kang',
  'teh',
]);

const GENERIC_OWNER_NAMES = new Set([
  'pemilik',
  'pemilik warung',
  'pemilik toko',
  'owner',
  'admin',
  'user',
  'pengguna',
  'warung',
]);

/**
 * Normalisasi transkrip ke huruf kecil, tanpa diakritik dan tanda baca.
 */
export function normalizeTranscript(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Hitung jarak edit Levenshtein antara dua string.
 */
export function levenshteinDistance(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  if (s1 === s2) return 0;
  if (s1.length === 0) return s2.length;
  if (s2.length === 0) return s1.length;

  const prev = new Array(s2.length + 1);
  const curr = new Array(s2.length + 1);

  for (let j = 0; j <= s2.length; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= s1.length; i += 1) {
    curr[0] = i;
    const c1 = s1.charCodeAt(i - 1);
    for (let j = 1; j <= s2.length; j += 1) {
      const cost = c1 === s2.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= s2.length; j += 1) {
      prev[j] = curr[j];
    }
  }

  return prev[s2.length];
}

function isNotaraTargetToken(token) {
  if (!token) return false;
  if (EXACT_TARGET_TOKENS.has(token)) return true;
  if (token.length >= 5 && token.length <= 8 && /^[nmut]/.test(token)) {
    return levenshteinDistance(token, 'notara') <= 2;
  }
  return false;
}

function isMergedNotaraPair(tok1, tok2) {
  if (!tok1 || !tok2) return false;
  if (!/^[nm]/.test(tok1)) return false;
  const combined = `${tok1}${tok2}`;
  if (combined === 'notara' || combined === 'nottara') return true;
  if (combined.length >= 5 && combined.length <= 8) {
    return levenshteinDistance(combined, 'notara') <= 1;
  }
  return false;
}

function tokenizeWithSpans(rawText) {
  const spans = [];
  const regex = /[a-zA-Z0-9\u00C0-\u024F]+/g;
  let match = regex.exec(rawText);
  while (match !== null) {
    const norm = match[0]
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
    if (norm) {
      spans.push({
        raw: match[0],
        norm,
        start: match.index,
        end: match.index + match[0].length,
      });
    }
    match = regex.exec(rawText);
  }
  return spans;
}

function extractTrailingCommand(rawText, matchEndOffset) {
  return String(rawText || '')
    .slice(matchEndOffset)
    .replace(/^[\s,.:;!?'"-]+/, '')
    .trim();
}

/**
 * Mendeteksi frasa pemicu "Hi Notara" (beserta variasi fonetik STT Indonesia)
 * dan mengekstrak sisa perintah di belakangnya bila user berbicara dalam satu kalimat.
 *
 * Perlindungan false-positive: kata "notara", "nota", atau "utara" tidak memicu
 * tanpa kata sapaan langsung di depannya.
 */
export function matchWakeWord(rawTranscript) {
  const raw = String(rawTranscript || '');
  const normalized = normalizeTranscript(raw);
  if (!normalized) {
    return {
      matched: false,
      wakePhrase: '',
      command: '',
      matchedIndex: -1,
      normalized: '',
    };
  }

  const spans = tokenizeWithSpans(raw);

  for (let i = 0; i < spans.length; i += 1) {
    const current = spans[i];

    // Kasus 1: STT menggabungkan sapaan & nama menjadi 1 token (mis. "hainotara")
    if (MERGED_WAKE_TOKENS.has(current.norm)) {
      return {
        matched: true,
        wakePhrase: 'Hi Notara',
        command: extractTrailingCommand(raw, current.end),
        matchedIndex: current.start,
        normalized,
      };
    }

    if (!GREETING_TOKENS.has(current.norm)) {
      continue;
    }

    const next1 = spans[i + 1];
    const next2 = spans[i + 2];

    // Kasus 2: Target terpecah 2 token (mis. "hi not tara", "hai no tara", "hai nota ra")
    if (next1 && next2 && isMergedNotaraPair(next1.norm, next2.norm)) {
      return {
        matched: true,
        wakePhrase: 'Hi Notara',
        command: extractTrailingCommand(raw, next2.end),
        matchedIndex: current.start,
        normalized,
      };
    }

    // Kasus 3: Sapaan + 1 token target (mis. "hi notara", "hai utara", "halo notaris")
    if (next1 && isNotaraTargetToken(next1.norm)) {
      return {
        matched: true,
        wakePhrase: 'Hi Notara',
        command: extractTrailingCommand(raw, next1.end),
        matchedIndex: current.start,
        normalized,
      };
    }
  }

  return {
    matched: false,
    wakePhrase: '',
    command: '',
    matchedIndex: -1,
    normalized,
  };
}

/**
 * Ambil sapaan waktu harian WIB (Asia/Jakarta).
 */
export function getWibTimeGreeting(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  let hour = 12;
  if (!Number.isNaN(d.getTime())) {
    try {
      const formatted = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        hour12: false,
      }).format(d);
      const parsed = Number(formatted);
      hour = parsed === 24 ? 0 : Number.isFinite(parsed) ? parsed : d.getHours();
    } catch {
      hour = d.getHours();
    }
  }
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

/**
 * Ekstrak nama panggilan sopan dari nama pemilik warung.
 * Contoh: "Pak Budi Santoso" -> "Pak Budi", "Siti Rahayu" -> "Siti".
 */
export function extractOwnerCallName(ownerName) {
  const cleaned = String(ownerName || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  const lower = cleaned.toLowerCase();
  if (GENERIC_OWNER_NAMES.has(lower)) return '';

  const words = cleaned.split(' ').filter(Boolean);
  if (words.length === 0) return '';

  const firstLower = words[0].toLowerCase().replace(/[^a-z]/g, '');
  if (HONORIFIC_PREFIXES.has(firstLower) && words.length >= 2) {
    const secondClean = words[1].replace(/[^a-zA-Z\u00C0-\u024F'-]/g, '');
    if (secondClean.length >= 2) {
      return `${words[0]} ${secondClean}`;
    }
  }

  const firstClean = words[0].replace(/[^a-zA-Z\u00C0-\u024F'-]/g, '');
  return firstClean.length >= 2 ? firstClean : '';
}

/**
 * Bangun balasan sapaan instan kontekstual (0 token AI, polos bebas Markdown/emoji untuk TTS).
 */
export function buildWakeGreeting({ ownerName = '', date = new Date(), variantIndex = 0 } = {}) {
  const callName = extractOwnerCallName(ownerName);
  const greeting = getWibTimeGreeting(date);
  const greetingLower = greeting.charAt(0).toLowerCase() + greeting.slice(1);
  const namePart = callName ? ` ${callName}` : '';

  const variants = [
    `Halo${namePart}! ${greeting}, ada yang mau dicatat untuk warung?`,
    `Siap${namePart}, ${greetingLower}! Notara sudah dengar, mau dibantu apa sekarang?`,
    `Halo${namePart}, Notara di sini. Ada penjualan, stok, atau kasbon yang mau dicek?`,
  ];

  const safeIndex = Math.abs(Number(variantIndex) || 0) % variants.length;
  const text = variants[safeIndex];
  return {
    text,
    spokenText: text,
  };
}

const CLOSING_CORE_TOKENS = new Set([
  'makasih',
  'makasi',
  'terimakasih',
  'trims',
  'thanks',
  'thank',
  'thankyou',
  'tq',
  'nuwun',
  'cukup',
  'selesai',
  'udahan',
  'berhenti',
  'stop',
  'dadah',
  'bye',
  'pamit',
]);

const CLOSING_FILLER_TOKENS = new Set([
  'terima',
  'kasih',
  'matur',
  'sudah',
  'udah',
  'dah',
  'dulu',
  'ya',
  'yaa',
  'iya',
  'deh',
  'dong',
  'aja',
  'saja',
  'banget',
  'banyak',
  'sekali',
  'sama',
  'notara',
  'tara',
  'jarvis',
  'kak',
  'mbak',
  'mas',
  'bro',
  'bos',
  'sampai',
  'jumpa',
  'lagi',
  'nanti',
  'oke',
  'ok',
  'sip',
  'baik',
  'you',
]);

const CLOSING_TRAILING_CUES = new Set([
  'makasih',
  'makasi',
  'terimakasih',
  'trims',
  'thanks',
  'nuwun',
  'cukup',
  'selesai',
  'udahan',
  'dadah',
  'bye',
]);

/**
 * Mendeteksi kalimat penutup murni tanpa perintah baru
 * (mis. "terima kasih", "makasih Notara", "sudah cukup dulu", "selesai", "stop").
 * Tidak akan cocok jika memuat angka atau kata perintah domain warung.
 */
export function isStandaloneGoodbyePhrase(rawText) {
  const norm = normalizeTranscript(rawText);
  if (!norm) return false;
  if (/\d/.test(norm)) return false;

  const tokens = norm.split(' ').filter(Boolean);
  if (tokens.length === 0 || tokens.length > 6) return false;

  // Gabungkan frasa dua kata umum ("terima kasih", "matur nuwun")
  const hasTerimaKasih = norm.includes('terima kasih') || norm.includes('matur nuwun');
  const hasCoreClosing =
    hasTerimaKasih || tokens.some((t) => CLOSING_CORE_TOKENS.has(t));

  if (!hasCoreClosing) return false;

  // Pastikan seluruh token hanya terdiri dari kata penutup atau filler sopan
  return tokens.every(
    (t) => CLOSING_CORE_TOKENS.has(t) || CLOSING_FILLER_TOKENS.has(t),
  );
}

/**
 * Mendeteksi apakah kalimat user memuat isyarat menutup sesi (mis. "oke makasih", "sip cukup")
 * setelah aksi/kartu selesai dan tidak ada antrean pending tersisa.
 */
export function hasClosingCue(rawText) {
  const norm = normalizeTranscript(rawText);
  if (!norm) return false;
  if (norm.includes('terima kasih') || norm.includes('matur nuwun')) return true;
  const tokens = norm.split(' ').filter(Boolean);
  return tokens.some((t) => CLOSING_TRAILING_CUES.has(t));
}

/**
 * Balasan penutup singkat tanpa token AI ketika user mengakhiri percakapan suara.
 */
export function buildWakeClosingReply({ ownerName = '', wakeWordEnabled = false } = {}) {
  const callName = extractOwnerCallName(ownerName);
  const namePart = callName ? ` ${callName}` : '';
  const text = wakeWordEnabled
    ? `Sama-sama${namePart}! Kalau butuh bantuan lagi, panggil saja Hi Notara.`
    : `Sama-sama${namePart}! Tekan tombol mikrofon kapan saja kalau butuh bantuan lagi.`;
  return {
    text,
    spokenText: text,
  };
}

/**
 * Menentukan secara deterministik apakah percakapan suara hands-free perlu otomatis
 * melanjutkan mendengarkan setelah Notara selesai berbicara.
 */
export function shouldContinueHandsFreeConversation({
  isHandsFreeSession = false,
  isDrawerOpen = false,
  isOnline = true,
  hasResponse = false,
  hasHighRiskPending = false,
  hasPendingAfterTurn = false,
  userText = '',
} = {}) {
  if (!isHandsFreeSession || !isDrawerOpen || !isOnline || !hasResponse) {
    return false;
  }
  // Kartu risiko tinggi butuh input PIN 6 digit di layar, jadi hentikan loop suara
  if (hasHighRiskPending) {
    return false;
  }
  // Jika sudah tidak ada kartu pending dan user memberi isyarat selesai/terima kasih, akhiri loop
  if (!hasPendingAfterTurn && (isStandaloneGoodbyePhrase(userText) || hasClosingCue(userText))) {
    return false;
  }
  return true;
}
