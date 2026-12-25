/**
 * Feedback audio ringan via Web Audio API:
 * - Membuka kunci kebijakan autoplay browser saat interaksi pengguna pertama
 * - Memutar nada konfirmasi lembut (2-not) saat "Hi Notara" terdeteksi
 */

let sharedAudioCtx = null;

function getAudioContextCtor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function getOrCreateAudioContext() {
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    sharedAudioCtx = new Ctor();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Membuka kunci pemutaran Web Audio / autoplay pada interaksi klik pengguna.
 */
export function unlockAudioPlayback() {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Memutar chime 2-not lembut (~210ms) sebagai tanda Notara aktif mendengar sapaan.
 */
export function playWakeChime() {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 587.33, start: now, duration: 0.09, gain: 0.065 }, // D5
      { freq: 880.0, start: now + 0.075, duration: 0.14, gain: 0.075 }, // A5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, note.start);

      gainNode.gain.setValueAtTime(0.0001, note.start);
      gainNode.gain.linearRampToValueAtTime(note.gain, note.start + 0.012);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, note.start + note.duration);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(note.start);
      osc.stop(note.start + note.duration + 0.01);
    }
  } catch {
    // Abaikan jika browser membatasi Web Audio
  }
}
