/**
 * Utilitas murni untuk merangkai pratinjau transkrip suara secara real-time
 * dari Web Speech API (SpeechRecognitionResultList) agar aman terhadap
 * restart sesi, spasi ganda, dan duplikasi segmen di berbagai browser.
 */

function normalizeWhitespace(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Ekstrak segmen final dan interim dari SpeechRecognitionResultList.
 * Mendukung array biasa untuk kebutuhan unit test.
 */
export function extractRecognitionTranscript(results) {
  if (!results || typeof results.length !== 'number' || results.length === 0) {
    return {
      finalText: '',
      interimText: '',
      combinedText: '',
    };
  }

  const finalParts = [];
  const interimParts = [];

  for (let i = 0; i < results.length; i += 1) {
    const res = results[i];
    const raw = res?.[0]?.transcript ?? res?.transcript ?? '';
    const cleaned = normalizeWhitespace(raw);
    if (!cleaned) continue;

    if (res?.isFinal) {
      finalParts.push(cleaned);
    } else {
      interimParts.push(cleaned);
    }
  }

  const finalText = finalParts.join(' ');
  const interimText = interimParts.join(' ');
  const combinedText = [finalText, interimText].filter(Boolean).join(' ');

  return {
    finalText,
    interimText,
    combinedText,
  };
}

/**
 * Gabungkan teks final yang sudah dikomit dari segmen/restart sebelumnya
 * dengan hasil final dan interim dari instance SpeechRecognition saat ini.
 */
export function mergeCommittedTranscript(committedText, currentFinal = '', currentInterim = '') {
  const committed = normalizeWhitespace(committedText);
  const segFinal = normalizeWhitespace(currentFinal);
  const segInterim = normalizeWhitespace(currentInterim);

  let finalText = committed;
  if (segFinal) {
    if (!committed) {
      finalText = segFinal;
    } else if (segFinal.toLowerCase().startsWith(committed.toLowerCase())) {
      // Beberapa implementasi mobile Chrome mengulang prefix lama saat restart
      finalText = segFinal;
    } else {
      finalText = `${committed} ${segFinal}`;
    }
  }

  let interimText = segInterim;
  if (interimText && finalText) {
    const lowerFinal = finalText.toLowerCase();
    const lowerInterim = interimText.toLowerCase();
    if (lowerInterim === lowerFinal) {
      interimText = '';
    } else if (lowerInterim.startsWith(`${lowerFinal} `)) {
      interimText = normalizeWhitespace(interimText.slice(finalText.length));
    }
  }

  const combinedText = [finalText, interimText].filter(Boolean).join(' ');

  return {
    finalText,
    interimText,
    combinedText,
  };
}

/**
 * Hitung 4 tinggi batang indikator suara (dalam piksel, 5-16px) secara deterministik
 * dari level audio ternormalisasi (0..1) agar visual meter responsif dan tenang.
 */
export function computeVoiceMeterBars(audioLevel = 0, isSpeechActive = false) {
  const clamped = Math.max(0, Math.min(1, Number(audioLevel) || 0));
  const baseline = isSpeechActive ? 0.22 : 0.08;
  const effective = Math.max(clamped, baseline);
  const weights = [0.62, 1, 0.82, 0.54];
  return weights.map((w) => Math.round(5 + effective * w * 11));
}
