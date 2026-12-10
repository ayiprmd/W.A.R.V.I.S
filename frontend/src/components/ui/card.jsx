import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Seluruh card memakai permukaan #FFFFFF dan border netral seragam 1px solid #E5E2DC
 * tanpa garis tepi berwarna (DESIGN.md §2.2).
 */
const Card = React.forwardRef(
  ({ className, interactive = false, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'rounded-xl border border-border bg-card text-card-foreground',
          interactive &&
            'transition-[background-color,transform] duration-150 active:scale-[0.98] active:bg-muted hover:bg-muted/50',
          className,
        )}
        {...props}
      />
    );
  },
);
Card.displayName = 'Card';

const CardHeader = React.forwardRef(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('flex flex-col gap-1 p-4 pb-0', className)} {...props} />
));
CardHeader.displayName = 'CardHeader';

const CardTitle = React.forwardRef(({ className, ...props }, ref) => (
  <h3 ref={ref} className={cn('text-card text-foreground', className)} {...props} />
));
CardTitle.displayName = 'CardTitle';

const CardDescription = React.forwardRef(({ className, ...props }, ref) => (
  <p ref={ref} className={cn('text-body-sm text-muted-foreground', className)} {...props} />
));
CardDescription.displayName = 'CardDescription';

const CardContent = React.forwardRef(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('p-4', className)} {...props} />
));
CardContent.displayName = 'CardContent';

const CardFooter = React.forwardRef(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('flex items-center gap-2 p-4 pt-0', className)} {...props} />
));
CardFooter.displayName = 'CardFooter';

/**
 * Inset panel di dalam kartu sesuai DESIGN.md §5.5:
 * bg #F2EFE9, rounded-sm, padding 12px, tanpa border dan tanpa shadow.
 */
const CardInset = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('rounded-sm bg-muted p-3 text-body-sm text-foreground', className)}
    {...props}
  />
));
CardInset.displayName = 'CardInset';

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, CardInset };
