import * as React from 'react';
import { matchWakeWord, normalizeTranscript } from '@/lib/wakeWord';
import { unlockAudioPlayback } from '@/lib/audioFeedback';

const WAKE_COOLDOWN_MS = 2200;
const POST_VOICE_COOLDOWN_MS = 600;
const MIC_RELEASE_HANDOFF_MS = 150;
const BENIGN_RESTART_DELAY_MS = 350;
const PURE_GREETING_INTERIM_DEBOUNCE_MS = 650;
const PURE_GREETING_FINAL_DEBOUNCE_MS = 250;
const INLINE_COMMAND_INTERIM_DEBOUNCE_MS = 1050;
const MAX_TRANSIENT_RETRIES = 5;

const STANDALONE_GREETING_ENDINGS = new Set([
  'hi',
  'hai',
  'hay',
  'hey',
  'hei',
  'halo',
  'hallo',
  'hello',
  'helo',
  'high',
]);

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function endsWithStandaloneGreeting(text) {
  const norm = normalizeTranscript(text);
  if (!norm) return false;
  const parts = norm.split(' ');
  const last = parts[parts.length - 1];
  return STANDALONE_GREETING_ENDINGS.has(last);
}

/**
 * Hook pelacakan wake-word berkelanjutan ("Hi Notara") berbasis Web Speech API.
 * - Mengelola siklus hidup SpeechRecognition continuous=true, interimResults=true
 * - Otomatis jeda saat aplikasi berbicara/merekam, tab di latar belakang, atau offline
 * - Menangani debounce pintar untuk membedakan sapaan murni vs one-shot command
 * - Bebas bocor & aman untuk React StrictMode
 */
