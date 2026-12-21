import * as React from 'react';
import {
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
import { cn } from '@/lib/utils';

const VOICE_STATUS_UI = {
  idle: {
    label: 'Siap mendengar',
    dotClass: 'bg-muted-foreground',
  },
  listening: {
    label: 'Mendengarkan suara...',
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
    shouldHighlightTextFallback,
    messages,
    pendingApprovals,
    activeApprovalIndex,
    setActiveApprovalIndex,
    isMuted,
    isOnline,
    startListening,
    stopListening,
    stopSpeaking,
    toggleMute,
    sendTextCommand,
    simulateVoiceCommand,
    approveCard,
    rejectCard,
  } = useJarvis();

  const [inputText, setInputText] = React.useState('');
  const scrollAreaRef = React.useRef(null);
  const textInputRef = React.useRef(null);

  const statusMeta = VOICE_STATUS_UI[voiceState] || VOICE_STATUS_UI.idle;
  const mascotVariant = voiceState === 'processing' ? 'loading' : voiceState || 'idle';
  const activeCard =
    pendingApprovals.length > 0
      ? pendingApprovals[Math.min(activeApprovalIndex, pendingApprovals.length - 1)]
      : null;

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
    messages.length,
    pendingApprovals.length,
    activeCard?.toolCallId,
    activeApprovalIndex,
    interimTranscript,
  ]);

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
              {voiceState === 'listening' && listeningSeconds > 0 ? (
                <span className="font-mono-code text-caption text-muted-foreground tabular-nums">
                  {formatTimer(listeningSeconds)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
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

        {/* Area Konten Percakapan + Kartu HITL */}
        <div
          ref={scrollAreaRef}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-background px-4 py-4"
        >
          {messages.length === 0 && !activeCard && !interimTranscript ? (
            <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
              <JarvisMascot variant={mascotVariant} size="sm" showBackdrop className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-card text-foreground">Mau catat apa sekarang?</p>
                <p className="mt-1 text-body-sm text-muted-foreground">
                  {listeningHint ||
                    'Tekan tombol mikrofon lalu bicara, atau pilih perintah cepat di bawah untuk simulasi.'}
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

          {/* Transkrip Sementara saat Listening */}
          {voiceState === 'listening' ? (
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-xl bg-brand-soft px-3.5 py-2.5 text-body text-muted-foreground">
                {interimTranscript || listeningHint || 'Mendengarkan suara...'}
              </div>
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

        {/* Quick Prompt & Simulasi Demo */}
        <div className="shrink-0 border-t border-border bg-card px-4 pt-3 pb-2">
          <p className="mb-2 text-caption font-semibold text-muted-foreground">
            Perintah cepat (simulasi suara)
          </p>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {DEMO_QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={!isOnline || voiceState === 'processing' || voiceState === 'listening'}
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

        {/* Footer Sticky: Input Teks Cadangan + Mic 56x56px */}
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
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ketik perintah..."
              disabled={!isOnline || voiceState === 'processing'}
              aria-label="Ketik perintah untuk Notara"
              className="flex-1"
            />

            {hasText ? (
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
