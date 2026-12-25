import * as React from 'react';
import { cn } from '@/lib/utils';

const WORDMARK_LIGHT_SRC = '/brand/notara-wordmark-light.svg';
const WORDMARK_DARK_SRC = '/brand/notara-wordmark-dark.svg';
const MONOGRAM_SRC = '/brand/notara-monogram.svg';

/**
 * Wordmark resmi Notara dengan rasio aspek alami (tinggi tetap + w-auto).
 * Mendukung variant: 'auto' (sinkron Light/Dark), 'light', 'dark', dan 'white' (di atas latar oranye).
 */
export default function NotaraLogo({
  variant = 'auto',
  className = 'h-6 w-auto',
  alt = 'Notara',
}) {
  const baseClass = 'select-none shrink-0 object-contain';

  if (variant === 'light') {
    return (
      <img
        src={WORDMARK_LIGHT_SRC}
        alt={alt}
        draggable={false}
        className={cn(baseClass, className)}
      />
    );
  }

  if (variant === 'dark') {
    return (
      <img
        src={WORDMARK_DARK_SRC}
        alt={alt}
        draggable={false}
        className={cn(baseClass, className)}
      />
    );
  }

  if (variant === 'white') {
    return (
      <img
        src={WORDMARK_LIGHT_SRC}
        alt={alt}
        draggable={false}
        className={cn(baseClass, 'brightness-0 invert', className)}
      />
    );
  }

  return (
    <>
      <img
        src={WORDMARK_LIGHT_SRC}
        alt={alt}
        draggable={false}
        className={cn(baseClass, 'dark:hidden', className)}
      />
      <img
        src={WORDMARK_DARK_SRC}
        alt={alt}
        draggable={false}
        className={cn(baseClass, 'hidden dark:block', className)}
      />
    </>
  );
}

/**
 * Monogram "no" Notara untuk ruang sempit seperti sidebar ciut atau ikon ringkas.
 */
export function NotaraMonogram({ className = 'h-7 w-7', alt = 'Notara' }) {
  return (
    <img
      src={MONOGRAM_SRC}
      alt={alt}
      draggable={false}
      className={cn('select-none shrink-0 object-contain', className)}
    />
  );
}
