import * as React from 'react';
import { useLocation } from 'react-router-dom';
import { USE_MOCK, agentService, settingsService } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useWakeWord } from '@/hooks/useWakeWord';
import {
  buildWakeClosingReply,
  buildWakeGreeting,
  isStandaloneGoodbyePhrase,
  shouldContinueHandsFreeConversation,
} from '@/lib/wakeWord';
import { playWakeChime, unlockAudioPlayback } from '@/lib/audioFeedback';
import {
  extractRecognitionTranscript,
  mergeCommittedTranscript,
} from '@/lib/liveTranscript';
import { createSilenceDetector } from '@/lib/silenceDetector';

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

const VOICE_APPROVAL_WORDS = new Set([
  'ok',
  'oke',
  'okei',
  'okey',
  'okay',
  'okeh',
  'okie',
  'oki',
  'ya',
  'iya',
  'yoi',
  'sip',
  'siap',
  'gas',
  'simpan',
  'lanjut',
  'setuju',
  'acc',
]);
const TTS_PREF_KEY = 'warvis_tts_preferences';
const WAKE_WORD_PREF_KEY = 'warvis_wake_word_pref';
const PUBLIC_NON_APP_ROUTES = [
  '/landing',
  '/login',
  '/register',
  '/reset-password',
  '/lengkapi-toko',
];

const JarvisContext = React.createContext(null);

