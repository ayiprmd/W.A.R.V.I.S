import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { runJarvisAgent } from '../ai/jarvis.agent.js';
import {
  executePendingAction,
  getPendingActionById,
  rejectPendingAction,
} from '../ai/tools/executor.js';
import {
  listPendingActionRows,
  listPendingActions,
  serializeHitlCard,
} from '../ai/tools/hitl-card.js';
import { createHttpError } from '../utils/serializers.js';

const STRONG_APPROVAL_WORDS = new Set([
  'ok',
  'oke',
  'okey',
  'okay',
  'sip',
  'siap',
  'lanjut',
  'lanjutkan',
  'setuju',
  'konfirmasi',
  'boleh',
  'gas',
  'acc',
  'yaudah',
  'beres',
  'mantap',
]);

// Kata kerja simpan/catat kasual: sah sebagai konfirmasi murni (termasuk pengulangan & kombinasi),
// tetapi jika berdiri sendiri di awal perintah panjang tanpa koma/konektor (mis. "catat penjualan aqua 2")
// tidak memicu approve_and_chain.
const SAVE_APPROVAL_WORDS = new Set([
  'simpan',
  'simpen',
  'catat',
  'catet',
]);

const SOFT_APPROVAL_WORDS = new Set(['ya', 'iya', 'yaa', 'iyaa', 'yes']);

const APPROVAL_FILLER_WORDS = new Set([
  'deh',
  'dong',
  'aja',
  'saja',
  'nih',
  'lah',
  'yah',
  'udah',
  'sudah',
  'yaudah',
]);

const REJECT_PHRASES = new Set([
  'batal',
  'batalkan',
  'jangan',
  'tidak',
  'enggak',
  'nggak',
  'gak',
  'ga',
  'tolak',
  'cancel',
  'stop',
  'gajadi',
  'jangan jadi',
  'tidak jadi',
  'ga jadi',
  'gak jadi',
  'nggak jadi',
  'enggak jadi',
  'jangan dulu',
  'tidak usah',
  'ga usah',
  'gak usah',
  'nggak usah',
  'enggak usah',
]);

