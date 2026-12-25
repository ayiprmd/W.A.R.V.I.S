/**
 * Detektor jeda hening adaptif (Voice Activity / Silence Detector) berbasis Web Audio API.
 * Digunakan saat mode Full Hands-Free agar MediaRecorder berhenti otomatis setelah
 * pengguna selesai berbicara tanpa perlu menekan tombol Stop.
 */

export function createSilenceDetector(
  mediaStream,
  {
    onSilence,
    onNoSpeech,
    onSpeechStart,
    onAudioLevel,
    enableAutoStop = true,
    calibrationMs = 300,
    baseThreshold = 0.018,
    noiseMultiplier = 2.2,
    maxThreshold = 0.085,
    minSpeechMs = 350,
    silenceDurationMs = 1800,
    noSpeechTimeoutMs = 6500,
    maxDurationMs = 25000,
    pollIntervalMs = 80,
  } = {},
) {
  const Ctor =
    typeof window !== 'undefined'
      ? window.AudioContext || window.webkitAudioContext
      : null;

  if (!Ctor || !mediaStream) {
    return { stop: () => {} };
  }

  let audioCtx = null;
  let source = null;
  let analyser = null;
  let intervalId = null;
  let stopped = false;
  let triggered = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
    try {
      source?.disconnect();
    } catch {
      // Ignore
    }
    try {
      analyser?.disconnect();
    } catch {
      // Ignore
    }
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
    source = null;
    analyser = null;
    audioCtx = null;
  };

  try {
    audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    source = audioCtx.createMediaStreamSource(mediaStream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.25;
    source.connect(analyser);
  } catch {
    stop();
    return { stop: () => {} };
  }

  const floatData =
    typeof Float32Array !== 'undefined' ? new Float32Array(analyser.fftSize) : null;
  const byteData = new Uint8Array(analyser.fftSize);

  const startedAt = Date.now();
  let ambientSum = 0;
  let ambientSamples = 0;
  let adaptiveThreshold = baseThreshold;
  let hasDetectedSpeech = false;
  let speechStartAt = 0;
  let silenceStartAt = 0;

  const measureRms = () => {
    if (!analyser) return 0;
    if (floatData && typeof analyser.getFloatTimeDomainData === 'function') {
      analyser.getFloatTimeDomainData(floatData);
      let sumSquares = 0;
      for (let i = 0; i < floatData.length; i += 1) {
        const sample = floatData[i];
        sumSquares += sample * sample;
      }
      return Math.sqrt(sumSquares / floatData.length);
    }

    analyser.getByteTimeDomainData(byteData);
    let sumSquares = 0;
    for (let i = 0; i < byteData.length; i += 1) {
      const normalized = (byteData[i] - 128) / 128;
      sumSquares += normalized * normalized;
    }
    return Math.sqrt(sumSquares / byteData.length);
  };

  const fireOnce = (callback) => {
    if (triggered || stopped) return;
    triggered = true;
    stop();
    if (typeof callback === 'function') {
      callback();
    }
  };

  let smoothedLevel = 0;

  intervalId = setInterval(() => {
    if (stopped || triggered) return;

    const now = Date.now();
    const elapsed = now - startedAt;

    if (enableAutoStop && elapsed >= maxDurationMs) {
      fireOnce(hasDetectedSpeech ? onSilence : onNoSpeech);
      return;
    }

    const rms = measureRms();

    // Kalibrasi tingkat kebisingan latar (ambient noise floor) di 300ms pertama
    if (elapsed <= calibrationMs) {
      ambientSum += rms;
      ambientSamples += 1;
      const ambientAvg = ambientSamples > 0 ? ambientSum / ambientSamples : 0;
      adaptiveThreshold = Math.min(
        maxThreshold,
        Math.max(baseThreshold, ambientAvg * noiseMultiplier),
      );
      if (typeof onAudioLevel === 'function') {
        onAudioLevel(0);
      }
      return;
    }

    const floor = adaptiveThreshold * 0.55;
    const rawLevel = Math.max(0, Math.min(1, (rms - floor) / 0.12));
    smoothedLevel = smoothedLevel * 0.45 + rawLevel * 0.55;
    if (typeof onAudioLevel === 'function') {
      onAudioLevel(smoothedLevel < 0.03 ? 0 : Number(smoothedLevel.toFixed(2)));
    }

    const isSpeakingNow = rms >= adaptiveThreshold;

    if (isSpeakingNow) {
      silenceStartAt = 0;
      if (!hasDetectedSpeech) {
        hasDetectedSpeech = true;
        speechStartAt = now;
        if (typeof onSpeechStart === 'function') {
          onSpeechStart();
        }
      }
      return;
    }

    if (!enableAutoStop) {
      return;
    }

    if (!hasDetectedSpeech) {
      if (elapsed >= noSpeechTimeoutMs) {
        fireOnce(onNoSpeech);
      }
      return;
    }

    // Pengguna sudah mulai berbicara; hitung durasi hening berkelanjutan
    const spokeForMs = now - speechStartAt;
    if (spokeForMs < minSpeechMs) {
      return;
    }

    if (silenceStartAt === 0) {
      silenceStartAt = now;
      return;
    }

    if (now - silenceStartAt >= silenceDurationMs) {
      fireOnce(onSilence);
    }
  }, pollIntervalMs);

  return { stop };
}
