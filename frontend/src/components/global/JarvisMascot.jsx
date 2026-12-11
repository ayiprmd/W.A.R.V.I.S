import * as React from 'react';
import { cn } from '@/lib/utils';

const SIZE_CLASSES = {
  xs: 'h-8 w-8',
  sm: 'h-11 w-11',
  md: 'h-16 w-16',
  lg: 'h-[88px] w-[88px]',
  xl: 'h-28 w-28',
};

const BACKDROP_PADDING = {
  xs: 'rounded-xl p-0.5',
  sm: 'rounded-2xl p-1',
  md: 'rounded-2xl p-1.5',
  lg: 'rounded-2xl p-2',
  xl: 'rounded-2xl p-2.5',
};

/**
 * Maskot Bebek 2D Vector Minimalis W.A.R.V.I.S (Swiss Modernist / Flat Solid).
 * Hanya memakai palet terkunci DESIGN.md (#202022, #FFFFFF, #F2EFE9, #F55814, #D9480A, #FFF1EB, #E5E2DC).
 *
 * Props:
 * - variant: 'idle' | 'listening' | 'loading' | 'speaking' | 'happy'
 * - size: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
 * - showBackdrop: boolean (wadah #FFF1EB dengan border 1px solid #E5E2DC)
 * - label: string opsional untuk pembaca layar (default dekoratif aria-hidden)
 */
