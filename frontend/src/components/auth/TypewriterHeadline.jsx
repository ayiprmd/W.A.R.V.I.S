import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Judul Typewriter dengan tipografi Satoshi dan kursor garis vertikal berkedip halus.
 * Pembungkus luar wajib menentukan min-h tetap agar tidak memicu layout shift.
 */
export function TypewriterHeadline({
  text,
  fullText,
  prefersReducedMotion = false,
  className = '',
  cursorClassName = 'bg-[#F55814]',
}) {
  return (
    <p className={cn('font-heading font-medium tracking-[-0.025em]', className, 'leading-[1.18]')}>
      <span className="sr-only">{fullText}</span>
      <span aria-hidden="true">
        {text}
        {!prefersReducedMotion ? (
          <span
            className={cn(
              'animate-typewriter-cursor ml-0.5 inline-block h-[0.9em] w-[2px] -translate-y-[0.04em] rounded-full align-middle',
              cursorClassName,
            )}
          />
        ) : null}
      </span>
    </p>
  );
}

export default TypewriterHeadline;
