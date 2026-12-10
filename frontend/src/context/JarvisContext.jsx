import * as React from 'react';
import { agentService, settingsService } from '@/services/api';
import { useAuth } from '@/context/AuthContext';

const VOICE_APPROVAL_WORDS = new Set(['ok', 'oke', 'okey', 'ya', 'iya', 'simpan', 'lanjut']);
const TTS_PREF_KEY = 'warvis_tts_preferences';

const JarvisContext = React.createContext(null);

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
  const { isAuthenticated, store, updateStoreState } = useAuth();

  // Drawer & voice state: 'idle' | 'listening' | 'processing' | 'speaking'
  const [isOpen, setIsOpen] = React.useState(false);
  const [voiceState, setVoiceState] = React.useState('idle');
  const [listeningHint, setListeningHint] = React.useState('');
  const [listeningSeconds, setListeningSeconds] = React.useState(0);
  const [interimTranscript, setInterimTranscript] = React.useState('');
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

  // Refs untuk speech recognition, audio playback, timer
  const recognitionRef = React.useRef(null);
  const audioRef = React.useRef(null);
  const toastTimerRef = React.useRef(null);
  const listeningTimerRef = React.useRef(null);
  const simulationTimerRef = React.useRef(null);
  const speakFallbackTimerRef = React.useRef(null);
  const transcriptBufferRef = React.useRef('');
  const pendingApprovalsRef = React.useRef([]);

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

  const stopSpeaking = React.useCallback(() => {
    if (speakFallbackTimerRef.current) {
      clearTimeout(speakFallbackTimerRef.current);
      speakFallbackTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
  }, []);

  const speak = React.useCallback(
    async (text, { forceVisualSpeaking = false } = {}) => {
      if (!text) return;
      if (isMuted) {
        if (forceVisualSpeaking) {
          stopSpeaking();
          setVoiceState('speaking');
          speakFallbackTimerRef.current = setTimeout(() => {
            setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
            speakFallbackTimerRef.current = null;
          }, 1200);
        }
        return;
      }
      stopSpeaking();
      setVoiceState('speaking');

      const speakWithBrowser = () => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          if (forceVisualSpeaking) {
            speakFallbackTimerRef.current = setTimeout(() => {
              setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
              speakFallbackTimerRef.current = null;
            }, 1200);
          } else {
            setVoiceState('idle');
          }
          return;
        }
        try {
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = 'id-ID';
          utterance.rate = 1.02;
          utterance.onend = () => {
            if (speakFallbackTimerRef.current) {
              clearTimeout(speakFallbackTimerRef.current);
              speakFallbackTimerRef.current = null;
            }
            setVoiceState('idle');
          };
          utterance.onerror = () => setVoiceState('idle');
          window.speechSynthesis.speak(utterance);
          // Fallback aman jika browser tidak memicu onend (mis. headless / tab muted)
          speakFallbackTimerRef.current = setTimeout(() => {
            setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
            speakFallbackTimerRef.current = null;
          }, Math.min(4500, Math.max(1500, text.length * 45)));
        } catch {
          setVoiceState('idle');
        }
      };

      if (ttsProvider === 'elevenlabs') {
        try {
          const audioBlob = await agentService.synthesizeSpeech(text);
          if (audioBlob) {
            const url = URL.createObjectURL(audioBlob);
            const audio = new Audio(url);
            audioRef.current = audio;
            audio.onended = () => {
              URL.revokeObjectURL(url);
              audioRef.current = null;
              setVoiceState('idle');
            };
            audio.onerror = () => {
              URL.revokeObjectURL(url);
              audioRef.current = null;
              speakWithBrowser();
            };
            await audio.play();
            return;
          }
        } catch {
          // Auto-fallback mulus ke Web Speech API sesuai PRD §4.2 Alur 2
        }
      }

      speakWithBrowser();
    },
    [isMuted, stopSpeaking, ttsProvider],
  );

  const openDrawer = React.useCallback(
    (options = {}) => {
      if (options.hint !== undefined) setListeningHint(options.hint);
      setIsOpen(true);
      refreshPendingApprovals();
    },
    [refreshPendingApprovals],
  );

  const closeDrawer = React.useCallback(() => {
    // Menutup drawer TIDAK membatalkan kartu HITL tertunda (DESIGN.md §5.4)
    if (simulationTimerRef.current) {
      clearTimeout(simulationTimerRef.current);
      simulationTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    clearListeningTimer();
    setListeningSeconds(0);
    setInterimTranscript('');
    setIsOpen(false);
    setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
  }, [clearListeningTimer]);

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

      const result = await agentService.approve({
        toolCallId,
        decision: 'approve',
        approvalMethod,
        pin,
        editedArgs,
      });

      setPendingApprovals((prev) =>
        prev.map((card) =>
          card.toolCallId === toolCallId
            ? {
                ...card,
                status: 'approved',
                executedAt: new Date().toISOString(),
                executionResult: result.executionResult,
              }
            : card,
        ),
      );

      if (result.executionResult) {
        showToast(result.executionResult, 'success');
        setMessages((prev) => [
          ...prev,
          {
            id: createMsgId(),
            role: 'assistant',
            text: result.executionResult,
            createdAt: new Date().toISOString(),
          },
        ]);
        speak(result.executionResult);
      }

      bumpDataVersion();
      return result;
    },
    [bumpDataVersion, isOnline, showToast, speak],
  );

  const rejectCard = React.useCallback(
    async (toolCallId) => {
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return null;
      }

      const result = await agentService.approve({
        toolCallId,
        decision: 'reject',
        approvalMethod: 'screen',
      });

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
      speak(replyText);
      bumpDataVersion();
      return result;
    },
    [bumpDataVersion, isOnline, showToast, speak],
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
    async (rawText, triggerType = 'text') => {
      const text = String(rawText || '').trim();
      if (!text) return null;
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return null;
      }

      // Persetujuan lisan "OK" untuk tepat 1 kartu Risiko Rendah (PRD §4.2 Alur 4 #5)
      if (triggerType === 'voice') {
        const activeWaiting = pendingApprovalsRef.current.filter((c) => c.status === 'pending');
        const normalizedWord = text.toLowerCase().replace(/[^a-z]/g, '');
        if (
          activeWaiting.length === 1 &&
          activeWaiting[0].riskLevel === 'low' &&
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
          return approveCard(activeWaiting[0].toolCallId, { approvalMethod: 'voice_ok' });
        }
      }

      setIsOpen(true);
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
        const response = await agentService.chat({ message: text, triggerType });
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

        if (Array.isArray(response?.pendingApprovals) && response.pendingApprovals.length > 0) {
          setPendingApprovals((prev) => {
            const existingPending = prev.filter((c) => c.status === 'pending');
            const nextList = [...existingPending, ...response.pendingApprovals];
            setActiveApprovalIndex(existingPending.length);
            return nextList;
          });
        }

        setVoiceState('idle');
        if (replyText) {
          speak(replyText, { forceVisualSpeaking: triggerType === 'voice' });
        }
        return response;
      } catch (err) {
        setVoiceState('idle');
        const errMsg = err?.message || 'Gagal menghubungi Jarvis. Coba lagi sebentar.';
        showToast(errMsg, 'danger');
        return null;
      }
    },
    [approveCard, isOnline, showToast, speak],
  );

  const finalizeListeningTranscript = React.useCallback(
    async (capturedText) => {
      clearListeningTimer();
      setListeningSeconds(0);
      setInterimTranscript('');

      const cleanText = String(capturedText || '').trim();
      if (!cleanText) {
        setVoiceState('idle');
        setSttFailureCount((count) => count + 1);
        return;
      }

      setSttFailureCount(0);
      await sendTextCommand(cleanText, 'voice');
    },
    [clearListeningTimer, sendTextCommand],
  );

  const startListening = React.useCallback(
    ({ hint = '' } = {}) => {
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return;
      }

      stopSpeaking();
      setIsOpen(true);
      setListeningHint(hint);
      setInterimTranscript('');
      transcriptBufferRef.current = '';
      setVoiceState('listening');
      setListeningSeconds(0);

      clearListeningTimer();
      listeningTimerRef.current = setInterval(() => {
        setListeningSeconds((s) => s + 1);
      }, 1000);

      const SpeechRecognitionCtor =
        typeof window !== 'undefined'
          ? window.SpeechRecognition || window.webkitSpeechRecognition
          : null;

      if (!SpeechRecognitionCtor) {
        // Browser tanpa SpeechRecognition native tetap berada di mode listening
        // sampai user menekan stop (akan memakai mock STT fallback di stopListening)
        return;
      }

      try {
        const recognition = new SpeechRecognitionCtor();
        recognition.lang = 'id-ID';
        recognition.interimResults = true;
        recognition.continuous = false;

        recognition.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i += 1) {
            combined += event.results[i][0].transcript;
          }
          transcriptBufferRef.current = combined;
          setInterimTranscript(combined);
        };

        recognition.onerror = () => {
          recognitionRef.current = null;
          clearListeningTimer();
          setListeningSeconds(0);
          setInterimTranscript('');
          setVoiceState('idle');
          setSttFailureCount((count) => count + 1);
        };

        recognition.onend = () => {
          const finalCaptured = transcriptBufferRef.current;
          recognitionRef.current = null;
          if (finalCaptured.trim()) {
            finalizeListeningTranscript(finalCaptured);
          } else {
            clearListeningTimer();
            setListeningSeconds(0);
            setInterimTranscript('');
            setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        clearListeningTimer();
        setVoiceState('idle');
        setSttFailureCount((count) => count + 1);
      }
    },
    [clearListeningTimer, finalizeListeningTranscript, isOnline, showToast, stopSpeaking],
  );

  const stopListening = React.useCallback(async () => {
    clearListeningTimer();

    if (recognitionRef.current) {
      const captured = transcriptBufferRef.current;
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      if (captured.trim()) {
        return;
      }
    }

    // Fallback untuk browser desktop/demo tanpa SpeechRecognition
    setVoiceState('processing');
    setListeningSeconds(0);
    setInterimTranscript('');
    try {
      const stt = await agentService.transcribeAudio(null);
      await finalizeListeningTranscript(stt?.transcript || '');
    } catch {
      setVoiceState('idle');
      setSttFailureCount((count) => count + 1);
    }
  }, [clearListeningTimer, finalizeListeningTranscript]);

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
      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current);
        simulationTimerRef.current = null;
      }

      setIsOpen(true);
      setListeningHint('');
      setVoiceState('listening');
      setListeningSeconds(1);
      setInterimTranscript(cleanText);

      simulationTimerRef.current = setTimeout(() => {
        simulationTimerRef.current = null;
        setListeningSeconds(0);
        setInterimTranscript('');
        sendTextCommand(cleanText, 'voice');
      }, 700);
    },
    [clearListeningTimer, isOnline, sendTextCommand, showToast, stopSpeaking],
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