export function JarvisMascot({
  variant = 'idle',
  size = 'md',
  showBackdrop = false,
  label,
  className,
  ...props
}) {
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  const backdropClass = BACKDROP_PADDING[size] || BACKDROP_PADDING.md;

  const isIdle = variant === 'idle';
  const isListening = variant === 'listening';
  const isLoading = variant === 'loading';
  const isSpeaking = variant === 'speaking';
  const isHappy = variant === 'happy';

  const bodyMotionClass = isIdle
    ? 'mascot-float'
    : isHappy
      ? 'mascot-float-happy'
      : undefined;

  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center',
        showBackdrop && 'border border-border bg-brand-soft',
        showBackdrop && backdropClass,
        sizeClass,
        className,
      )}
      {...props}
    >
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full"
      >
        {/* 3 Titik Berpikir Geometris (Khusus Variant Loading) */}
        {isLoading ? (
          <g>
            <circle cx="46" cy="7.5" r="3" fill="#202022" className="mascot-dot-1" />
            <circle cx="56" cy="7.5" r="3" fill="#F55814" className="mascot-dot-2" />
            <circle cx="66" cy="7.5" r="3" fill="#202022" className="mascot-dot-3" />
          </g>
        ) : null}

        {/* Grup Tubuh & Kepala Bebek */}
        <g className={bodyMotionClass}>
          {/* Badan Membulat Ringkas + Ekor Geometris */}
          <path
            d="M 41 64 C 36 72 27 72 21 68 C 17 70 17 78 22 88 C 28 98 40 103 55 103 C 71 103 82 96 84 84 C 85 75 80 67 71 64 Z"
            fill="#FFFFFF"
            stroke="#202022"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Sayap Geometris Minimalis (#F2EFE9) */}
          <path
            d="M 41 78 H 58 C 65 78 69 83 67 89 C 65 94 57 96 47 95 C 39 94 36 88 38 82 C 38.8 79.6 39.8 78 41 78 Z"
            fill="#F2EFE9"
            stroke="#202022"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Grup Kepala + Jambul 2 Lekukan + Paruh + Mata + Earpiece */}
          <g className={isLoading ? 'mascot-head-loading' : undefined}>
            {/* Kepala Bulat Presisi + Jambul 2 Lekukan Halus */}
            <path
              d="M 46 25.3 C 46 16 54 13 56 20 C 59 15 65 17 64.5 24.6 A 23 23 0 1 1 46 25.3 Z"
              fill="#FFFFFF"
              stroke="#202022"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Paruh Bebek Signal Orange (#F55814 & #D9480A) */}
            {isSpeaking ? (
              <g>
                {/* Rongga Mulut Terbuka Ringkas saat Berbicara */}
                <path d="M 74 49 L 94 51.5 L 87 57.5 L 74.5 55 Z" fill="#202022" />

                {/* Paruh Bawah Bergerak Berirama */}
                <g className="mascot-bill-speak">
                  <path
                    d="M 75 51.5 L 95 52 C 96 55.5 93 58 88 58.5 C 82 59 77 57.5 74.5 55 Z"
                    fill="#D9480A"
                    stroke="#202022"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>

                {/* Paruh Atas */}
                <path
                  d="M 74 44 C 82 42 95 43 99 48 C 100 50 98.5 52 95 52 L 75 51.5 C 73 49 73 46 74 44 Z"
                  fill="#F55814"
                  stroke="#202022"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            ) : (
              <g>
                {/* Isi Paruh Utama (#F55814) & Bibir Bawah (#D9480A) di bawah stroke agar outline 3.5px utuh */}
                <path
                  d="M 74 44 C 82 42 95 43 99 48 C 101 51 99 56 94 58 C 87 60 79 59 74 56 C 72 52 72 47 74 44 Z"
                  fill="#F55814"
                />
                <path
                  d="M 74 51.5 C 82 53.5 90 53 98.5 50.5 C 99.5 53.5 97.5 56.5 94 58 C 87 60 79 59 74 56 Z"
                  fill="#D9480A"
                />
                {/* Garis Senyum & Outline Paruh Tegas (#202022) */}
                <path
                  d="M 75 51.5 C 82 53.5 90 53 97 51"
                  stroke="#202022"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M 74 44 C 82 42 95 43 99 48 C 101 51 99 56 94 58 C 87 60 79 59 74 56 C 72 52 72 47 74 44 Z"
                  stroke="#202022"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            )}

            {/* Mata Ekspresif (#202022) */}
            {isHappy ? (
              <path
                d="M 59 41.5 Q 64.5 34.5 70 41.5"
                stroke="#202022"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : (
              <g className={isIdle ? 'mascot-eye-blink' : undefined}>
                <circle cx="64.5" cy="40" r="3.8" fill="#202022" />
              </g>
            )}

            {/* Earpiece Mic Bulat Kecil Identitas Asisten Suara Warung Jarvis */}
            <g>
              <circle cx="44" cy="48" r="6" fill="#202022" />
              <circle cx="44" cy="48" r="2" fill="#FFFFFF" />
              <path
                d="M 46.5 53 C 50 58 56 59.5 62 58.5"
                stroke="#202022"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <circle
                cx="64"
                cy="58"
                r="3.2"
                fill="#F55814"
                stroke="#202022"
                strokeWidth="2"
              />
            </g>
          </g>
        </g>

        {/* Gelombang Suara Geometris saat Listening */}
        {isListening ? (
          <g>
            <path
              d="M 104 43 A 9 9 0 0 1 104 56"
              stroke="#F55814"
              strokeWidth="3.2"
              strokeLinecap="round"
              className="mascot-wave-listen-1"
            />
            <path
              d="M 110 38 A 15 15 0 0 1 110 61"
              stroke="#F55814"
              strokeWidth="3.2"
              strokeLinecap="round"
              className="mascot-wave-listen-2"
            />
          </g>
        ) : null}

        {/* Gelombang Suara Berirama Cepat saat Speaking */}
        {isSpeaking ? (
          <g>
            <path
              d="M 104 44 A 8 8 0 0 1 104 55"
              stroke="#F55814"
              strokeWidth="3.2"
              strokeLinecap="round"
              className="mascot-wave-speak-1"
            />
            <path
              d="M 110 39 A 14 14 0 0 1 110 60"
              stroke="#F55814"
              strokeWidth="3.2"
              strokeLinecap="round"
              className="mascot-wave-speak-2"
            />
          </g>
        ) : null}
      </svg>
    </span>
  );
}

/**
 * Komponen Loader Pendamping dengan Maskot Bebek W.A.R.V.I.S state loading.
 * Menggantikan spinner polos pada inisialisasi sesi, muat halaman, dan persiapan mode demo.
 */
export function JarvisLoader({
  label = 'Memuat data warung...',
  size = 'md',
  className,
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-3 px-4 text-center text-foreground',
        className,
      )}
    >
      <JarvisMascot variant="loading" size={size} showBackdrop />
      {label ? <p className="text-body-sm font-medium text-muted-foreground">{label}</p> : null}
    </div>
  );
}

export default JarvisMascot;
