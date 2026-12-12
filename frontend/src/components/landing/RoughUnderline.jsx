import * as React from 'react';
import { cn } from '@/lib/utils';

export function RoughUnderline({ children, variant = 'underline', className = '' }) {
  if (variant === 'highlight') {
    return (
      <span className={cn('relative inline-block', className)}>
        <span
          aria-hidden="true"
          className="rough-highlight-bar pointer-events-none absolute inset-x-[-4px] bottom-0.5 h-[0.58em] -rotate-[0.6deg] rounded-[6px] bg-[#FFE2D2]"
        />
        <span className="relative z-10">{children}</span>
      </span>
    );
  }

  return (
    <span className={cn('relative inline-block whitespace-nowrap', className)}>
      {children}
      <svg
        aria-hidden="true"
        viewBox="0 0 220 20"
        fill="none"
        preserveAspectRatio="none"
        className="pointer-events-none absolute -bottom-2 left-0 h-[14px] w-full overflow-visible"
      >
        <path
          d="M 3 10.5 Q 58 4.2, 114 8.2 T 217 6.5"
          pathLength={300}
          style={{ '--rough-len': 300 }}
          stroke="#F55814"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="rough-stroke-1"
        />
        <path
          d="M 8 15.8 Q 66 11.4, 128 14.4 T 212 12.6"
          pathLength={300}
          style={{ '--rough-len': 300 }}
          stroke="#F55814"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="rough-stroke-2"
        />
      </svg>
    </span>
  );
}

export default RoughUnderline;
