import * as React from 'react';
import { Loader2, Mic, Square, Volume2 } from 'lucide-react';
import { useJarvis } from '@/context/JarvisContext';
import { cn } from '@/lib/utils';

const STATE_CONFIG = {
  idle: {
    ariaLabel: 'Bicara ke Notara',
    buttonClass: 'bg-brand text-white hover:bg-brand-hover active:bg-brand-hover',
  },
  listening: {
    ariaLabel: 'Berhenti mendengarkan dan kirim',
    title: 'Tekan untuk berhenti dan kirim',
    buttonClass: 'bg-destructive text-white hover:bg-destructive-hover active:bg-destructive-hover',
  },
  processing: {
    ariaLabel: 'Notara sedang memproses',
    buttonClass: 'bg-[#202022] dark:bg-[#2E2E32] text-white cursor-wait',
  },
  speaking: {
    ariaLabel: 'Hentikan suara Notara',
    title: 'Hentikan suara Notara',
    buttonClass:
      'bg-[#202022] dark:bg-[#2E2E32] text-white ring-2 ring-brand ring-offset-2 ring-offset-card hover:bg-[#363639] dark:hover:bg-[#3A3A40]',
  },
};

/**
 * Tombol Mic Notara 56x56px dengan 4 state visual eksplisit (DESIGN.md §2.1C & §5.3):
 * - idle: #F55814 (hover/active #D9480A), ikon Mic putih (#FFFFFF)
 * - listening: #DC2626, ikon Stop (Square solid) putih (#FFFFFF) + ring berdenyut tenang tanpa glow
 * - processing: #202022, ikon Loader2 berputar tenang (#FFFFFF)
 * - speaking: #202022 + ring 2px #F55814, ikon Volume2 (#FFFFFF)
 * - Mode floatingPill bersarang di curved notch mobile tanpa ring-4 tambahan dan tanpa jeda klik
 */
export const JarvisMicButton = React.forwardRef(
  (
    {
      state: controlledState,
      onClick,
      showPendingBadge = false,
      elevatedRing = false,
      floatingPill = false,
      disabled = false,
      className,
      ...props
    },
    ref,
  ) => {
    const {
      voiceState: ctxState,
      pendingCount,
      wakeWordStatus,
      isOnline,
      openDrawer,
      stopListening,
      stopSpeaking,
      showToast,
    } = useJarvis();

    const voiceState = controlledState || ctxState || 'idle';
    const config = STATE_CONFIG[voiceState] || STATE_CONFIG.idle;
    const isProcessing = voiceState === 'processing';
    const isDisabled = disabled || isProcessing;
    const isWakeWordStandby = wakeWordStatus === 'listening' && voiceState === 'idle';
    const ariaLabel = isWakeWordStandby
      ? `${config.ariaLabel} (Mode siaga Hi Notara aktif)`
      : config.ariaLabel;
    const buttonTitle =
      config.title || (isWakeWordStandby ? 'Mode siaga "Hi Notara" aktif' : undefined);

    const handleClick = (event) => {
      if (!isOnline) {
        showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
        return;
      }
      if (isProcessing) return;

      if (onClick) {
        onClick(event);
        return;
      }

      if (voiceState === 'listening') {
        stopListening();
      } else if (voiceState === 'speaking') {
        stopSpeaking();
      } else {
        openDrawer();
      }
    };

    return (
      <div className="relative inline-flex shrink-0 items-center justify-center">
        {voiceState === 'listening' ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-destructive/40 animate-pulse motion-reduce:animate-none"
          />
        ) : null}

        <button
          ref={ref}
          type="button"
          onClick={handleClick}
          disabled={isDisabled}
          aria-label={ariaLabel}
          title={buttonTitle}
          data-voice-state={voiceState}
          aria-busy={isProcessing || undefined}
          aria-disabled={!isOnline || isDisabled || undefined}
          className={cn(
            'relative inline-flex h-14 w-14 touch-manipulation items-center justify-center rounded-full text-white [&_svg]:text-white',
            floatingPill && voiceState === 'idle'
              ? 'shadow-[0_6px_16px_rgba(245,88,20,0.28)]'
              : 'shadow-[var(--shadow-fab)]',
            'transition-[background-color,transform,opacity] duration-150 ease-out',
            floatingPill ? 'active:scale-95' : 'active:scale-[0.97]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            !isOnline && 'opacity-45',
            config.buttonClass,
            floatingPill && voiceState === 'speaking' && 'ring-offset-background',
            !floatingPill && elevatedRing && voiceState !== 'speaking' && 'ring-4 ring-card',
            className,
          )}
          {...props}
        >
          {voiceState === 'processing' ? (
            <Loader2
              className="h-6 w-6 text-white animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : voiceState === 'listening' ? (
            <Square
              className="h-5 w-5 fill-current text-white"
              strokeWidth={2}
              aria-hidden="true"
            />
          ) : voiceState === 'speaking' ? (
            <Volume2 className="h-6 w-6 text-white" aria-hidden="true" />
          ) : (
            <Mic className="h-6 w-6 text-white" aria-hidden="true" />
          )}
        </button>

        {showPendingBadge && pendingCount > 0 ? (
          <span
            aria-label={`${pendingCount} menunggu persetujuan`}
            className={cn(
              'pointer-events-none absolute -top-1 -right-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-status-warning-bg px-1 text-caption font-semibold text-status-warning-fg ring-2 tabular-nums',
              floatingPill ? 'ring-background' : 'ring-card',
            )}
          >
            {pendingCount > 9 ? '9+' : pendingCount}
          </span>
        ) : null}

        {isWakeWordStandby ? (
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute -right-0.5 -bottom-0.5 h-3.5 w-3.5 rounded-full bg-status-safe-fg ring-2',
              floatingPill ? 'ring-background' : 'ring-card',
            )}
          />
        ) : null}
      </div>
    );
  },
);

JarvisMicButton.displayName = 'JarvisMicButton';
export default JarvisMicButton;
