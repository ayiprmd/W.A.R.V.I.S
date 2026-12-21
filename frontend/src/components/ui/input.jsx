import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef(
  ({ className, type = 'text', error = false, ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        aria-invalid={error ? 'true' : undefined}
        className={cn(
          'flex min-h-12 w-full rounded-md border bg-card px-3 py-2 text-body text-foreground dark:bg-[#252528]',
          'placeholder:text-muted-foreground',
          'transition-[border-color,box-shadow] duration-150',
          'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring',
          'disabled:cursor-not-allowed disabled:opacity-45 disabled:bg-background',
          error
            ? 'border-[1.5px] border-danger focus-visible:border-danger focus-visible:ring-danger/30'
            : 'border-border',
          className,
        )}
        {...props}
      />
    );
  },
);

Input.displayName = 'Input';

const Textarea = React.forwardRef(({ className, error = false, ...props }, ref) => {
  return (
    <textarea
      ref={ref}
      aria-invalid={error ? 'true' : undefined}
      className={cn(
        'flex min-h-24 w-full rounded-md border bg-card px-3 py-3 text-body text-foreground dark:bg-[#252528]',
        'placeholder:text-muted-foreground',
        'transition-[border-color,box-shadow] duration-150',
        'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring',
        'disabled:cursor-not-allowed disabled:opacity-45 disabled:bg-background',
        error
          ? 'border-[1.5px] border-danger focus-visible:border-danger focus-visible:ring-danger/30'
          : 'border-border',
        className,
      )}
      {...props}
    />
  );
});

Textarea.displayName = 'Textarea';

const Label = React.forwardRef(({ className, ...props }, ref) => {
  return (
    <label
      ref={ref}
      className={cn(
        'block text-label text-foreground peer-disabled:cursor-not-allowed peer-disabled:opacity-45',
        className,
      )}
      {...props}
    />
  );
});

Label.displayName = 'Label';

export { Input, Textarea, Label };