const REJECT_SINGLE_TOKENS = new Set([
  'batal',
  'batalkan',
  'jangan',
  'tidak',
  'enggak',
  'nggak',
  'gak',
  'ga',
  'tolak',
  'cancel',
  'gajadi',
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

function normalizeConfirmationPhrase(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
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

/**
 * Deteksi deterministik intent konfirmasi lisan/cepat Bahasa Indonesia:
 * - { kind: 'reject' }
 * - { kind: 'approve' }
 * - { kind: 'approve_and_chain', followUpMessage }
 * - { kind: 'none' }
 */
export function parseConfirmationIntent(rawMessage) {
  const normalized = normalizeConfirmationPhrase(rawMessage);
  if (!normalized) return { kind: 'none' };

  if (REJECT_PHRASES.has(normalized)) {
    return { kind: 'reject' };
  }

  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length === 0) return { kind: 'none' };

  // Penolakan dengan pengulangan (mis. "batal batal", "jangan jangan", "nggak nggak")
  if (tokens.every((t) => REJECT_SINGLE_TOKENS.has(t) || APPROVAL_FILLER_WORDS.has(t)) && tokens.some((t) => REJECT_SINGLE_TOKENS.has(t))) {
    return { kind: 'reject' };
  }

  const isConfirmToken = (t) =>
    STRONG_APPROVAL_WORDS.has(t) ||
    SAVE_APPROVAL_WORDS.has(t) ||
    SOFT_APPROVAL_WORDS.has(t);
  const isApprovalOrFiller = (t) =>
    isConfirmToken(t) || APPROVAL_FILLER_WORDS.has(t);

  // Persetujuan murni: seluruh token (setelah buang tanda baca) hanyalah kombinasi/pengulangan
  // kata konfirmasi + partikel filler (mis. "Oke oke simpen simpen", "Iya oke, simpan simpan, oke oke.", "Ya udah oke catet deh").
  if (tokens.every(isApprovalOrFiller) && tokens.some(isConfirmToken)) {
    return { kind: 'approve' };
  }

  let consumed = 0;
  let strongCount = 0;
  let saveCount = 0;
  let softCount = 0;

  while (consumed < tokens.length) {
    const tok = tokens[consumed];
    if (STRONG_APPROVAL_WORDS.has(tok)) {
      strongCount += 1;
      consumed += 1;
      continue;
    }
    if (SAVE_APPROVAL_WORDS.has(tok)) {
      saveCount += 1;
      consumed += 1;
      continue;
    }
    if (SOFT_APPROVAL_WORDS.has(tok)) {
      softCount += 1;
      consumed += 1;
      continue;
    }
    if (consumed > 0 && APPROVAL_FILLER_WORDS.has(tok)) {
      consumed += 1;
      continue;
    }
    break;
  }

  if (strongCount === 0 && saveCount === 0 && softCount === 0) {
    return { kind: 'none' };
  }

  // Seluruh ucapan adalah kata/frasa persetujuan murni
  if (consumed >= tokens.length) {
    return { kind: 'approve' };
  }

  const remainderTokens = tokens.slice(consumed);
  const firstRem = remainderTokens[0] || '';
  const remNormalized = remainderTokens.join(' ');

  // Jika setelah kata "oke/ya" langsung diikuti penolakan (mis. "oke batal", "ya ga jadi") -> anggap batal
  if (REJECT_PHRASES.has(remNormalized) || REJECT_SINGLE_TOKENS.has(firstRem)) {
    return { kind: 'reject' };
  }

  // Jika berupa koreksi/penundaan (mis. "oke tapi ganti qty jadi 5", "ya tunggu dulu") -> teruskan ke LLM
  if (HESITATION_STARTERS.has(firstRem)) {
    return { kind: 'none' };
  }

  // Cek apakah sisa hanya filler / kata konfirmasi pendek (mis. "oke deh ya")
  if (remainderTokens.every(isApprovalOrFiller)) {
    return { kind: 'approve' };
  }

  const rawRemainder = sliceOriginalAfterTokens(rawMessage, consumed);
  const followUpMessage = stripLeadingConnectors(rawRemainder);
  if (!followUpMessage || followUpMessage.length < 2) {
    return { kind: 'approve' };
  }

  // Cegah false positive jika hanya 1 kata soft ("ya/iya/yaa/iyaa/yes") atau 1 kata kerja simpan/catat
  // di awal perintah baru tanpa tanda baca pemisah dan tanpa konektor lanjutan
  const hasPunctAfterStarter =
    /^\s*(?:yaa?|iyaa?|yes|simpan|simpen|catat|catet)\s*[,;:.!]/i.test(
      String(rawMessage || ''),
    );
  const startsWithConnector = CHAIN_CONNECTORS.has(firstRem);
  if (
    strongCount === 0 &&
    softCount + saveCount === 1 &&
    !hasPunctAfterStarter &&
    !startsWithConnector
  ) {
    return { kind: 'none' };
  }

  return {
    kind: 'approve_and_chain',
    followUpMessage,
  };
}

export async function postChat(req, res, next) {
  try {
    const parsed = chatBodySchema.parse(req.body || {});
    const inputSource =
      parsed.inputSource ||
      (parsed.triggerType === 'voice' ? 'voice' : 'text');

    const intent = parseConfirmationIntent(parsed.message);

    // Konfirmasi lisan/cepat deterministik untuk aksi HITL 'pending' terbaru
    if (intent.kind !== 'none') {
      const pendingRows = await listPendingActionRows(req.store.id);
      if (pendingRows.length > 0) {
        const latest = pendingRows[0];

        if (intent.kind === 'reject') {
          const rejected = await rejectPendingAction(req.store.id, latest);
          const remaining = await listPendingActions(req.store.id);
          return res.json({
            reply: rejected.reply,
            cancelledAction: rejected.card,
            pendingAction: remaining[0] || null,
            pendingApprovals: remaining,
            executedTools: ['rejectPendingAction'],
            shouldRefreshData: true,
            requiresPin: false,
            syncPending: true,
          });
        }

        if (latest.riskLevel === 'high') {
          const card = serializeHitlCard(latest);
          const remaining = pendingRows.map(serializeHitlCard);
          return res.json({
            reply: `Tindakan "${card.title}" berisiko tinggi sehingga tidak bisa dikonfirmasi lewat suara atau kata setuju. Silakan periksa kartu di layar dan masukkan PIN 6 digit Anda.`,
            pendingAction: card,
            pendingApprovals: remaining,
            executedTools: [],
            shouldRefreshData: false,
            requiresPin: true,
            syncPending: true,
          });
        }

        const approvalMethod =
          inputSource === 'voice' ? 'voice_ok' : 'direct_click';
        const executed = await executePendingAction(req.store.id, latest, {
          approvalMethod,
        });

        // Persetujuan murni
        if (intent.kind === 'approve') {
          const remaining = await listPendingActions(req.store.id);
          return res.json({
            reply: executed.executionResult,
            executedAction: executed,
            pendingAction: remaining[0] || null,
            pendingApprovals: remaining,
            executedTools: [latest.toolName || 'executePendingAction'],
            shouldRefreshData: true,
            requiresPin: remaining.some((c) => c.riskLevel === 'high'),
            syncPending: true,
          });
        }

        // Persetujuan + Perintah Lanjutan (Chained Intent)
        const executionNote = `Aksi sebelumnya SUDAH disimpan: ${executed.executionResult}${executed.referenceCode ? ` (Kode: ${executed.referenceCode})` : ''}. Belum ada kartu konfirmasi untuk perintah lanjutan ini — WAJIB panggil tool terkait jika user meminta aksi tulis/kirim WA.`;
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

          const remaining = await listPendingActions(req.store.id);
          const combinedReply = chainResult.reply
            ? `${executed.executionResult} ${chainResult.reply}`
            : executed.executionResult;

          return res.json({
            ...chainResult,
            reply: combinedReply,
            executedAction: executed,
            pendingAction: remaining[0] || chainResult.pendingAction || null,
            pendingApprovals: remaining,
            executedTools: [
              ...new Set([
                latest.toolName || 'executePendingAction',
                ...(chainResult.executedTools || []),
              ]),
            ],
            shouldRefreshData: true,
            requiresPin:
              Boolean(chainResult.requiresPin) ||
              remaining.some((c) => c.riskLevel === 'high'),
            syncPending: true,
          });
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

          return res.json({
            reply: `${executed.executionResult} ${fallbackNote}`,
            executedAction: executed,
            pendingAction: remaining[0] || null,
            pendingApprovals: remaining,
            executedTools: [latest.toolName || 'executePendingAction'],
            shouldRefreshData: true,
            requiresPin: remaining.some((c) => c.riskLevel === 'high'),
            syncPending: true,
          });
        }
      }
    }

    const result = await runJarvisAgent({
      store: req.store,
      message: parsed.message,
      inputSource,
      history: parsed.history || [],
    });

    return res.json(result);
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
    if (row.status !== 'pending') {
      throw createHttpError(
        409,
        'ACTION_ALREADY_PROCESSED',
        `Aksi ini sudah diproses sebelumnya (status: ${row.status}).`,
      );
    }
    if (row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now()) {
      await executePendingAction(req.store.id, row, { approvalMethod: 'none' });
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

    const result = await executePendingAction(req.store.id, row, {
      approvalMethod,
    });

    return res.json({
      ok: true,
      ...result,
      shouldRefreshData: true,
    });
  } catch (err) {
    next(err);
  }
}

export async function postRejectAction(req, res, next) {
  try {
    const row = await getPendingActionById(req.store.id, req.params.id);
    const result = await rejectPendingAction(req.store.id, row);
    return res.json({
      ok: true,
      ...result,
      shouldRefreshData: true,
    });
  } catch (err) {
    next(err);
  }
}
