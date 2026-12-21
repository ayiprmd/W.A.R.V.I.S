import * as React from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Delete, Loader2, Lock, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { cn, formatTimeWIB } from '@/lib/utils';

const PIN_LENGTH = 6;
const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'backspace'];

/**
 * Modal / Bottom Sheet verifikasi PIN 6 digit (DESIGN.md §5.6):
 * - Mobile: Bottom Sheet setinggi konten (z-60)
 * - Desktop: Centered Dialog 400px (z-60)
 * - 6 kotak indikator JetBrains Mono (tabular-nums)
 * - Keypad 3x4 besar (min 56px) + dukungan ketik keyboard fisik
 * - Validasi melalui AuthContext.verifyPin(pin)
 */
export function PinModal6Digit({
  open,
  onOpenChange,
  title = 'Masukkan PIN',
  contextLabel = 'Verifikasi keamanan untuk menjalankan tindakan ini.',
  onSuccess,
  onCancel,
}) {
  if (!open || typeof document === 'undefined') return null;

  return (
    <PinModalBody
      onOpenChange={onOpenChange}
      title={title}
      contextLabel={contextLabel}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

function PinModalBody({
  onOpenChange,
  title,
  contextLabel,
  onSuccess,
  onCancel,
}) {
  const { isDemo, isPinLocked, pinLockUntil, verifyPin } = useAuth();
  const navigate = useNavigate();
  const [digits, setDigits] = React.useState('');
  const [errorMessage, setErrorMessage] = React.useState('');
  const [isVerifying, setIsVerifying] = React.useState(false);
  const digitsRef = React.useRef('');
  const isSubmittingRef = React.useRef(false);

  const resetDigits = React.useCallback(() => {
    digitsRef.current = '';
    setDigits('');
  }, []);

  const handleClose = React.useCallback(() => {
    if (isSubmittingRef.current || isVerifying) return;
    resetDigits();
    setErrorMessage('');
    onCancel?.();
    onOpenChange?.(false);
  }, [isVerifying, onCancel, onOpenChange, resetDigits]);

  const submitPin = React.useCallback(
    async (fullPin) => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setIsVerifying(true);
      setErrorMessage('');

      try {
        try {
          await verifyPin(fullPin);
        } catch (err) {
          resetDigits();
          setErrorMessage(err?.message || 'PIN tidak sesuai. Silakan coba lagi.');
          return;
        }

        try {
          if (onSuccess) {
            await onSuccess(fullPin);
          }
          resetDigits();
          onOpenChange?.(false);
        } catch (err) {
          resetDigits();
          if (err?.status === 403 || err?.status === 429) {
            setErrorMessage(err?.message || 'PIN tidak sesuai. Silakan coba lagi.');
          } else {
            // Error non-PIN (mis. 409 konflik domain / jaringan) ditangani oleh komponen pemanggil
            onOpenChange?.(false);
          }
        }
      } finally {
        isSubmittingRef.current = false;
        setIsVerifying(false);
      }
    },
    [onOpenChange, onSuccess, resetDigits, verifyPin],
  );

  const appendDigit = React.useCallback(
    (num) => {
      if (isSubmittingRef.current || isVerifying || isPinLocked) return;
      const prev = digitsRef.current;
      if (prev.length >= PIN_LENGTH) return;
      const next = `${prev}${num}`;
      digitsRef.current = next;
      setErrorMessage('');
      setDigits(next);
      if (next.length === PIN_LENGTH) {
        submitPin(next);
      }
    },
    [isPinLocked, isVerifying, submitPin],
  );

  const removeLastDigit = React.useCallback(() => {
    if (isSubmittingRef.current || isVerifying || isPinLocked) return;
    setErrorMessage('');
    const next = digitsRef.current.slice(0, -1);
    digitsRef.current = next;
    setDigits(next);
  }, [isPinLocked, isVerifying]);

  // Kunci scroll body & dukungan keyboard fisik desktop saat modal terbuka
  React.useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!isSubmittingRef.current && digitsRef.current.length === PIN_LENGTH) {
          submitPin(digitsRef.current);
        }
        return;
      }
      if (event.key === 'Backspace') {
        event.preventDefault();
        removeLastDigit();
        return;
      }
      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        appendDigit(event.key);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [appendDigit, handleClose, removeLastDigit, submitPin]);

  const lockMessage =
    isPinLocked && pinLockUntil
      ? `PIN dikunci 5 menit. Coba lagi pukul ${formatTimeWIB(pinLockUntil)}.`
      : '';

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
    >
      {/* Overlay solid 40% tanpa blur */}
      <div
        className="fixed inset-0 bg-[#202022]/40 dark:bg-black/65 animate-fade-in"
        aria-hidden="true"
        onClick={handleClose}
      />

      <div
        className={cn(
          'relative z-10 w-full bg-card text-card-foreground shadow-[var(--shadow-sheet)]',
          'rounded-t-2xl border-t border-border animate-sheet-in',
          'md:max-w-[400px] md:rounded-xl md:border md:animate-fade-in',
          'px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:p-5',
        )}
      >
        {/* Drag handle mobile */}
        <div className="mb-2 flex justify-center md:hidden" aria-hidden="true">
          <div className="h-1 w-8 rounded-full bg-border" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-muted text-foreground">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 id="pin-modal-title" className="text-section text-foreground">
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isVerifying}
            aria-label="Tutup verifikasi PIN"
            className="-mr-2 inline-flex h-12 w-12 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Konteks aksi */}
        <p className="mt-1 text-body-sm text-muted-foreground">{contextLabel}</p>

        {/* 6 Kotak Indikator Digit (JetBrains Mono, tabular-nums) */}
        <div
          className="mt-5 flex items-center justify-center gap-2"
          aria-label={`PIN ${digits.length} dari ${PIN_LENGTH} digit terisi`}
        >
          {Array.from({ length: PIN_LENGTH }).map((_, index) => {
            const isFilled = index < digits.length;
            const isActive = !isVerifying && !isPinLocked && index === digits.length;
            const hasError = Boolean(errorMessage);

            return (
              <div
                key={index}
                className={cn(
                  'flex h-[52px] w-11 items-center justify-center rounded-sm border bg-card font-mono text-xl font-semibold tabular-nums transition-shadow duration-150',
                  hasError
                    ? 'border-destructive ring-1 ring-destructive/40'
                    : isActive
                      ? 'border-foreground ring-2 ring-ring'
                      : 'border-border',
                )}
              >
                {isFilled ? (
                  <span
                    className="h-3 w-3 rounded-full bg-foreground"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="text-muted-foreground/35" aria-hidden="true">
                    ·
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Baris status / error tinggi tetap agar layout tidak melompat */}
        <div className="mt-3 flex min-h-6 items-center justify-center text-center">
          {isVerifying ? (
            <span className="inline-flex items-center gap-2 text-body-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Memeriksa PIN...
            </span>
          ) : lockMessage ? (
            <p role="alert" className="text-body-sm font-medium text-destructive">
              {lockMessage}
            </p>
          ) : errorMessage ? (
            <p role="alert" className="text-body-sm font-medium text-destructive">
              {errorMessage}
            </p>
          ) : (
            <span className="text-caption text-muted-foreground">
              Ketik 6 digit PIN menggunakan keypad atau keyboard.
            </span>
          )}
        </div>

        {/* Keypad Numerik 3x4 Ramah Jempol */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {KEYPAD_KEYS.map((key, index) => {
            if (key === '') {
              return <div key={`empty-${index}`} aria-hidden="true" />;
            }

            if (key === 'backspace') {
              return (
                <button
                  key="backspace"
                  type="button"
                  onClick={removeLastDigit}
                  disabled={isVerifying || isPinLocked || digits.length === 0}
                  aria-label="Hapus satu digit"
                  className={cn(
                    'flex min-h-14 items-center justify-center rounded-md border border-border bg-card text-foreground',
                    'transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97] active:bg-muted',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    'disabled:pointer-events-none disabled:opacity-45',
                  )}
                >
                  <Delete className="h-5 w-5" aria-hidden="true" />
                </button>
              );
            }

            return (
              <button
                key={key}
                type="button"
                onClick={() => appendDigit(key)}
                disabled={isVerifying || isPinLocked}
                aria-label={`Angka ${key}`}
                className={cn(
                  'flex min-h-14 items-center justify-center rounded-md border border-border bg-card',
                  'font-mono text-2xl font-semibold text-foreground tabular-nums',
                  'transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97] active:bg-muted',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  'disabled:pointer-events-none disabled:opacity-45',
                )}
              >
                {key}
              </button>
            );
          })}
        </div>

        {/* Catatan PIN demo atau bantuan */}
        <div className="mt-3 flex items-center justify-center">
          {isDemo ? (
            <p className="text-caption text-muted-foreground">
              PIN demo: <span className="font-mono-code font-semibold text-foreground">123456</span>
            </p>
          ) : (
            <button
              type="button"
              onClick={() => {
                handleClose();
                navigate('/pengaturan');
              }}
              className="inline-flex min-h-12 items-center px-3 text-label text-muted-foreground hover:text-foreground"
            >
              Lupa PIN? Atur ulang di Pengaturan
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default PinModal6Digit;
