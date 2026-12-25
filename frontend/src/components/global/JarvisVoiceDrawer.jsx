import * as React from 'react';
import {
  AudioWaveform,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  SendHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { JarvisMicButton } from '@/components/global/JarvisMicButton';
import { JarvisMascot } from '@/components/global/JarvisMascot';
import { HITLCard } from '@/components/global/HITLCard';
import { useJarvis } from '@/context/JarvisContext';
import { computeVoiceMeterBars } from '@/lib/liveTranscript';
import { cn } from '@/lib/utils';

const VOICE_STATUS_UI = {
  idle: {
    label: 'Siap mendengar',
    dotClass: 'bg-muted-foreground',
  },
  listening: {
    label: 'Mendengarkan...',
    dotClass: 'bg-destructive',
  },
  processing: {
    label: 'Memproses perintah...',
    dotClass: 'bg-primary',
  },
  speaking: {
    label: 'Menjawab',
    dotClass: 'bg-brand',
  },
};

const DEMO_QUICK_PROMPTS = [
  'Catat Aqua 600ml laku 5',
  'Cek kasbon jatuh tempo',
  'Koreksi transaksi terakhir',
  'Buat pesanan restock',
];

function formatTimer(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Jarvis Voice Drawer (Bottom Sheet mobile / Right Sheet desktop, DESIGN.md §5.4):
 * - Header status suara lugas + tombol Mute + tombol Tutup (48x48px)
 * - Riwayat percakapan (user: #FFF1EB teks #202022; agen: #FFFFFF border #E5E2DC)
 * - Slot Kartu Persetujuan HITL + navigasi antrean 1/N
 * - Baris Quick Prompt & Simulasi Demo (listening -> processing -> speaking -> HITLCard)
 * - Footer sticky: input teks cadangan + JarvisMicButton 56x56px
 */
export function JarvisVoiceDrawer() {
  const {
    isOpen,
    closeDrawer,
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
    shouldHighlightTextFallback,
    messages,
    pendingApprovals,
    activeApprovalIndex,
    setActiveApprovalIndex,
    isMuted,
    isOnline,
    startListening,
    stopListening,
    cancelListening,
    stopSpeaking,
    stopHandsFreeConversation,
    endHandsFreeSession,
    toggleMute,
    toggleWakeWord,
    armWakeWord,
    sendTextCommand,
    simulateVoiceCommand,
    approveCard,
    rejectCard,
  } = useJarvis();

  const [inputText, setInputText] = React.useState('');
  const scrollAreaRef = React.useRef(null);
  const previewScrollRef = React.useRef(null);
  const textInputRef = React.useRef(null);

  const statusMeta = VOICE_STATUS_UI[voiceState] || VOICE_STATUS_UI.idle;
  const mascotVariant = voiceState === 'processing' ? 'loading' : voiceState || 'idle';
  const activeCard =
    pendingApprovals.length > 0
      ? pendingApprovals[Math.min(activeApprovalIndex, pendingApprovals.length - 1)]
      : null;
  const hasLiveTranscript = Boolean(
    liveTranscriptFinal || liveTranscriptInterim || interimTranscript,
  );
  const meterBars = React.useMemo(
    () => computeVoiceMeterBars(audioLevel, hasDetectedSpeech || hasLiveTranscript),
    [audioLevel, hasDetectedSpeech, hasLiveTranscript],
  );

  // Auto-scroll ke pesan / kartu terbaru (termasuk saat kartu HITL baru menggantikan kartu sebelumnya)
  React.useEffect(() => {
    if (!isOpen) return undefined;
    const scrollToBottom = () => {
      const node = scrollAreaRef.current;
      if (node) {
        node.scrollTop = node.scrollHeight;
      }
    };
    scrollToBottom();
    const rafId = window.requestAnimationFrame(scrollToBottom);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isOpen,
    voiceState,
    messages.length,
    pendingApprovals.length,
    activeCard?.toolCallId,
    activeApprovalIndex,
    processingPreviewTranscript,
  ]);

  // Auto-scroll area pratinjau ucapan agar kata terakhir yang diucapkan selalu terlihat
  React.useEffect(() => {
    const node = previewScrollRef.current;
    if (node) {
      node.scrollTop = node.scrollHeight;
    }
  }, [liveTranscriptFinal, liveTranscriptInterim, interimTranscript]);

  // Auto-fokus input teks jika STT gagal 2x berturut-turut (PRD §4.2 Alur 2)
  React.useEffect(() => {
    if (isOpen && shouldHighlightTextFallback && textInputRef.current) {
      textInputRef.current.focus();
    }
  }, [isOpen, shouldHighlightTextFallback]);

  const handleSubmitText = async (event) => {
    event.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || !isOnline || voiceState === 'processing') return;
    setInputText('');
    await sendTextCommand(trimmed, 'text');
  };

  const handleMicPress = () => {
    if (voiceState === 'listening') {
      stopListening();
    } else if (voiceState === 'speaking') {
      stopSpeaking();
    } else if (voiceState === 'idle') {
      startListening();
    }
  };

  const handlePrevCard = () => {
    setActiveApprovalIndex((idx) => Math.max(0, idx - 1));
  };

  const handleNextCard = () => {
    setActiveApprovalIndex((idx) => Math.min(pendingApprovals.length - 1, idx + 1));
  };

  const hasText = inputText.trim().length > 0;

  return (
    <Sheet open={isOpen} onOpenChange={(nextOpen) => (!nextOpen ? closeDrawer() : undefined)}>
      <SheetContent
        side="responsive"
        desktopWidth="md:w-[420px]"
        ariaLabel="Panel suara Notara"
        className="h-[85dvh] overflow-hidden md:inset-y-3 md:right-3 md:h-[calc(100dvh-1.5rem)] md:rounded-[20px] md:border md:border-border md:shadow-[0_16px_40px_rgba(32,32,34,0.14)] dark:md:shadow-[0_16px_40px_rgba(0,0,0,0.5)]"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:h-full md:rounded-[19px]">
          {/* Header 56px */}
          <div className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <JarvisMascot variant={mascotVariant} size="xs" />
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={cn('h-2 w-2 shrink-0 rounded-full', statusMeta.dotClass)}
                aria-hidden="true"
              />
              <span className="truncate text-label text-foreground">{statusMeta.label}</span>
              {voiceState === 'listening' ? (
                <span className="font-mono-code text-caption text-muted-foreground tabular-nums">
                  {formatTimer(listeningSeconds)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={!wakeWordSupported}
              onClick={
                wakeWordStatus === 'needs_gesture' || wakeWordStatus === 'error'
                  ? armWakeWord
                  : toggleWakeWord
              }
              aria-pressed={wakeWordEnabled}
              aria-label={
                !wakeWordSupported
                  ? 'Mode siaga Hi Notara tidak didukung di browser ini'
                  : wakeWordEnabled
                    ? 'Matikan mode siaga panggilan Hi Notara'
                    : 'Aktifkan mode siaga panggilan Hi Notara'
              }
              title={
                !wakeWordSupported
                  ? 'Browser belum mendukung panggilan "Hi Notara"'
                  : wakeWordStatus === 'listening'
                    ? 'Mode siaga "Hi Notara" aktif'
                    : wakeWordEnabled
                      ? 'Mode siaga "Hi Notara" aktif (dijeda sementara)'
                      : 'Aktifkan panggilan "Hi Notara"'
              }
              className={cn(
                'relative inline-flex h-12 w-12 items-center justify-center rounded-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
                wakeWordEnabled
                  ? 'bg-brand-soft text-brand hover:bg-brand-soft/80 dark:text-[#FF7338]'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <AudioWaveform className="h-5 w-5" aria-hidden="true" />
              {wakeWordStatus === 'listening' ? (
                <span
                  aria-hidden="true"
                  className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-status-safe-fg ring-2 ring-card"
                />
              ) : null}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Aktifkan suara Notara' : 'Senyapkan suara Notara'}
              className="inline-flex h-12 w-12 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isMuted ? (
                <VolumeX className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={closeDrawer}
              aria-label="Tutup panel Notara"
              className="-mr-2 inline-flex h-12 w-12 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Bilah Status Percakapan Suara Aktif (Multi-Turn Hands-Free) */}
        {isHandsFreeActive ? (
          <div
            role="status"
            aria-live="polite"
            className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-brand-soft/75 px-4 py-2 text-caption text-foreground dark:bg-brand-soft"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full bg-brand animate-pulse motion-reduce:animate-none"
              />
              <span className="truncate font-medium text-brand-soft-foreground">
                Percakapan aktif · Lanjut dengar otomatis
              </span>
            </div>
            <button
              type="button"
              onClick={stopHandsFreeConversation}
              className="shrink-0 rounded-md border border-border bg-card px-2.5 py-1 text-caption font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Selesai
            </button>
          </div>
        ) : null}

        {/* Area Konten Percakapan + Kartu HITL */}
        <div
          ref={scrollAreaRef}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-background px-4 py-4"
        >
          {messages.length === 0 && !activeCard && !processingPreviewTranscript ? (
            <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
              <JarvisMascot variant={mascotVariant} size="sm" showBackdrop className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-card text-foreground">Mau catat apa sekarang?</p>
                <p className="mt-1 text-body-sm text-muted-foreground">
                  {listeningHint ||
                    (wakeWordStatus === 'listening'
                      ? 'Mode siaga aktif. Ucapkan "Hi Notara" kapan saja, atau tekan tombol mikrofon di bawah.'
                      : 'Tekan tombol mikrofon lalu bicara, atau pilih perintah cepat di bawah untuk simulasi.')}
                </p>
              </div>
            </div>
          ) : null}

          {/* Riwayat Gelembung Percakapan */}
          {messages.map((msg) =>
            msg.role === 'user' ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-xl bg-brand-soft px-3.5 py-2.5 text-body text-foreground">
                  {msg.text}
                </div>
              </div>
            ) : (
              <div key={msg.id} className="flex flex-col items-start gap-1">
                <span className="px-1 text-caption text-muted-foreground">Notara</span>
                <div className="max-w-[92%] space-y-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-body text-foreground">
                  <p>{msg.text}</p>
                  {msg.waUrl ? (
                    <a
                      href={msg.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-[#166534] px-3.5 py-2 text-label font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-[#15803D]"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      Buka WhatsApp
                    </a>
                  ) : null}
                </div>
              </div>
            ),
          )}

          {/* Pratinjau Transisi saat Memproses Hasil Rekaman setelah Stop ditekan */}
          {voiceState === 'processing' && processingPreviewTranscript ? (
            <div className="flex flex-col items-end gap-1">
              <div className="max-w-[85%] rounded-xl bg-brand-soft px-3.5 py-2.5 text-body text-foreground/85">
                {processingPreviewTranscript}
              </div>
              <span className="px-1 text-caption text-muted-foreground">
                Memeriksa rekaman...
              </span>
            </div>
          ) : null}

          {/* Slot Kartu Persetujuan HITL */}
          {activeCard ? (
            <div className="space-y-2 pt-1">
              {pendingApprovals.length > 1 ? (
                <div className="flex items-center justify-between px-1">
                  <span className="text-caption font-semibold text-muted-foreground tabular-nums">
                    Usulan {Math.min(activeApprovalIndex + 1, pendingApprovals.length)}/
                    {pendingApprovals.length}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handlePrevCard}
                      disabled={activeApprovalIndex <= 0}
                      aria-label="Usulan sebelumnya"
                      className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-border bg-card text-foreground hover:bg-muted disabled:opacity-45"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNextCard}
                      disabled={activeApprovalIndex >= pendingApprovals.length - 1}
                      aria-label="Usulan berikutnya"
                      className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-border bg-card text-foreground hover:bg-muted disabled:opacity-45"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : null}

              <HITLCard
                key={activeCard.toolCallId}
                card={activeCard}
                onApprove={approveCard}
                onReject={rejectCard}
                disabled={!isOnline}
              />
            </div>
          ) : null}
        </div>

        {/* Panel Pratinjau Ucapan Live (saat Listening) atau Perintah Cepat (saat tidak Listening) */}
        {voiceState === 'listening' ? (
          <div className="shrink-0 border-t border-border bg-card px-4 pt-3 pb-2">
            <div
              role="status"
              aria-live="polite"
              aria-atomic="false"
              data-testid="live-voice-preview"
              className={cn(
                'rounded-xl border border-border p-3.5 transition-colors duration-150',
                hasLiveTranscript ? 'bg-brand-soft' : 'bg-muted',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-4 shrink-0 items-end gap-[2.5px]"
                  >
                    {meterBars.map((height, idx) => (
                      <span
                        key={idx}
                        style={{ height: `${height}px` }}
                        className={cn(
                          'w-[3px] rounded-full transition-[height] duration-100 ease-out motion-reduce:transition-none',
                          hasLiveTranscript ? 'bg-brand dark:bg-[#FF7338]' : 'bg-destructive',
                        )}
                      />
                    ))}
                  </span>
                  <span
                    className={cn(
                      'truncate text-caption font-semibold',
                      hasLiveTranscript
                        ? 'text-brand-soft-foreground'
                        : hasDetectedSpeech
                          ? 'text-status-critical-fg'
                          : 'text-foreground',
                    )}
                  >
                    {hasLiveTranscript
                      ? 'Terekam'
                      : hasDetectedSpeech
                        ? 'Suara masuk'
                        : 'Mikrofon aktif'}
                  </span>
                  <span aria-hidden="true" className="text-caption text-muted-foreground">
                    ·
                  </span>
                  <span className="font-mono-code shrink-0 text-caption text-muted-foreground tabular-nums">
                    {formatTimer(listeningSeconds)}
                  </span>
                </div>
              </div>

              <div ref={previewScrollRef} className="mt-2 max-h-28 overflow-y-auto pr-0.5">
                {hasLiveTranscript ? (
                  <p className="break-words text-body leading-6 text-foreground">
                    {liveTranscriptFinal ? <span>{liveTranscriptFinal}</span> : null}
                    {liveTranscriptFinal && liveTranscriptInterim ? ' ' : null}
                    {liveTranscriptInterim ? (
                      <span className="text-muted-foreground">{liveTranscriptInterim}</span>
                    ) : !liveTranscriptFinal && interimTranscript ? (
                      <span>{interimTranscript}</span>
                    ) : null}
                    <span
                      aria-hidden="true"
                      className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[2px] rounded-full bg-brand align-baseline animate-typewriter-cursor motion-reduce:animate-none"
                    />
                  </p>
                ) : (
                  <p className="text-body-sm text-muted-foreground">
                    {listeningHint ||
                      (isLivePreviewSupported
                        ? hasDetectedSpeech
                          ? 'Menangkap ucapan Anda...'
                          : 'Silakan bicara, kata yang terekam akan tampil di sini.'
                        : hasDetectedSpeech
                          ? 'Suara sedang direkam. Tekan tombol stop jika sudah selesai.'
                          : 'Silakan bicara. Tekan tombol stop saat selesai.')}
                  </p>
                )}
              </div>

              <p className="mt-2 text-caption text-muted-foreground">
                {hasLiveTranscript
                  ? 'Sudah pas? Tekan tombol stop di bawah untuk langsung kirim.'
                  : isAutoStopListening
                    ? 'Tekan tombol stop kapan saja untuk berhenti dan kirim.'
                    : 'Tekan tombol stop saat selesai berbicara.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="shrink-0 border-t border-border bg-card px-4 pt-3 pb-2">
            <p className="mb-2 text-caption font-semibold text-muted-foreground">
              Perintah cepat (simulasi suara)
            </p>
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {DEMO_QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={!isOnline || voiceState === 'processing'}
                  onClick={() => simulateVoiceCommand(prompt)}
                  className={cn(
                    'inline-flex min-h-12 shrink-0 items-center rounded-full border border-border bg-card px-3.5 py-2 text-label text-foreground',
                    'transition-colors duration-150 hover:bg-muted active:bg-muted',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    'disabled:pointer-events-none disabled:opacity-45',
                  )}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Footer Sticky: Input Teks Cadangan + Mic/Stop 56x56px */}
        <div className="shrink-0 border-t border-border bg-card px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] md:pb-4">
          {!isOnline ? (
            <p className="mb-2 text-body-sm text-muted-foreground">
              Sedang offline. Notara bisa dipakai lagi setelah tersambung.
            </p>
          ) : shouldHighlightTextFallback ? (
            <p className="mb-2 text-body-sm font-medium text-status-warning-fg">
              Suara kurang jelas. Silakan ketik perintah di sini.
            </p>
          ) : null}

          <form onSubmit={handleSubmitText} className="flex items-center gap-2">
            <Input
              ref={textInputRef}
              value={inputText}
              onChange={(e) => {
                const val = e.target.value;
                setInputText(val);
                if (val && voiceState === 'listening') {
                  cancelListening();
                }
                if (val && isHandsFreeActive) {
                  endHandsFreeSession();
                }
              }}
              placeholder={
                voiceState === 'listening' ? 'Atau ketik...' : 'Ketik perintah...'
              }
              disabled={!isOnline || voiceState === 'processing'}
              aria-label="Ketik perintah untuk Notara"
              className="min-w-0 flex-1"
            />

            {voiceState === 'listening' ? (
              <button
                type="button"
                onClick={cancelListening}
                aria-label="Batalkan rekaman suara"
                className="inline-flex h-12 shrink-0 items-center justify-center rounded-md border border-border bg-secondary px-3.5 text-label font-semibold text-foreground transition-colors duration-150 hover:bg-secondary-hover active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Batal
              </button>
            ) : null}

            {hasText && voiceState !== 'listening' ? (
              <button
                type="submit"
                disabled={!isOnline || voiceState === 'processing'}
                aria-label="Kirim perintah"
                className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand text-white [&_svg]:text-current shadow-[var(--shadow-fab)] transition-all duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
              >
                <SendHorizontal className="h-6 w-6" aria-hidden="true" />
              </button>
            ) : (
              <JarvisMicButton onClick={handleMicPress} />
            )}
          </form>
        </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default JarvisVoiceDrawer;