export function useWakeWord({
  enabled = false,
  canListen = false,
  onWakeWordDetected,
  onPermissionDenied,
}) {
  const isSupported = React.useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  const [isPageHidden, setIsPageHidden] = React.useState(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false,
  );
  const [engineState, setEngineState] = React.useState('idle');

  const recognitionRef = React.useRef(null);
  const sessionIdRef = React.useRef(0);
  const restartTimerRef = React.useRef(null);
  const debounceTimerRef = React.useRef(null);
  const handoffTimerRef = React.useRef(null);
  const pendingMatchRef = React.useRef(null);
  const consumedResultIndexRef = React.useRef(0);
  const lastTriggeredAtRef = React.useRef(0);
  const errorRetriesRef = React.useRef(0);
  const hasUserGestureRef = React.useRef(false);
  const suppressRestartRef = React.useRef(false);
  const prevCanListenRef = React.useRef(canListen);

  const enabledRef = React.useRef(enabled);
  const shouldListenRef = React.useRef(false);
  const onWakeWordDetectedRef = React.useRef(onWakeWordDetected);
  const onPermissionDeniedRef = React.useRef(onPermissionDenied);

  const shouldListen = isSupported && enabled && canListen && !isPageHidden;

  React.useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  React.useEffect(() => {
    shouldListenRef.current = shouldListen;
  }, [shouldListen]);

  React.useEffect(() => {
    onWakeWordDetectedRef.current = onWakeWordDetected;
  }, [onWakeWordDetected]);

  React.useEffect(() => {
    onPermissionDeniedRef.current = onPermissionDenied;
  }, [onPermissionDenied]);

  const clearPendingTimers = React.useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const stopRecognitionInstance = React.useCallback(
    ({ invalidateSession = true } = {}) => {
      if (invalidateSession) {
        sessionIdRef.current += 1;
      }
      clearPendingTimers();
      pendingMatchRef.current = null;
      consumedResultIndexRef.current = 0;

      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        rec.onstart = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.abort();
        } catch {
          try {
            rec.stop();
          } catch {
            // Ignore cleanup errors
          }
        }
      }
    },
    [clearPendingTimers],
  );

  const startRecognitionRef = React.useRef(null);

  const scheduleRestart = React.useCallback(
    (delayMs) => {
      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current);
      }
      restartTimerRef.current = setTimeout(() => {
        restartTimerRef.current = null;
        if (!shouldListenRef.current || suppressRestartRef.current) return;
        startRecognitionRef.current?.();
      }, delayMs);
    },
    [],
  );

  const commitWakeTrigger = React.useCallback(() => {
    const payload = pendingMatchRef.current;
    pendingMatchRef.current = null;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (!payload) return;

    const now = Date.now();
    if (now - lastTriggeredAtRef.current < WAKE_COOLDOWN_MS) {
      return;
    }

    lastTriggeredAtRef.current = now;
    suppressRestartRef.current = true;
    stopRecognitionInstance({ invalidateSession: true });
    setEngineState('idle');

    if (handoffTimerRef.current) {
      clearTimeout(handoffTimerRef.current);
    }
    handoffTimerRef.current = setTimeout(() => {
      handoffTimerRef.current = null;
      suppressRestartRef.current = false;
      onWakeWordDetectedRef.current?.(payload);
      // Pengaman jika handler mengembalikan cepat tanpa mengubah voiceState
      if (shouldListenRef.current && !recognitionRef.current) {
        scheduleRestart(POST_VOICE_COOLDOWN_MS);
      }
    }, MIC_RELEASE_HANDOFF_MS);
  }, [scheduleRestart, stopRecognitionInstance]);

  const handlePermissionError = React.useCallback(async () => {
    let micPermState = '';
    try {
      if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
        const status = await navigator.permissions.query({ name: 'microphone' });
        micPermState = status?.state || '';
      }
    } catch {
      // Safari/beberapa browser tidak mendukung permissions.query('microphone')
    }

    if (micPermState !== 'denied' && !hasUserGestureRef.current) {
      setEngineState('needs_gesture');
      return;
    }

    setEngineState('denied');
    onPermissionDeniedRef.current?.();
  }, []);

  const startRecognitionInstance = React.useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (recognitionRef.current) return;

    clearPendingTimers();
    suppressRestartRef.current = false;
    consumedResultIndexRef.current = 0;
    pendingMatchRef.current = null;

    const mySessionId = sessionIdRef.current + 1;
    sessionIdRef.current = mySessionId;

    let recognition;
    try {
      recognition = new Ctor();
    } catch {
      setEngineState('error');
      return;
    }

    recognition.lang = 'id-ID';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (sessionIdRef.current !== mySessionId) return;
      errorRetriesRef.current = 0;
      setEngineState('listening');
    };

    recognition.onresult = (event) => {
      if (sessionIdRef.current !== mySessionId) return;
      errorRetriesRef.current = 0;

      const results = event.results;
      if (!results || results.length === 0) return;

      const startIdx = Math.max(
        consumedResultIndexRef.current,
        Math.max(0, (event.resultIndex || 0) - 1),
      );

      let combined = '';
      let hasFinalAtTail = false;
      for (let i = startIdx; i < results.length; i += 1) {
        const res = results[i];
        const transcript = res?.[0]?.transcript;
        if (transcript) {
          combined = combined ? `${combined} ${transcript}` : transcript;
        }
        if (i === results.length - 1 && res?.isFinal) {
          hasFinalAtTail = true;
        }
      }

      const match = matchWakeWord(combined);
      if (match.matched) {
        pendingMatchRef.current = {
          rawTranscript: combined.trim(),
          wakePhrase: match.wakePhrase,
          command: match.command,
        };

        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }

        if (hasFinalAtTail && match.command) {
          commitWakeTrigger();
          return;
        }

        const waitMs = hasFinalAtTail
          ? PURE_GREETING_FINAL_DEBOUNCE_MS
          : match.command
            ? INLINE_COMMAND_INTERIM_DEBOUNCE_MS
            : PURE_GREETING_INTERIM_DEBOUNCE_MS;

        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          if (sessionIdRef.current !== mySessionId) return;
          commitWakeTrigger();
        }, waitMs);
        return;
      }

      // Majukan offset hasil final yang bukan sapaan agar obrolan lama tidak dipindai ulang
      let nextConsumed = consumedResultIndexRef.current;
      for (let i = startIdx; i < results.length; i += 1) {
        const res = results[i];
        if (!res?.isFinal) break;
        const t = res?.[0]?.transcript || '';
        if (i === results.length - 1 && endsWithStandaloneGreeting(t)) {
          break;
        }
        nextConsumed = i + 1;
      }
      consumedResultIndexRef.current = nextConsumed;
    };

    recognition.onerror = (event) => {
      if (sessionIdRef.current !== mySessionId) return;
      const errCode = event?.error || 'unknown';

      if (errCode === 'no-speech' || errCode === 'aborted') {
        return;
      }

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        stopRecognitionInstance({ invalidateSession: true });
        handlePermissionError();
        return;
      }

      errorRetriesRef.current += 1;
      if (errorRetriesRef.current > MAX_TRANSIENT_RETRIES) {
        stopRecognitionInstance({ invalidateSession: true });
        setEngineState('error');
      }
    };

    recognition.onend = () => {
      if (sessionIdRef.current !== mySessionId) return;
      recognitionRef.current = null;

      if (pendingMatchRef.current) {
        commitWakeTrigger();
        return;
      }

      if (!shouldListenRef.current || suppressRestartRef.current) {
        setEngineState((prev) => (prev === 'listening' || prev === 'arming' ? 'idle' : prev));
        return;
      }

      const retries = errorRetriesRef.current;
      if (retries > MAX_TRANSIENT_RETRIES) {
        setEngineState('error');
        return;
      }

      const delayMs =
        retries > 0
          ? Math.min(8000, 1000 * 2 ** (retries - 1))
          : BENIGN_RESTART_DELAY_MS;
      scheduleRestart(delayMs);
    };

    recognitionRef.current = recognition;
    setEngineState('arming');

    try {
      recognition.start();
    } catch (err) {
      recognitionRef.current = null;
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'SecurityError') {
        handlePermissionError();
      } else if (!hasUserGestureRef.current) {
        setEngineState('needs_gesture');
      } else {
        errorRetriesRef.current += 1;
        if (errorRetriesRef.current <= MAX_TRANSIENT_RETRIES) {
          scheduleRestart(1000);
        } else {
          setEngineState('error');
        }
      }
    }
  }, [
    clearPendingTimers,
    commitWakeTrigger,
    handlePermissionError,
    scheduleRestart,
    stopRecognitionInstance,
  ]);

  React.useEffect(() => {
    startRecognitionRef.current = startRecognitionInstance;
  }, [startRecognitionInstance]);

  // Pantau tab visibility agar mic berhenti saat tab tidak terlihat
  React.useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleVisibilityChange = () => {
      setIsPageHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Buka kunci Web Audio & auto-arm jika menunggu gestur pertama pasca reload
  React.useEffect(() => {
    if (!isSupported || !enabled || typeof window === 'undefined') return undefined;

    const handleFirstGesture = () => {
      hasUserGestureRef.current = true;
      unlockAudioPlayback();
      if (
        enabledRef.current &&
        shouldListenRef.current &&
        !recognitionRef.current &&
        !suppressRestartRef.current
      ) {
        errorRetriesRef.current = 0;
        startRecognitionRef.current?.();
      }
    };

    if (!hasUserGestureRef.current || engineState === 'needs_gesture') {
      window.addEventListener('pointerdown', handleFirstGesture, { capture: true, once: true });
      window.addEventListener('keydown', handleFirstGesture, { capture: true, once: true });
      return () => {
        window.removeEventListener('pointerdown', handleFirstGesture, { capture: true });
        window.removeEventListener('keydown', handleFirstGesture, { capture: true });
      };
    }

    return undefined;
  }, [enabled, engineState, isSupported]);

  // Sinkronisasi utama siklus hidup SpeechRecognition
  React.useEffect(() => {
    const prevCanListen = prevCanListenRef.current;
    prevCanListenRef.current = canListen;

    if (!enabled) {
      stopRecognitionInstance({ invalidateSession: true });
      if (handoffTimerRef.current) {
        clearTimeout(handoffTimerRef.current);
        handoffTimerRef.current = null;
      }
      suppressRestartRef.current = false;
      errorRetriesRef.current = 0;
      return undefined;
    }

    if (!shouldListen) {
      stopRecognitionInstance({ invalidateSession: true });
      return undefined;
    }

    if (engineState === 'denied' || engineState === 'needs_gesture' || engineState === 'error') {
      return undefined;
    }

    if (recognitionRef.current || suppressRestartRef.current) {
      return undefined;
    }

    // Jika baru saja kembali dari voiceState sibuk (speaking/listening/processing),
    // beri jeda cooldown agar sisa audio speaker tidak memicu ulang wake word.
    const delayMs = !prevCanListen && canListen ? POST_VOICE_COOLDOWN_MS : 120;
    scheduleRestart(delayMs);

    return undefined;
  }, [canListen, enabled, engineState, scheduleRestart, shouldListen, stopRecognitionInstance]);

  // Cleanup saat unmount (termasuk StrictMode double-invoke)
  React.useEffect(() => {
    return () => {
      stopRecognitionInstance({ invalidateSession: true });
      if (handoffTimerRef.current) {
        clearTimeout(handoffTimerRef.current);
        handoffTimerRef.current = null;
      }
    };
  }, [stopRecognitionInstance]);

  /**
   * Dipanggil langsung di dalam handler klik pengguna (toggle ON / retry / ketuk lanjutkan)
   * untuk membuka kunci AudioContext & memulai SpeechRecognition dalam trusted gesture.
   */
  const armNow = React.useCallback(() => {
    if (!isSupported) return;
    hasUserGestureRef.current = true;
    errorRetriesRef.current = 0;
    suppressRestartRef.current = false;
    enabledRef.current = true;
    shouldListenRef.current = Boolean(canListen && !isPageHidden);
    unlockAudioPlayback();
    setEngineState('arming');

    if (canListen && !isPageHidden && !recognitionRef.current) {
      startRecognitionInstance();
    }
  }, [canListen, isPageHidden, isSupported, startRecognitionInstance]);

  const disarmNow = React.useCallback(() => {
    stopRecognitionInstance({ invalidateSession: true });
    if (handoffTimerRef.current) {
      clearTimeout(handoffTimerRef.current);
      handoffTimerRef.current = null;
    }
    suppressRestartRef.current = false;
    errorRetriesRef.current = 0;
    enabledRef.current = false;
    shouldListenRef.current = false;
    setEngineState('idle');
  }, [stopRecognitionInstance]);

  const status = React.useMemo(() => {
    if (!isSupported) return 'unsupported';
    if (!enabled) return 'off';
    if (engineState === 'denied') return 'denied';
    if (engineState === 'needs_gesture') return 'needs_gesture';
    if (engineState === 'error') return 'error';
    if (!canListen || isPageHidden) return 'paused';
    if (engineState === 'listening') return 'listening';
    return 'arming';
  }, [canListen, enabled, engineState, isPageHidden, isSupported]);

  return {
    isSupported,
    status,
    armNow,
    disarmNow,
  };
}