function isProtectedAppRoute(pathname = '/') {
  const path = String(pathname || '/');
  return !PUBLIC_NON_APP_ROUTES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

function loadLocalWakeWordPref() {
  try {
    const raw = localStorage.getItem(WAKE_WORD_PREF_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(parsed?.enabled);
  } catch {
    return false;
  }
}

function saveLocalWakeWordPref(enabled) {
  try {
    localStorage.setItem(WAKE_WORD_PREF_KEY, JSON.stringify({ enabled: Boolean(enabled) }));
  } catch {
    // Ignore storage errors
  }
}

function loadLocalTtsPref() {
  try {
    const raw = localStorage.getItem(TTS_PREF_KEY);
    return raw ? JSON.parse(raw) : { ttsProvider: 'elevenlabs', isMuted: false };
  } catch {
    return { ttsProvider: 'elevenlabs', isMuted: false };
  }
}

function saveLocalTtsPref(pref) {
  try {
    localStorage.setItem(TTS_PREF_KEY, JSON.stringify(pref));
  } catch {
    // Ignore storage errors
  }
}

function createMsgId() {
  return `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function JarvisProvider({ children }) {
  const { isAuthenticated, user, store, updateStoreState } = useAuth();
  const location = useLocation();
  const isAppRoute = isProtectedAppRoute(location.pathname);

  // Drawer & voice state: 'idle' | 'listening' | 'processing' | 'speaking'
  const [isOpen, setIsOpen] = React.useState(false);
  const [voiceState, setVoiceState] = React.useState('idle');
  const [listeningHint, setListeningHint] = React.useState('');
  const [listeningSeconds, setListeningSeconds] = React.useState(0);
  const [interimTranscript, setInterimTranscript] = React.useState('');
  const [liveTranscriptFinal, setLiveTranscriptFinal] = React.useState('');
  const [liveTranscriptInterim, setLiveTranscriptInterim] = React.useState('');
  const [processingPreviewTranscript, setProcessingPreviewTranscript] = React.useState('');
  const [hasDetectedSpeech, setHasDetectedSpeech] = React.useState(false);
  const [audioLevel, setAudioLevel] = React.useState(0);
  const [isAutoStopListening, setIsAutoStopListening] = React.useState(false);
  const [isHandsFreeActive, setIsHandsFreeActive] = React.useState(false);
  const isLivePreviewSupported = React.useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const [wakeWordEnabled, setWakeWordEnabledState] = React.useState(() =>
    loadLocalWakeWordPref(),
  );
  const [sttFailureCount, setSttFailureCount] = React.useState(0);
  const [messages, setMessages] = React.useState([]);
  const [pendingApprovals, setPendingApprovals] = React.useState([]);
  const [activeApprovalIndex, setActiveApprovalIndex] = React.useState(0);

  // Audio / TTS preferences (sumber kebenaran: store jika ada, fallback localStorage)
  const [localTtsPref, setLocalTtsPref] = React.useState(() => loadLocalTtsPref());
  const ttsProvider = store?.ttsProvider || localTtsPref.ttsProvider;
  const isMuted = typeof store?.isMuted === 'boolean' ? store.isMuted : localTtsPref.isMuted;

  // Offline status & global toast feedback
  const [isOnline, setIsOnline] = React.useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [toast, setToast] = React.useState(null);

  // Counter untuk memberitahu halaman di belakang drawer agar auto-refresh
  const [dataVersion, setDataVersion] = React.useState(0);

  // Refs untuk media recorder, speech recognition, audio playback, timer
  const mediaRecorderRef = React.useRef(null);
  const mediaStreamRef = React.useRef(null);
  const audioChunksRef = React.useRef([]);
  const cancelRecordingRef = React.useRef(false);
  const recognitionRef = React.useRef(null);
  const previewRecognitionRef = React.useRef(null);
  const previewRestartTimerRef = React.useRef(null);
  const fallbackSilenceTimerRef = React.useRef(null);
  const fallbackNoSpeechTimerRef = React.useRef(null);
  const listeningSessionIdRef = React.useRef(0);
  const listeningFinalizedRef = React.useRef(false);
  const committedTranscriptRef = React.useRef('');
  const lastPreviewFinalRef = React.useRef('');
  const previewRestartCountRef = React.useRef(0);
  const lastAudioLevelRef = React.useRef(0);
  const silenceDetectorRef = React.useRef(null);
  const audioRef = React.useRef(null);
  const toastTimerRef = React.useRef(null);
  const listeningTimerRef = React.useRef(null);
  const simulationTimerRef = React.useRef(null);
  const speakFallbackTimerRef = React.useRef(null);
  const speakWaitResolveRef = React.useRef(null);
  const speakAttemptIdRef = React.useRef(0);
  const wakeFlowSeqRef = React.useRef(0);
  const wakeFollowUpTimerRef = React.useRef(null);
  const wakeGreetingVariantRef = React.useRef(0);
  const isOpenRef = React.useRef(false);
  const isAutoStopRef = React.useRef(false);
  const handsFreeActiveRef = React.useRef(false);
  const wakeWordEnabledRef = React.useRef(wakeWordEnabled);
  const startListeningRef = React.useRef(null);
  const stopListeningRef = React.useRef(null);
  const transcriptBufferRef = React.useRef('');
  const pendingApprovalsRef = React.useRef([]);
  const messagesRef = React.useRef([]);
  const inFlightActionIdsRef = React.useRef(new Set());

  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  React.useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  React.useEffect(() => {
    wakeWordEnabledRef.current = wakeWordEnabled;
  }, [wakeWordEnabled]);

  const setHandsFreeSession = React.useCallback((active) => {
    const next = Boolean(active);
    handsFreeActiveRef.current = next;
    setIsHandsFreeActive(next);
  }, []);

  const stopSilenceDetector = React.useCallback(() => {
    if (silenceDetectorRef.current) {
      try {
        silenceDetectorRef.current.stop();
      } catch {
        // Ignore
      }
      silenceDetectorRef.current = null;
    }
    lastAudioLevelRef.current = 0;
    setAudioLevel(0);
  }, []);

  const clearFallbackSpeechTimers = React.useCallback(() => {
    if (fallbackSilenceTimerRef.current) {
      clearTimeout(fallbackSilenceTimerRef.current);
      fallbackSilenceTimerRef.current = null;
    }
    if (fallbackNoSpeechTimerRef.current) {
      clearTimeout(fallbackNoSpeechTimerRef.current);
      fallbackNoSpeechTimerRef.current = null;
    }
  }, []);

  const stopPreviewRecognition = React.useCallback(() => {
    if (previewRestartTimerRef.current) {
      clearTimeout(previewRestartTimerRef.current);
      previewRestartTimerRef.current = null;
    }
    const rec = previewRecognitionRef.current;
    previewRecognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        try {
          rec.stop();
        } catch {
          // Ignore
        }
      }
    }
  }, []);

  const stopPrimaryRecognition = React.useCallback(
    ({ abort = true } = {}) => {
      clearFallbackSpeechTimers();
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        if (abort) {
          rec.onresult = null;
          rec.onerror = null;
          rec.onend = null;
        }
        try {
          if (abort) rec.abort();
          else rec.stop();
        } catch {
          // Ignore
        }
      }
    },
    [clearFallbackSpeechTimers],
  );

  const resetLivePreviewState = React.useCallback(() => {
    committedTranscriptRef.current = '';
    lastPreviewFinalRef.current = '';
    transcriptBufferRef.current = '';
    lastAudioLevelRef.current = 0;
    setInterimTranscript('');
    setLiveTranscriptFinal('');
    setLiveTranscriptInterim('');
    setHasDetectedSpeech(false);
    setAudioLevel(0);
  }, []);

  const cancelPendingWakeFollowUp = React.useCallback(() => {
    wakeFlowSeqRef.current += 1;
    if (wakeFollowUpTimerRef.current) {
      clearTimeout(wakeFollowUpTimerRef.current);
      wakeFollowUpTimerRef.current = null;
    }
  }, []);

  const endHandsFreeSession = React.useCallback(() => {
    cancelPendingWakeFollowUp();
    setHandsFreeSession(false);
  }, [cancelPendingWakeFollowUp, setHandsFreeSession]);

  const resolvePendingSpeak = React.useCallback((completed) => {
    if (speakWaitResolveRef.current) {
      const resolver = speakWaitResolveRef.current;
      speakWaitResolveRef.current = null;
      resolver({ completed: Boolean(completed) });
    }
  }, []);

  const releaseMediaStream = React.useCallback(() => {
    stopSilenceDetector();
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      mediaStreamRef.current = null;
    }
  }, [stopSilenceDetector]);

  React.useEffect(() => {
    return () => {
      listeningSessionIdRef.current += 1;
      cancelPendingWakeFollowUp();
      resolvePendingSpeak(false);
      cancelRecordingRef.current = true;
      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current);
        simulationTimerRef.current = null;
      }
      stopPreviewRecognition();
      stopPrimaryRecognition({ abort: true });
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      releaseMediaStream();
    };
  }, [
    cancelPendingWakeFollowUp,
    releaseMediaStream,
    resolvePendingSpeak,
    stopPreviewRecognition,
    stopPrimaryRecognition,
  ]);

  const effectivePendingApprovals = React.useMemo(
    () => (isAuthenticated ? pendingApprovals : []),
    [isAuthenticated, pendingApprovals],
  );

  React.useEffect(() => {
    pendingApprovalsRef.current = effectivePendingApprovals;
  }, [effectivePendingApprovals]);

  const dismissToast = React.useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = React.useCallback((message, tone = 'success', durationMs = 4000) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({
      id: Date.now(),
      message,
      tone,
    });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  const bumpDataVersion = React.useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  // Pantau status koneksi internet (Online / Offline Guard, DESIGN.md §5.8)
  React.useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      showToast('Tersambung lagi', 'success');
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [showToast]);

  // Pulihkan persetujuan HITL tertunda (GET /api/agent/pending) saat terautentikasi
  const refreshPendingApprovals = React.useCallback(async () => {
    if (!isAuthenticated) {
      setPendingApprovals([]);
      setActiveApprovalIndex(0);
      return [];
    }
    try {
      const pending = await agentService.getPending();
      const list = Array.isArray(pending) ? pending : [];
      setPendingApprovals(list);
      setActiveApprovalIndex((idx) => (idx >= list.length ? Math.max(0, list.length - 1) : idx));
      return list;
    } catch {
      return [];
    }
  }, [isAuthenticated]);

  React.useEffect(() => {
    if (!isAuthenticated) return undefined;
    let active = true;
    agentService
      .getPending()
      .then((pending) => {
        if (!active) return;
        const list = Array.isArray(pending) ? pending : [];
        setPendingApprovals(list);
        setActiveApprovalIndex((idx) => (idx >= list.length ? Math.max(0, list.length - 1) : idx));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  // Bersihkan timer listening
  const clearListeningTimer = React.useCallback(() => {
    if (listeningTimerRef.current) {
      clearInterval(listeningTimerRef.current);
      listeningTimerRef.current = null;
    }
  }, []);

  const stopActiveSpeechPlayback = React.useCallback(() => {
    speakAttemptIdRef.current += 1;
    if (speakFallbackTimerRef.current) {
      clearTimeout(speakFallbackTimerRef.current);
      speakFallbackTimerRef.current = null;
    }
    resolvePendingSpeak(false);
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
  }, [resolvePendingSpeak]);

  const stopSpeaking = React.useCallback(() => {
    endHandsFreeSession();
    stopActiveSpeechPlayback();
  }, [endHandsFreeSession, stopActiveSpeechPlayback]);

  const speak = React.useCallback(
    async (
      text,
      { spokenText = '', forceVisualSpeaking = false, waitUntilEnded = false } = {},
    ) => {
      if (!text) return { completed: true };

      stopActiveSpeechPlayback();
      const attemptId = speakAttemptIdRef.current;

      const endPromise = waitUntilEnded
        ? new Promise((resolve) => {
            speakWaitResolveRef.current = resolve;
          })
        : Promise.resolve({ completed: true });

      const finishPlayback = (completed = true) => {
        if (speakAttemptIdRef.current !== attemptId) return;
        if (speakFallbackTimerRef.current) {
          clearTimeout(speakFallbackTimerRef.current);
          speakFallbackTimerRef.current = null;
        }
        setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
        resolvePendingSpeak(completed);
      };

      if (isMuted) {
        if (forceVisualSpeaking) {
          setVoiceState('speaking');
          speakFallbackTimerRef.current = setTimeout(() => {
            finishPlayback(true);
          }, 900);
        } else {
          resolvePendingSpeak(true);
        }
        return endPromise;
      }

      setVoiceState('speaking');
      const preNormalized = String(spokenText || '').trim();

      const speakWithBrowser = (overrideText = '') => {
        if (speakAttemptIdRef.current !== attemptId) return;
        const finalSpeechText = String(overrideText || preNormalized || text).trim();
        if (!finalSpeechText) {
          finishPlayback(true);
          return;
        }
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          if (forceVisualSpeaking) {
            speakFallbackTimerRef.current = setTimeout(() => {
              finishPlayback(true);
            }, 900);
          } else {
            finishPlayback(true);
          }
          return;
        }
        try {
          const utterance = new SpeechSynthesisUtterance(finalSpeechText);
          utterance.lang = 'id-ID';
          utterance.rate = 1.02;
          utterance.onend = () => finishPlayback(true);
          utterance.onerror = () => finishPlayback(true);
          window.speechSynthesis.speak(utterance);
          // Fallback aman jika browser tidak memicu onend (mis. headless / tab muted)
          speakFallbackTimerRef.current = setTimeout(() => {
            finishPlayback(true);
          }, Math.min(8500, Math.max(2200, finalSpeechText.length * 75)));
        } catch {
          finishPlayback(true);
        }
      };

      if (ttsProvider === 'elevenlabs') {
        try {
          const ttsRes = await agentService.synthesizeSpeech(text);
          if (speakAttemptIdRef.current !== attemptId) {
            return endPromise;
          }
          if (ttsRes?.audioBlob) {
            const url = URL.createObjectURL(ttsRes.audioBlob);
            const audio = new Audio(url);
            audioRef.current = audio;
            audio.onended = () => {
              URL.revokeObjectURL(url);
              if (audioRef.current === audio) audioRef.current = null;
              finishPlayback(true);
            };
            audio.onerror = () => {
              URL.revokeObjectURL(url);
              if (audioRef.current === audio) audioRef.current = null;
              speakWithBrowser(ttsRes.fallbackText || preNormalized || text);
            };
            await audio.play();
            return endPromise;
          }
          speakWithBrowser(ttsRes?.fallbackText || preNormalized || text);
          return endPromise;
        } catch {
          // Auto-fallback mulus ke Web Speech API dengan teks ternormalisasi
          speakWithBrowser(preNormalized || text);
          return endPromise;
        }
      }

      // Mode browser / Web Speech: gunakan spokenText dari backend jika ada,
      // atau minta normalisasi ringan dari backend tanpa memanggil ElevenLabs.
      if (preNormalized) {
        speakWithBrowser(preNormalized);
        return endPromise;
      }

      try {
        const normRes = await agentService.synthesizeSpeech(text, {
          normalizeOnly: true,
        });
        if (speakAttemptIdRef.current !== attemptId) {
          return endPromise;
        }
        speakWithBrowser(normRes?.fallbackText || text);
      } catch {
        speakWithBrowser(text);
      }

      return endPromise;
    },
    [isMuted, resolvePendingSpeak, stopActiveSpeechPlayback, ttsProvider],
  );

  const openDrawer = React.useCallback(
    (options = {}) => {
      if (options.hint !== undefined) setListeningHint(options.hint);
      setIsOpen(true);
      isOpenRef.current = true;
      refreshPendingApprovals();
    },
    [refreshPendingApprovals],
  );

  const cancelListening = React.useCallback(() => {
    listeningSessionIdRef.current += 1;
    listeningFinalizedRef.current = true;
    endHandsFreeSession();
    if (simulationTimerRef.current) {
      clearTimeout(simulationTimerRef.current);
      simulationTimerRef.current = null;
    }
    stopPreviewRecognition();
    stopPrimaryRecognition({ abort: true });
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = true;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
      mediaRecorderRef.current = null;
    }
    releaseMediaStream();
    clearListeningTimer();
    setListeningSeconds(0);
    resetLivePreviewState();
    setProcessingPreviewTranscript('');
    setIsAutoStopListening(false);
    isAutoStopRef.current = false;
    setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
  }, [
    clearListeningTimer,
    endHandsFreeSession,
    releaseMediaStream,
    resetLivePreviewState,
    stopPreviewRecognition,
    stopPrimaryRecognition,
  ]);

  const closeDrawer = React.useCallback(() => {
    // Menutup drawer TIDAK membatalkan kartu HITL tertunda (DESIGN.md §5.4)
    cancelListening();
    setIsOpen(false);
    isOpenRef.current = false;
  }, [cancelListening]);

  const stopHandsFreeConversation = React.useCallback(() => {
    stopActiveSpeechPlayback();
    cancelListening();
    setVoiceState((prev) => (prev === 'listening' || prev === 'speaking' ? 'idle' : prev));
  }, [cancelListening, stopActiveSpeechPlayback]);

  const toggleDrawer = React.useCallback(() => {
    if (isOpen) closeDrawer();
    else openDrawer();
  }, [isOpen, closeDrawer, openDrawer]);

  const approveCard = React.useCallback(
    async (toolCallId, { approvalMethod = 'screen', pin = '', editedArgs = null } = {}) => {
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return null;
      }
      if (!toolCallId || inFlightActionIdsRef.current.has(toolCallId)) {
        return null;
      }

      if (approvalMethod !== 'voice_ok') {
        endHandsFreeSession();
      }

      inFlightActionIdsRef.current.add(toolCallId);
      try {
        const result = await agentService.approve({
          toolCallId,
          decision: 'approve',
          approvalMethod,
          pin,
          editedArgs,
        });

        const resolvedWaUrl = result.waUrl || result.card?.waUrl || null;

        setPendingApprovals((prev) =>
          prev.map((card) =>
            card.toolCallId === toolCallId
              ? {
                  ...card,
                  status: 'approved',
                  executedAt: new Date().toISOString(),
                  executionResult: result.executionResult,
                  waUrl: resolvedWaUrl,
                }
              : card,
          ),
        );

        // Sinkronkan kartu pending lain yang tersisa (mis. draftPurchaseOrder setelah nomor WA supplier diubah)
        // tanpa menghapus kartu yang baru saja disetujui (beserta tombol Buka WhatsApp jika ada).
        if (result?.card?.toolName === 'manageSupplier') {
          agentService
            .getPending()
            .then((freshPending) => {
              if (!Array.isArray(freshPending)) return;
              const freshMap = new Map(
                freshPending.map((c) => [c.toolCallId, c]),
              );
              setPendingApprovals((prev) =>
                prev.map((card) =>
                  card.status === 'pending' && freshMap.has(card.toolCallId)
                    ? freshMap.get(card.toolCallId)
                    : card,
                ),
              );
            })
            .catch(() => {});
        }

        if (result.executionResult) {
          showToast(result.executionResult, 'success');
          setMessages((prev) => [
            ...prev,
            {
              id: createMsgId(),
              role: 'assistant',
              text: result.executionResult,
              waUrl: resolvedWaUrl,
              createdAt: new Date().toISOString(),
            },
          ]);
          speak(result.executionResult, { spokenText: result?.spokenText });
        }

        bumpDataVersion();
        return result;
      } finally {
        inFlightActionIdsRef.current.delete(toolCallId);
      }
    },
    [bumpDataVersion, endHandsFreeSession, isOnline, showToast, speak],
  );

  const rejectCard = React.useCallback(
    async (toolCallId) => {
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return null;
      }
      if (!toolCallId || inFlightActionIdsRef.current.has(toolCallId)) {
        return null;
      }

      endHandsFreeSession();
      inFlightActionIdsRef.current.add(toolCallId);
      try {
        const result = await agentService.reject(toolCallId);

        setPendingApprovals((prev) =>
          prev.map((card) =>
            card.toolCallId === toolCallId ? { ...card, status: 'rejected' } : card,
          ),
        );

        const replyText = result?.reply || 'Oke, dibatalkan. Mau diubah dulu?';
        setMessages((prev) => [
          ...prev,
          {
            id: createMsgId(),
            role: 'assistant',
            text: replyText,
            createdAt: new Date().toISOString(),
          },
        ]);
        speak(replyText, { spokenText: result?.spokenText });
        bumpDataVersion();
        return result;
      } finally {
        inFlightActionIdsRef.current.delete(toolCallId);
      }
    },
    [bumpDataVersion, endHandsFreeSession, isOnline, showToast, speak],
  );

  const approveAllPending = React.useCallback(
    async (pin) => {
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return [];
      }
      const waiting = pendingApprovalsRef.current.filter((c) => c.status === 'pending');
      const results = [];
      for (const card of waiting) {
        const res = await approveCard(card.toolCallId, {
          approvalMethod: card.riskLevel === 'high' ? 'pin' : 'screen',
          pin,
        });
        results.push(res);
      }
      return results;
    },
    [approveCard, isOnline, showToast],
  );

  const sendTextCommand = React.useCallback(
    async (rawText, triggerType = 'text', options = {}) => {
      const text = String(rawText || '').trim();
      if (!text) return null;
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return null;
      }

      const { fromRealVoice = false, continueHandsFree = false } = options || {};

      if (fromRealVoice) {
        cancelPendingWakeFollowUp();
        if (continueHandsFree) {
          setHandsFreeSession(true);
        }
      } else {
        endHandsFreeSession();
      }
      setIsAutoStopListening(false);
      isAutoStopRef.current = false;

      const activeWaitingBefore = pendingApprovalsRef.current.filter(
        (c) => c.status === 'pending',
      );

      // Penutupan cepat tanpa memanggil LLM jika user mengakhiri percakapan suara & tidak ada kartu pending
      if (
        fromRealVoice &&
        activeWaitingBefore.length === 0 &&
        isStandaloneGoodbyePhrase(text)
      ) {
        endHandsFreeSession();
        const closing = buildWakeClosingReply({
          ownerName: store?.ownerName || user?.name || '',
          wakeWordEnabled: wakeWordEnabledRef.current,
        });
        setIsOpen(true);
        isOpenRef.current = true;
        setListeningHint('');
        setSttFailureCount(0);
        setMessages((prev) => [
          ...prev,
          {
            id: createMsgId(),
            role: 'user',
            text,
            triggerType: 'voice',
            createdAt: new Date().toISOString(),
          },
          {
            id: createMsgId(),
            role: 'assistant',
            text: closing.text,
            createdAt: new Date().toISOString(),
          },
        ]);
        setVoiceState('idle');
        speak(closing.text, {
          spokenText: closing.spokenText,
          forceVisualSpeaking: true,
        });
        return { reply: closing.text, isClosingReply: true };
      }

      // Persetujuan lisan "OK" client-side hanya untuk mode mock.
      // Pada mode real backend, konfirmasi lisan ditangani deterministik oleh POST /api/agent/chat
      // (mendukung low & medium risk, serta menolak verbal approval untuk high risk).
      if (USE_MOCK && triggerType === 'voice') {
        const normalizedWord = text.toLowerCase().replace(/[^a-z]/g, '');
        if (
          activeWaitingBefore.length === 1 &&
          activeWaitingBefore[0].riskLevel === 'low' &&
          VOICE_APPROVAL_WORDS.has(normalizedWord)
        ) {
          setMessages((prev) => [
            ...prev,
            {
              id: createMsgId(),
              role: 'user',
              text,
              triggerType: 'voice',
              createdAt: new Date().toISOString(),
            },
          ]);
          return approveCard(activeWaitingBefore[0].toolCallId, {
            approvalMethod: 'voice_ok',
          });
        }
      }

      const historyPayload = messagesRef.current
        .slice(-12)
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text && !m.isError)
        .map((m) => ({ role: m.role, content: m.text }));

      setIsOpen(true);
      isOpenRef.current = true;
      setListeningHint('');
      setVoiceState('processing');
      setSttFailureCount(0);

      setMessages((prev) => [
        ...prev,
        {
          id: createMsgId(),
          role: 'user',
          text,
          triggerType,
          createdAt: new Date().toISOString(),
        },
      ]);

      try {
        const response = await agentService.chat({
          message: text,
          triggerType,
          inputSource: triggerType === 'voice' ? 'voice' : 'text',
          history: historyPayload,
        });
        const replyText = response?.reply || 'Baik, sudah diproses.';

        setMessages((prev) => [
          ...prev,
          {
            id: createMsgId(),
            role: 'assistant',
            text: replyText,
            readOnlyData: response?.readOnlyData || null,
            createdAt: new Date().toISOString(),
          },
        ]);

        const incomingAction = response?.pendingAction?.toolCallId
          ? response.pendingAction
          : null;
        const validIncomingAction =
          incomingAction && (!incomingAction.status || incomingAction.status === 'pending')
            ? incomingAction
            : null;

        const resolvedActionIds = new Set();
        if (response?.executedAction?.card?.toolCallId) {
          resolvedActionIds.add(response.executedAction.card.toolCallId);
        }
        if (Array.isArray(response?.executedActions)) {
          for (const item of response.executedActions) {
            if (item?.card?.toolCallId) resolvedActionIds.add(item.card.toolCallId);
          }
        }
        if (response?.cancelledAction?.toolCallId) {
          resolvedActionIds.add(response.cancelledAction.toolCallId);
        }
        if (Array.isArray(response?.cancelledActions)) {
          for (const card of response.cancelledActions) {
            if (card?.toolCallId) resolvedActionIds.add(card.toolCallId);
          }
        }

        if (response?.syncPending) {
          const seenIds = new Set();
          const rawList = (
            Array.isArray(response?.pendingApprovals) ? response.pendingApprovals : []
          ).filter((c) => {
            if (!c?.toolCallId) return false;
            if (resolvedActionIds.has(c.toolCallId)) return false;
            if (c.status && c.status !== 'pending') return false;
            if (seenIds.has(c.toolCallId)) return false;
            seenIds.add(c.toolCallId);
            return true;
          });

          let nextPending = rawList;
          if (validIncomingAction && !resolvedActionIds.has(validIncomingAction.toolCallId)) {
            const existsInList = rawList.some(
              (c) => c.toolCallId === validIncomingAction.toolCallId,
            );
            nextPending = existsInList
              ? rawList.map((c) =>
                  c.toolCallId === validIncomingAction.toolCallId
                    ? validIncomingAction
                    : c,
                )
              : [validIncomingAction, ...rawList];
          }

          pendingApprovalsRef.current = nextPending;
          setPendingApprovals(nextPending);
          if (nextPending.length === 0) {
            setActiveApprovalIndex(0);
          } else if (validIncomingAction) {
            const targetIdx = nextPending.findIndex(
              (c) => c.toolCallId === validIncomingAction.toolCallId,
            );
            setActiveApprovalIndex(targetIdx >= 0 ? targetIdx : 0);
          } else {
            setActiveApprovalIndex((idx) => Math.min(idx, nextPending.length - 1));
          }
        } else {
          const incomingList =
            Array.isArray(response?.pendingApprovals) &&
            response.pendingApprovals.length > 0
              ? response.pendingApprovals
              : validIncomingAction
                ? [validIncomingAction]
                : [];
          if (incomingList.length > 0) {
            const incomingById = new Map();
            for (const card of incomingList) {
              if (card?.toolCallId && !resolvedActionIds.has(card.toolCallId)) {
                incomingById.set(card.toolCallId, card);
              }
            }
            if (validIncomingAction && !resolvedActionIds.has(validIncomingAction.toolCallId)) {
              incomingById.set(validIncomingAction.toolCallId, validIncomingAction);
            }
            const preferredId =
              validIncomingAction?.toolCallId ||
              incomingList[incomingList.length - 1]?.toolCallId;
            setPendingApprovals((prev) => {
              const existingPending = prev.filter(
                (c) => c.status === 'pending' && !resolvedActionIds.has(c.toolCallId),
              );
              const mergedExisting = existingPending.map((card) =>
                incomingById.has(card.toolCallId)
                  ? incomingById.get(card.toolCallId)
                  : card,
              );
              const existingIds = new Set(mergedExisting.map((c) => c.toolCallId));
              const additions = [];
              for (const [id, card] of incomingById.entries()) {
                if (!existingIds.has(id)) {
                  additions.push(card);
                }
              }
              const nextList = [...mergedExisting, ...additions];
              const targetIdx = preferredId
                ? nextList.findIndex((c) => c.toolCallId === preferredId)
                : nextList.length - 1;
              setActiveApprovalIndex(
                targetIdx >= 0 ? targetIdx : Math.max(0, nextList.length - 1),
              );
              return nextList;
            });
          } else if (resolvedActionIds.size > 0) {
            setPendingApprovals((prev) =>
              prev.filter((c) => !resolvedActionIds.has(c.toolCallId)),
            );
            setActiveApprovalIndex(0);
          }
        }

        if (response?.shouldRefreshData) {
          const toastMsg =
            response?.executedAction?.executionResult ||
            (Array.isArray(response?.executedActions) && response.executedActions.length > 0
              ? replyText
              : null);
          if (toastMsg) {
            showToast(toastMsg, 'success');
          }
          bumpDataVersion();
        }

        const nextPendingList = Array.isArray(response?.pendingApprovals)
          ? response.pendingApprovals.filter(
              (c) =>
                c?.toolCallId &&
                !resolvedActionIds.has(c.toolCallId) &&
                (!c.status || c.status === 'pending'),
            )
          : validIncomingAction && !resolvedActionIds.has(validIncomingAction.toolCallId)
            ? [validIncomingAction]
            : pendingApprovalsRef.current.filter(
                (c) => c.status === 'pending' && !resolvedActionIds.has(c.toolCallId),
              );

        const hasHighRiskPending =
          Boolean(response?.requiresPin) ||
          nextPendingList.some((c) => c.riskLevel === 'high');
        const hasApprovablePending =
          !hasHighRiskPending &&
          nextPendingList.some((c) => c.riskLevel === 'low' || c.riskLevel === 'medium');
        const canAutoListenInRuntime =
          !USE_MOCK ||
          (typeof window !== 'undefined' &&
            Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));

        const willContinueHandsFree =
          canAutoListenInRuntime &&
          shouldContinueHandsFreeConversation({
            isHandsFreeSession: Boolean(fromRealVoice && handsFreeActiveRef.current),
            isDrawerOpen: isOpenRef.current,
            isOnline,
            hasResponse: true,
            hasHighRiskPending,
            hasPendingAfterTurn: nextPendingList.length > 0,
            userText: text,
          });

        setVoiceState('idle');

        if (willContinueHandsFree) {
          const flowSeq = wakeFlowSeqRef.current;
          if (replyText) {
            const speakResult = await speak(replyText, {
              spokenText: response?.spokenText,
              forceVisualSpeaking: true,
              waitUntilEnded: true,
            });
            if (
              !speakResult?.completed ||
              wakeFlowSeqRef.current !== flowSeq ||
              !isOpenRef.current ||
              !handsFreeActiveRef.current
            ) {
              return response;
            }
          }

          wakeFollowUpTimerRef.current = setTimeout(() => {
            wakeFollowUpTimerRef.current = null;
            if (
              wakeFlowSeqRef.current !== flowSeq ||
              !isOpenRef.current ||
              !handsFreeActiveRef.current
            ) {
              return;
            }
            startListeningRef.current?.({
              hint: hasApprovablePending
                ? 'Ucapkan "oke" untuk simpan, atau lanjutkan perintah...'
                : 'Ada lagi yang mau dibantu?',
              autoStopOnSilence: true,
              handsFree: true,
              noSpeechTimeoutMs: 6500,
            });
          }, 280);
          return response;
        }

        if (handsFreeActiveRef.current) {
          endHandsFreeSession();
        }
        if (replyText) {
          speak(replyText, {
            spokenText: response?.spokenText,
            forceVisualSpeaking: triggerType === 'voice',
          });
        }
        return response;
      } catch (err) {
        endHandsFreeSession();
        setVoiceState('idle');
        const errMsg = err?.message || 'Gagal menghubungi Notara. Coba lagi sebentar.';
        setMessages((prev) => [
          ...prev,
          {
            id: createMsgId(),
            role: 'assistant',
            text: errMsg,
            isError: true,
            createdAt: new Date().toISOString(),
          },
        ]);
        showToast(errMsg, 'danger');
        return null;
      }
    },
    [
      approveCard,
      bumpDataVersion,
      cancelPendingWakeFollowUp,
      endHandsFreeSession,
      isOnline,
      setHandsFreeSession,
      showToast,
      speak,
      store?.ownerName,
      user?.name,
    ],
  );

  const finalizeListeningTranscript = React.useCallback(
    async (capturedText) => {
      clearListeningTimer();
      stopPreviewRecognition();
      clearFallbackSpeechTimers();
      setListeningSeconds(0);
      resetLivePreviewState();
      setProcessingPreviewTranscript('');

      const cleanText = String(capturedText || '').trim();
      if (!cleanText) {
        endHandsFreeSession();
        setVoiceState('idle');
        setSttFailureCount((count) => count + 1);
        return;
      }

      setSttFailureCount(0);
      await sendTextCommand(cleanText, 'voice', { fromRealVoice: true });
    },
    [
      clearFallbackSpeechTimers,
      clearListeningTimer,
      endHandsFreeSession,
      resetLivePreviewState,
      sendTextCommand,
      stopPreviewRecognition,
    ],
  );

  /**
   * Jalankan SpeechRecognition paralel khusus pratinjau teks live saat MediaRecorder merekam.
   * Bersifat best-effort: jika browser menolak akses paralel, MediaRecorder & Whisper tetap berjalan mulus.
   */
  const startLivePreviewRecognition = React.useCallback(
    (sessionId) => {
      const SpeechRecognitionCtor = getSpeechRecognitionCtor();
      if (!SpeechRecognitionCtor) return;
      if (listeningSessionIdRef.current !== sessionId || cancelRecordingRef.current) return;

      const launchInstance = () => {
        if (listeningSessionIdRef.current !== sessionId || cancelRecordingRef.current) return;
        if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;

        let recognition;
        try {
          recognition = new SpeechRecognitionCtor();
        } catch {
          return;
        }

        recognition.lang = 'id-ID';
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.maxAlternatives = 1;
        lastPreviewFinalRef.current = '';

        recognition.onresult = (event) => {
          if (listeningSessionIdRef.current !== sessionId || cancelRecordingRef.current) return;
          const extracted = extractRecognitionTranscript(event.results);
          lastPreviewFinalRef.current = extracted.finalText;
          const merged = mergeCommittedTranscript(
            committedTranscriptRef.current,
            extracted.finalText,
            extracted.interimText,
          );
          transcriptBufferRef.current = merged.combinedText;
          setLiveTranscriptFinal(merged.finalText);
          setLiveTranscriptInterim(merged.interimText);
          setInterimTranscript(merged.combinedText);
          if (merged.combinedText) {
            setHasDetectedSpeech(true);
          }
        };

        recognition.onerror = (event) => {
          if (listeningSessionIdRef.current !== sessionId) return;
          const errCode = event?.error || '';
          if (
            errCode === 'not-allowed' ||
            errCode === 'service-not-allowed' ||
            errCode === 'audio-capture'
          ) {
            previewRestartCountRef.current = 99;
            stopPreviewRecognition();
          }
        };

        recognition.onend = () => {
          if (previewRecognitionRef.current === recognition) {
            previewRecognitionRef.current = null;
          }
          if (listeningSessionIdRef.current !== sessionId || cancelRecordingRef.current) return;

          if (lastPreviewFinalRef.current) {
            const committed = mergeCommittedTranscript(
              committedTranscriptRef.current,
              lastPreviewFinalRef.current,
              '',
            );
            committedTranscriptRef.current = committed.finalText;
            lastPreviewFinalRef.current = '';
          }

          if (
            mediaRecorderRef.current &&
            mediaRecorderRef.current.state === 'recording' &&
            previewRestartCountRef.current < 3
          ) {
            previewRestartCountRef.current += 1;
            previewRestartTimerRef.current = setTimeout(() => {
              previewRestartTimerRef.current = null;
              launchInstance();
            }, 180);
          }
        };

        previewRecognitionRef.current = recognition;
        try {
          recognition.start();
        } catch {
          if (previewRecognitionRef.current === recognition) {
            previewRecognitionRef.current = null;
          }
        }
      };

      const startDelayMs = wakeWordEnabledRef.current ? 160 : 40;
      previewRestartTimerRef.current = setTimeout(() => {
        previewRestartTimerRef.current = null;
        launchInstance();
      }, startDelayMs);
    },
    [stopPreviewRecognition],
  );

  const startSpeechRecognitionFallback = React.useCallback(
    ({ sessionId, autoStopOnSilence = true, silenceDurationMs = 2400, noSpeechTimeoutMs = 9500 } = {}) => {
      const SpeechRecognitionCtor = getSpeechRecognitionCtor();

      if (!SpeechRecognitionCtor) {
        return;
      }

      const activeSessionId = sessionId ?? listeningSessionIdRef.current;

      const scheduleFallbackNoSpeech = () => {
        if (!autoStopOnSilence) return;
        if (fallbackNoSpeechTimerRef.current) {
          clearTimeout(fallbackNoSpeechTimerRef.current);
        }
        fallbackNoSpeechTimerRef.current = setTimeout(() => {
          fallbackNoSpeechTimerRef.current = null;
          if (listeningSessionIdRef.current !== activeSessionId || listeningFinalizedRef.current) {
            return;
          }
          if (transcriptBufferRef.current.trim()) {
            stopListeningRef.current?.();
            return;
          }
          listeningFinalizedRef.current = true;
          stopPrimaryRecognition({ abort: true });
          clearListeningTimer();
          setListeningSeconds(0);
          resetLivePreviewState();
          setIsAutoStopListening(false);
          isAutoStopRef.current = false;
          endHandsFreeSession();
          setVoiceState('idle');
          setListeningHint(
            wakeWordEnabledRef.current
              ? 'Percakapan selesai. Ucapkan "Hi Notara" atau tekan mikrofon kapan saja.'
              : 'Tidak ada suara terdengar. Tekan mikrofon kapan saja untuk bicara lagi.',
          );
        }, noSpeechTimeoutMs);
      };

      const scheduleFallbackSilenceStop = () => {
        if (!autoStopOnSilence) return;
        if (fallbackSilenceTimerRef.current) {
          clearTimeout(fallbackSilenceTimerRef.current);
        }
        fallbackSilenceTimerRef.current = setTimeout(() => {
          fallbackSilenceTimerRef.current = null;
          if (listeningSessionIdRef.current !== activeSessionId || listeningFinalizedRef.current) {
            return;
          }
          stopListeningRef.current?.();
        }, silenceDurationMs);
      };

      try {
        const recognition = new SpeechRecognitionCtor();
        recognition.lang = 'id-ID';
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.maxAlternatives = 1;

        scheduleFallbackNoSpeech();

        recognition.onresult = (event) => {
          if (listeningSessionIdRef.current !== activeSessionId || listeningFinalizedRef.current) {
            return;
          }
          const extracted = extractRecognitionTranscript(event.results);
          const merged = mergeCommittedTranscript(
            committedTranscriptRef.current,
            extracted.finalText,
            extracted.interimText,
          );
          transcriptBufferRef.current = merged.combinedText;
          setLiveTranscriptFinal(merged.finalText);
          setLiveTranscriptInterim(merged.interimText);
          setInterimTranscript(merged.combinedText);

          if (merged.combinedText) {
            setHasDetectedSpeech(true);
            setAudioLevel(0.52);
            if (fallbackNoSpeechTimerRef.current) {
              clearTimeout(fallbackNoSpeechTimerRef.current);
              fallbackNoSpeechTimerRef.current = null;
            }
            scheduleFallbackSilenceStop();
          }
        };

        recognition.onerror = (event) => {
          if (listeningSessionIdRef.current !== activeSessionId || listeningFinalizedRef.current) {
            return;
          }
          const errCode = event?.error || '';
          if (errCode === 'aborted') return;

          const wasAutoStop = isAutoStopRef.current;
          listeningFinalizedRef.current = true;
          clearFallbackSpeechTimers();
          recognitionRef.current = null;
          clearListeningTimer();
          setListeningSeconds(0);
          resetLivePreviewState();
          setIsAutoStopListening(false);
          isAutoStopRef.current = false;
          endHandsFreeSession();
          setVoiceState('idle');
          if (wasAutoStop && errCode === 'no-speech') {
            setListeningHint(
              wakeWordEnabledRef.current
                ? 'Percakapan selesai. Ucapkan "Hi Notara" atau tekan mikrofon kapan saja.'
                : 'Tidak ada suara terdengar. Tekan mikrofon kapan saja untuk bicara lagi.',
            );
            return;
          }
          setSttFailureCount((count) => count + 1);
        };

        recognition.onend = () => {
          if (recognitionRef.current === recognition) {
            recognitionRef.current = null;
          }
          if (listeningSessionIdRef.current !== activeSessionId || listeningFinalizedRef.current) {
            return;
          }
          listeningFinalizedRef.current = true;
          clearFallbackSpeechTimers();
          const finalCaptured = transcriptBufferRef.current;
          const wasAutoStop = isAutoStopRef.current;
          setIsAutoStopListening(false);
          isAutoStopRef.current = false;
          if (finalCaptured.trim()) {
            finalizeListeningTranscript(finalCaptured);
          } else {
            clearListeningTimer();
            setListeningSeconds(0);
            resetLivePreviewState();
            endHandsFreeSession();
            if (wasAutoStop) {
              setListeningHint(
                wakeWordEnabledRef.current
                  ? 'Percakapan selesai. Ucapkan "Hi Notara" atau tekan mikrofon kapan saja.'
                  : 'Tidak ada suara terdengar. Tekan mikrofon kapan saja untuk bicara lagi.',
              );
            }
            setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        clearFallbackSpeechTimers();
        clearListeningTimer();
        resetLivePreviewState();
        setIsAutoStopListening(false);
        isAutoStopRef.current = false;
        endHandsFreeSession();
        setVoiceState('idle');
        setSttFailureCount((count) => count + 1);
      }
    },
    [
      clearFallbackSpeechTimers,
      clearListeningTimer,
      endHandsFreeSession,
      finalizeListeningTranscript,
      resetLivePreviewState,
      stopPrimaryRecognition,
    ],
  );

  const startListening = React.useCallback(
    async ({
      hint = '',
      autoStopOnSilence = true,
      handsFree = true,
      noSpeechTimeoutMs,
      silenceDurationMs,
    } = {}) => {
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return;
      }

      cancelPendingWakeFollowUp();
      stopActiveSpeechPlayback();
      stopPreviewRecognition();
      stopPrimaryRecognition({ abort: true });
      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current);
        simulationTimerRef.current = null;
      }

      const sessionId = listeningSessionIdRef.current + 1;
      listeningSessionIdRef.current = sessionId;
      listeningFinalizedRef.current = false;
      previewRestartCountRef.current = 0;

      setHandsFreeSession(Boolean(handsFree));
      setIsOpen(true);
      isOpenRef.current = true;
      setListeningHint(hint);
      resetLivePreviewState();
      setProcessingPreviewTranscript('');
      setIsAutoStopListening(Boolean(autoStopOnSilence));
      isAutoStopRef.current = Boolean(autoStopOnSilence);
      cancelRecordingRef.current = false;
      setVoiceState('listening');
      setListeningSeconds(0);

      clearListeningTimer();
      listeningTimerRef.current = setInterval(() => {
        setListeningSeconds((s) => s + 1);
      }, 1000);

      const resolvedNoSpeechTimeoutMs =
        typeof noSpeechTimeoutMs === 'number' && noSpeechTimeoutMs > 0
          ? noSpeechTimeoutMs
          : hint
            ? 8500
            : 10000;
      const resolvedSilenceDurationMs =
        typeof silenceDurationMs === 'number' && silenceDurationMs > 0
          ? silenceDurationMs
          : typeof noSpeechTimeoutMs === 'number' && noSpeechTimeoutMs <= 7000
            ? 1800
            : 2500;

      const canUseMediaRecorder =
        !USE_MOCK &&
        typeof window !== 'undefined' &&
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof window.MediaRecorder !== 'undefined';

      if (canUseMediaRecorder) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (cancelRecordingRef.current || listeningSessionIdRef.current !== sessionId) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          mediaStreamRef.current = stream;
          audioChunksRef.current = [];

          const preferredTypes = [
            'audio/webm;codecs=opus',
            'audio/webm',
            'audio/mp4',
            'audio/ogg',
          ];
          const chosenType = preferredTypes.find(
            (t) =>
              typeof window.MediaRecorder.isTypeSupported === 'function' &&
              window.MediaRecorder.isTypeSupported(t),
          );

          const recorder = chosenType
            ? new window.MediaRecorder(stream, { mimeType: chosenType })
            : new window.MediaRecorder(stream);

          recorder.ondataavailable = (event) => {
            if (event.data && event.data.size > 0) {
              audioChunksRef.current.push(event.data);
            }
          };

          recorder.onstop = async () => {
            const wasCancelled =
              cancelRecordingRef.current || listeningSessionIdRef.current !== sessionId;
            const capturedPreview = transcriptBufferRef.current.trim();
            const chunks = [...audioChunksRef.current];
            const blobType = recorder.mimeType || chosenType || 'audio/webm';
            audioChunksRef.current = [];
            mediaRecorderRef.current = null;
            stopPreviewRecognition();
            setIsAutoStopListening(false);
            isAutoStopRef.current = false;
            releaseMediaStream();

            if (wasCancelled) return;

            const audioBlob = new Blob(chunks, { type: blobType });
            if (!audioBlob || audioBlob.size === 0) {
              if (capturedPreview) {
                await finalizeListeningTranscript(capturedPreview);
                return;
              }
              setProcessingPreviewTranscript('');
              resetLivePreviewState();
              endHandsFreeSession();
              setVoiceState('idle');
              setSttFailureCount((count) => count + 1);
              return;
            }

            if (capturedPreview) {
              setProcessingPreviewTranscript(capturedPreview);
            }
            resetLivePreviewState();
            setVoiceState('processing');
            try {
              const stt = await agentService.transcribeAudio(audioBlob);
              const text = String(stt?.text ?? stt?.transcript ?? '').trim() || capturedPreview;
              await finalizeListeningTranscript(text);
            } catch (err) {
              if (capturedPreview) {
                await finalizeListeningTranscript(capturedPreview);
                return;
              }
              setProcessingPreviewTranscript('');
              endHandsFreeSession();
              setVoiceState('idle');
              setSttFailureCount((count) => count + 1);
              showToast(
                err?.message || 'Gagal mentranskripsi suara. Silakan ulangi atau ketik.',
                'danger',
              );
            }
          };

          recorder.onerror = () => {
            mediaRecorderRef.current = null;
            stopPreviewRecognition();
            setIsAutoStopListening(false);
            isAutoStopRef.current = false;
            endHandsFreeSession();
            releaseMediaStream();
            clearListeningTimer();
            setListeningSeconds(0);
            resetLivePreviewState();
            setProcessingPreviewTranscript('');
            setVoiceState('idle');
            setSttFailureCount((count) => count + 1);
          };

          mediaRecorderRef.current = recorder;
          recorder.start();

          // Mulai pratinjau transkrip live secara paralel (best-effort)
          startLivePreviewRecognition(sessionId);

          // Selalu pasang audio level analyser agar indikator suara & auto-stop responsif
          stopSilenceDetector();
          silenceDetectorRef.current = createSilenceDetector(stream, {
            enableAutoStop: Boolean(autoStopOnSilence),
            silenceDurationMs: resolvedSilenceDurationMs,
            noSpeechTimeoutMs: resolvedNoSpeechTimeoutMs,
            onAudioLevel: (level) => {
              if (listeningSessionIdRef.current !== sessionId) return;
              if (Math.abs(level - lastAudioLevelRef.current) >= 0.04 || (level === 0 && lastAudioLevelRef.current !== 0)) {
                lastAudioLevelRef.current = level;
                setAudioLevel(level);
              }
            },
            onSpeechStart: () => {
              if (listeningSessionIdRef.current !== sessionId) return;
              setHasDetectedSpeech(true);
            },
            onSilence: () => {
              if (listeningSessionIdRef.current !== sessionId) return;
              stopListeningRef.current?.();
            },
            onNoSpeech: () => {
              if (listeningSessionIdRef.current !== sessionId) return;
              // Jika pratinjau sudah menangkap ucapan meski volume pelan, kirim alih-alih dibuang
              if (transcriptBufferRef.current.trim()) {
                stopListeningRef.current?.();
                return;
              }
              cancelRecordingRef.current = true;
              stopPreviewRecognition();
              stopSilenceDetector();
              clearListeningTimer();
              setListeningSeconds(0);
              resetLivePreviewState();
              setProcessingPreviewTranscript('');
              setIsAutoStopListening(false);
              isAutoStopRef.current = false;
              endHandsFreeSession();
              if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                try {
                  mediaRecorderRef.current.stop();
                } catch {
                  // Ignore
                }
              }
              mediaRecorderRef.current = null;
              releaseMediaStream();
              setVoiceState('idle');
              setListeningHint(
                wakeWordEnabledRef.current
                  ? 'Percakapan selesai. Ucapkan "Hi Notara" atau tekan mikrofon kapan saja.'
                  : 'Tidak ada suara terdengar. Tekan mikrofon kapan saja untuk bicara lagi.',
              );
            },
          });
          return;
        } catch (err) {
          stopPreviewRecognition();
          releaseMediaStream();
          clearListeningTimer();
          setListeningSeconds(0);
          resetLivePreviewState();
          setIsAutoStopListening(false);
          isAutoStopRef.current = false;
          setVoiceState('idle');
          setSttFailureCount((count) => count + 1);
          if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
            endHandsFreeSession();
            showToast('Izin mikrofon ditolak. Aktifkan izin mic atau ketik perintah.', 'danger');
            return;
          }
          // Jika MediaRecorder gagal non-permission, fallback ke Web Speech Recognition
          setVoiceState('listening');
          setIsAutoStopListening(Boolean(autoStopOnSilence));
          isAutoStopRef.current = Boolean(autoStopOnSilence);
          listeningTimerRef.current = setInterval(() => {
            setListeningSeconds((s) => s + 1);
          }, 1000);
          startSpeechRecognitionFallback({
            sessionId,
            autoStopOnSilence,
            silenceDurationMs: resolvedSilenceDurationMs,
            noSpeechTimeoutMs: resolvedNoSpeechTimeoutMs,
          });
          return;
        }
      }

      startSpeechRecognitionFallback({
        sessionId,
        autoStopOnSilence,
        silenceDurationMs: resolvedSilenceDurationMs,
        noSpeechTimeoutMs: resolvedNoSpeechTimeoutMs,
      });
    },
    [
      cancelPendingWakeFollowUp,
      clearListeningTimer,
      endHandsFreeSession,
      finalizeListeningTranscript,
      isOnline,
      releaseMediaStream,
      resetLivePreviewState,
      setHandsFreeSession,
      showToast,
      startLivePreviewRecognition,
      startSpeechRecognitionFallback,
      stopActiveSpeechPlayback,
      stopPreviewRecognition,
      stopPrimaryRecognition,
      stopSilenceDetector,
    ],
  );

  const stopListening = React.useCallback(async () => {
    stopSilenceDetector();
    stopPreviewRecognition();
    clearFallbackSpeechTimers();
    clearListeningTimer();
    setListeningSeconds(0);
    setIsAutoStopListening(false);
    isAutoStopRef.current = false;

    if (simulationTimerRef.current) {
      clearTimeout(simulationTimerRef.current);
      simulationTimerRef.current = null;
      const simulatedText = transcriptBufferRef.current.trim();
      resetLivePreviewState();
      if (simulatedText) {
        await sendTextCommand(simulatedText, 'voice');
      } else {
        setVoiceState('idle');
      }
      return;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = false;
      const capturedPreview = transcriptBufferRef.current.trim();
      if (capturedPreview) {
        setProcessingPreviewTranscript(capturedPreview);
      }
      setVoiceState('processing');
      try {
        mediaRecorderRef.current.stop();
      } catch {
        releaseMediaStream();
        if (capturedPreview) {
          await finalizeListeningTranscript(capturedPreview);
        } else {
          setProcessingPreviewTranscript('');
          resetLivePreviewState();
          setVoiceState('idle');
        }
      }
      return;
    }

    if (recognitionRef.current) {
      const captured = transcriptBufferRef.current.trim();
      if (captured) {
        listeningFinalizedRef.current = true;
        setProcessingPreviewTranscript(captured);
        stopPrimaryRecognition({ abort: true });
        await finalizeListeningTranscript(captured);
        return;
      }
      stopPrimaryRecognition({ abort: false });
      return;
    }

    if (USE_MOCK) {
      listeningSessionIdRef.current += 1;
      cancelRecordingRef.current = true;
      setVoiceState('processing');
      resetLivePreviewState();
      try {
        const stt = await agentService.transcribeAudio(null);
        await finalizeListeningTranscript(stt?.text ?? stt?.transcript ?? '');
      } catch {
        setVoiceState('idle');
        setSttFailureCount((count) => count + 1);
      }
      return;
    }

    listeningSessionIdRef.current += 1;
    cancelRecordingRef.current = true;
    resetLivePreviewState();
    setVoiceState('idle');
  }, [
    clearFallbackSpeechTimers,
    clearListeningTimer,
    finalizeListeningTranscript,
    releaseMediaStream,
    resetLivePreviewState,
    sendTextCommand,
    stopPreviewRecognition,
    stopPrimaryRecognition,
    stopSilenceDetector,
  ]);

  React.useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  React.useEffect(() => {
    stopListeningRef.current = stopListening;
  }, [stopListening]);

  const handleWakeWordDetected = React.useCallback(
    async ({ command = '' } = {}) => {
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return;
      }

      cancelPendingWakeFollowUp();
      setHandsFreeSession(true);
      const flowSeq = wakeFlowSeqRef.current;

      if (!isMuted) {
        playWakeChime();
      }

      setIsOpen(true);
      isOpenRef.current = true;
      refreshPendingApprovals();

      const cleanCommand = String(command || '').trim();
      if (cleanCommand) {
        await sendTextCommand(cleanCommand, 'voice', {
          fromRealVoice: true,
          continueHandsFree: true,
        });
        return;
      }

      const variantIdx = wakeGreetingVariantRef.current;
      wakeGreetingVariantRef.current += 1;
      const greeting = buildWakeGreeting({
        ownerName: store?.ownerName || user?.name || '',
        variantIndex: variantIdx,
      });

      setListeningHint('');
      setSttFailureCount(0);
      setMessages((prev) => [
        ...prev,
        {
          id: createMsgId(),
          role: 'user',
          text: 'Hi Notara',
          triggerType: 'wake_word',
          createdAt: new Date().toISOString(),
        },
        {
          id: createMsgId(),
          role: 'assistant',
          text: greeting.text,
          isWakeGreeting: true,
          createdAt: new Date().toISOString(),
        },
      ]);

      const speakResult = await speak(greeting.text, {
        spokenText: greeting.spokenText,
        forceVisualSpeaking: true,
        waitUntilEnded: true,
      });

      if (
        !speakResult?.completed ||
        wakeFlowSeqRef.current !== flowSeq ||
        !isOpenRef.current ||
        !handsFreeActiveRef.current
      ) {
        return;
      }

      wakeFollowUpTimerRef.current = setTimeout(() => {
        wakeFollowUpTimerRef.current = null;
        if (
          wakeFlowSeqRef.current !== flowSeq ||
          !isOpenRef.current ||
          !handsFreeActiveRef.current
        ) {
          return;
        }
        startListeningRef.current?.({
          hint: 'Silakan sebutkan perintah Anda...',
          autoStopOnSilence: true,
          handsFree: true,
          noSpeechTimeoutMs: 6500,
        });
      }, 250);
    },
    [
      cancelPendingWakeFollowUp,
      isMuted,
      isOnline,
      refreshPendingApprovals,
      sendTextCommand,
      setHandsFreeSession,
      showToast,
      speak,
      store?.ownerName,
      user?.name,
    ],
  );

  const handleWakePermissionDenied = React.useCallback(() => {
    setWakeWordEnabledState(false);
    saveLocalWakeWordPref(false);
    showToast(
      'Izin mikrofon ditolak. Aktifkan izin mikrofon di browser untuk Mode Siaga "Hi Notara".',
      'danger',
      5000,
    );
  }, [showToast]);

  const {
    isSupported: wakeWordSupported,
    status: wakeWordStatus,
    armNow: armWakeWordEngine,
    disarmNow: disarmWakeWordEngine,
  } = useWakeWord({
    enabled: wakeWordEnabled,
    canListen: isAuthenticated && isAppRoute && isOnline && voiceState === 'idle',
    onWakeWordDetected: handleWakeWordDetected,
    onPermissionDenied: handleWakePermissionDenied,
  });

  const setWakeWordEnabled = React.useCallback(
    (nextEnabled) => {
      const resolved = Boolean(nextEnabled);
      if (resolved && !wakeWordSupported) {
        showToast(
          'Browser ini belum mendukung panggilan suara "Hi Notara". Gunakan Chrome, Edge, atau Safari.',
          'neutral',
          5000,
        );
        return;
      }
      setWakeWordEnabledState(resolved);
      saveLocalWakeWordPref(resolved);
      if (resolved) {
        unlockAudioPlayback();
        armWakeWordEngine();
        showToast('Mode siaga aktif. Ucapkan "Hi Notara" kapan saja.', 'success');
      } else {
        disarmWakeWordEngine();
        cancelPendingWakeFollowUp();
        showToast('Mode siaga "Hi Notara" dimatikan.', 'neutral');
      }
    },
    [
      armWakeWordEngine,
      cancelPendingWakeFollowUp,
      disarmWakeWordEngine,
      showToast,
      wakeWordSupported,
    ],
  );

  const toggleWakeWord = React.useCallback(() => {
    setWakeWordEnabled(!wakeWordEnabled);
  }, [setWakeWordEnabled, wakeWordEnabled]);

  const armWakeWord = React.useCallback(() => {
    if (!wakeWordSupported) {
      showToast(
        'Browser ini belum mendukung panggilan suara "Hi Notara". Gunakan Chrome, Edge, atau Safari.',
        'neutral',
        5000,
      );
      return;
    }
    if (!wakeWordEnabled) {
      setWakeWordEnabled(true);
      return;
    }
    unlockAudioPlayback();
    armWakeWordEngine();
    showToast('Mode siaga "Hi Notara" kembali aktif.', 'success');
  }, [armWakeWordEngine, setWakeWordEnabled, showToast, wakeWordEnabled, wakeWordSupported]);

  const triggerQuickPrompt = React.useCallback(
    (chipText) => {
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return;
      }
      // Sesuai PRD §6.2 Alur 2 #3: Catat Penjualan & Catat Kasbon langsung aktifkan mikrofon
      if (chipText === 'Catat Penjualan') {
        startListening({ hint: 'Sebutkan barang dan jumlahnya' });
        return;
      }
      if (chipText === 'Catat Kasbon') {
        startListening({ hint: 'Sebutkan nama pelanggan dan barang atau nominalnya' });
        return;
      }
      sendTextCommand(chipText, 'proactive');
    },
    [isOnline, sendTextCommand, showToast, startListening],
  );

  const simulateVoiceCommand = React.useCallback(
    (promptText) => {
      const cleanText = String(promptText || '').trim();
      if (!cleanText) return;
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return;
      }

      stopSpeaking();
      clearListeningTimer();
      stopPreviewRecognition();
      stopPrimaryRecognition({ abort: true });
      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current);
        simulationTimerRef.current = null;
      }

      setIsOpen(true);
      isOpenRef.current = true;
      setListeningHint('');
      setVoiceState('listening');
      setListeningSeconds(1);
      transcriptBufferRef.current = cleanText;
      setLiveTranscriptFinal(cleanText);
      setLiveTranscriptInterim('');
      setInterimTranscript(cleanText);
      setHasDetectedSpeech(true);
      setAudioLevel(0.6);

      simulationTimerRef.current = setTimeout(() => {
        simulationTimerRef.current = null;
        setListeningSeconds(0);
        resetLivePreviewState();
        sendTextCommand(cleanText, 'voice');
      }, 750);
    },
    [
      clearListeningTimer,
      isOnline,
      resetLivePreviewState,
      sendTextCommand,
      showToast,
      stopPreviewRecognition,
      stopPrimaryRecognition,
      stopSpeaking,
    ],
  );

  const triggerProactiveCommand = React.useCallback(
    (promptText) => {
      sendTextCommand(promptText, 'proactive');
    },
    [sendTextCommand],
  );

  const toggleMute = React.useCallback(async () => {
    const nextMuted = !isMuted;
    const nextPref = { ttsProvider, isMuted: nextMuted };
    setLocalTtsPref(nextPref);
    if (nextMuted) stopSpeaking();
    saveLocalTtsPref(nextPref);
    updateStoreState({ isMuted: nextMuted });
    try {
      await settingsService.updatePreferences(nextPref);
    } catch {
      // Tetap gunakan preferensi lokal
    }
  }, [isMuted, stopSpeaking, ttsProvider, updateStoreState]);

  const setTtsProvider = React.useCallback(
    async (provider) => {
      const nextPref = { ttsProvider: provider, isMuted };
      setLocalTtsPref(nextPref);
      saveLocalTtsPref(nextPref);
      updateStoreState({ ttsProvider: provider });
      try {
        await settingsService.updatePreferences(nextPref);
      } catch {
        // Tetap gunakan preferensi lokal
      }
    },
    [isMuted, updateStoreState],
  );

  const clearConversation = React.useCallback(() => {
    setMessages([]);
    setListeningHint('');
    setSttFailureCount(0);
  }, []);

  const pendingCount = React.useMemo(
    () => effectivePendingApprovals.filter((c) => c.status === 'pending').length,
    [effectivePendingApprovals],
  );

  const value = React.useMemo(
    () => ({
      isOpen,
      voiceState,
      listeningHint,
      listeningSeconds,
      interimTranscript,
      liveTranscriptFinal,
      liveTranscriptInterim,
      processingPreviewTranscript,
      hasDetectedSpeech,
      audioLevel,
      isLivePreviewSupported,
      isAutoStopListening,
      isHandsFreeActive,
      wakeWordEnabled,
      wakeWordSupported,
      wakeWordStatus,
      sttFailureCount,
      shouldHighlightTextFallback: sttFailureCount >= 2,
      messages,
      pendingApprovals: effectivePendingApprovals,
      activeApprovalIndex,
      setActiveApprovalIndex,
      pendingCount,
      isMuted,
      ttsProvider,
      isOnline,
      toast,
      dataVersion,
      openDrawer,
      closeDrawer,
      toggleDrawer,
      startListening,
      stopListening,
      cancelListening,
      stopHandsFreeConversation,
      endHandsFreeSession,
      sendTextCommand,
      triggerQuickPrompt,
      simulateVoiceCommand,
      triggerProactiveCommand,
      approveCard,
      rejectCard,
      approveAllPending,
      refreshPendingApprovals,
      speak,
      stopSpeaking,
      toggleMute,
      setTtsProvider,
      toggleWakeWord,
      setWakeWordEnabled,
      armWakeWord,
      showToast,
      dismissToast,
      bumpDataVersion,
      clearConversation,
    }),
    [
      isOpen,
      voiceState,
      listeningHint,
      listeningSeconds,
      interimTranscript,
      liveTranscriptFinal,
      liveTranscriptInterim,
      processingPreviewTranscript,
      hasDetectedSpeech,
      audioLevel,
      isLivePreviewSupported,
      isAutoStopListening,
      isHandsFreeActive,
      wakeWordEnabled,
      wakeWordSupported,
      wakeWordStatus,
      sttFailureCount,
      messages,
      effectivePendingApprovals,
      activeApprovalIndex,
      pendingCount,
      isMuted,
      ttsProvider,
      isOnline,
      toast,
      dataVersion,
      openDrawer,
      closeDrawer,
      toggleDrawer,
      startListening,
      stopListening,
      cancelListening,
      stopHandsFreeConversation,
      endHandsFreeSession,
      sendTextCommand,
      triggerQuickPrompt,
      simulateVoiceCommand,
      triggerProactiveCommand,
      approveCard,
      rejectCard,
      approveAllPending,
      refreshPendingApprovals,
      speak,
      stopSpeaking,
      toggleMute,
      setTtsProvider,
      toggleWakeWord,
      setWakeWordEnabled,
      armWakeWord,
      showToast,
      dismissToast,
      bumpDataVersion,
      clearConversation,
    ],
  );

  return <JarvisContext.Provider value={value}>{children}</JarvisContext.Provider>;
}

export function useJarvis() {
  const ctx = React.useContext(JarvisContext);
  if (!ctx) {
    throw new Error('useJarvis harus digunakan di dalam JarvisProvider.');
  }
  return ctx;
}
