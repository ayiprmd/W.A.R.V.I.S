import * as React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/**
 * Badge pill status & HITL severity sesuai DESIGN.md §2.1D & §5.7:
 * Satu-satunya penanda warna status/risiko di dalam card (rounded-full, tanpa border).
 */
const badgeVariants = cva(
  'inline-flex min-h-[22px] items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption font-semibold leading-4 whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'bg-status-neutral-bg text-status-neutral-fg',
        low: 'bg-status-safe-bg text-status-safe-fg',
        safe: 'bg-status-safe-bg text-status-safe-fg',
        success: 'bg-status-safe-bg text-status-safe-fg',
        medium: 'bg-status-warning-bg text-status-warning-fg',
        warning: 'bg-status-warning-bg text-status-warning-fg',
        high: 'bg-status-critical-bg text-status-critical-fg',
        critical: 'bg-status-critical-bg text-status-critical-fg',
        danger: 'bg-status-critical-bg text-status-critical-fg',
        neutral: 'bg-status-neutral-bg text-status-neutral-fg',
        inactive: 'bg-status-neutral-bg text-status-neutral-fg',
        demo: 'bg-primary text-primary-foreground uppercase',
        selected: 'bg-brand-soft text-brand-soft-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

const DOT_COLOR_MAP = {
  low: 'bg-status-safe-fg',
  safe: 'bg-status-safe-fg',
  success: 'bg-status-safe-fg',
  medium: 'bg-status-warning-fg',
  warning: 'bg-status-warning-fg',
  high: 'bg-status-critical-fg',
  critical: 'bg-status-critical-fg',
  danger: 'bg-status-critical-fg',
  neutral: 'bg-status-neutral-fg',
  inactive: 'bg-status-neutral-fg',
};

const Badge = React.forwardRef(
  ({ className, variant = 'default', dot = false, children, ...props }, ref) => {
    const dotColor = DOT_COLOR_MAP[variant];

    return (
      <span
        ref={ref}
        className={cn(badgeVariants({ variant }), className)}
        {...props}
      >
        {dot && dotColor ? (
          <span
            className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotColor)}
            aria-hidden="true"
          />
        ) : null}
        {children}
      </span>
    );
  },
);

Badge.displayName = 'Badge';

export { Badge, badgeVariants };
