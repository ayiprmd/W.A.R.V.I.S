import * as React from 'react';
import { cva } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold',
    'transition-[background-color,color,border-color,transform,opacity] duration-150 ease-out',
    'active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 disabled:active:scale-100',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-hover',
        brand: 'bg-brand text-brand-foreground font-bold hover:bg-brand-hover active:bg-brand-hover',
        secondary:
          'border border-border bg-secondary text-secondary-foreground hover:bg-secondary-hover active:bg-secondary-hover',
        outline:
          'border border-border bg-card text-foreground hover:bg-muted active:bg-muted',
        ghost: 'bg-transparent text-foreground hover:bg-muted active:bg-muted',
        destructive:
          'bg-destructive text-destructive-foreground hover:bg-destructive-hover active:bg-destructive-hover',
        destructiveOutline:
          'border border-border bg-card text-danger hover:bg-muted active:bg-muted',
      },
      size: {
        default: 'min-h-12 px-4 py-3 text-body font-semibold rounded-md',
        sm: 'min-h-12 px-3 py-2 text-label rounded-sm',
        compact: 'min-h-10 px-3 py-2 text-label rounded-sm',
        icon: 'h-12 w-12 rounded-md p-0',
        fab: 'h-14 w-14 rounded-full p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

const Button = React.forwardRef(
  (
    {
      className,
      variant,
      size,
      loading = false,
      disabled = false,
      type = 'button',
      children,
      ...props
    },
    ref,
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : null}
        {children}
      </button>
    );
  },
);

Button.displayName = 'Button';

export { Button, buttonVariants };
