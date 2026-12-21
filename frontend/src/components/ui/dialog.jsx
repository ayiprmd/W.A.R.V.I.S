import * as React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const DialogContext = React.createContext({
  open: false,
  onOpenChange: () => {},
});

function Dialog({ open: controlledOpen, defaultOpen = false, onOpenChange, children }) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const handleOpenChange = React.useCallback(
    (nextOpen) => {
      if (!isControlled) setUncontrolledOpen(nextOpen);
      onOpenChange?.(nextOpen);
    },
    [isControlled, onOpenChange],
  );

  return (
    <DialogContext.Provider value={{ open, onOpenChange: handleOpenChange }}>
      {children}
    </DialogContext.Provider>
  );
}

const DialogTrigger = React.forwardRef(({ children, asChild = false, onClick, ...props }, ref) => {
  const { onOpenChange } = React.useContext(DialogContext);
  const handleClick = (e) => {
    onClick?.(e);
    onOpenChange(true);
  };

  if (asChild && React.isValidElement(children)) {
    return React.cloneElement(children, {
      ...props,
      ref,
      onClick: handleClick,
    });
  }

  return (
    <button ref={ref} type="button" onClick={handleClick} {...props}>
      {children}
    </button>
  );
});
DialogTrigger.displayName = 'DialogTrigger';

const DialogClose = React.forwardRef(({ children, asChild = false, onClick, ...props }, ref) => {
  const { onOpenChange } = React.useContext(DialogContext);
  const handleClick = (e) => {
    onClick?.(e);
    onOpenChange(false);
  };

  if (asChild && React.isValidElement(children)) {
    return React.cloneElement(children, {
      ...props,
      ref,
      onClick: handleClick,
    });
  }

  return (
    <button ref={ref} type="button" onClick={handleClick} {...props}>
      {children}
    </button>
  );
});
DialogClose.displayName = 'DialogClose';

const DialogContent = React.forwardRef(
  (
    {
      className,
      children,
      showClose = true,
      dismissible = true,
      ariaLabel,
      ...props
    },
    ref,
  ) => {
    const { open, onOpenChange } = React.useContext(DialogContext);

    React.useEffect(() => {
      if (!open) return undefined;
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const handleKeyDown = (e) => {
        if (e.key === 'Escape' && dismissible) {
          onOpenChange(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = previousOverflow;
        window.removeEventListener('keydown', handleKeyDown);
      };
    }, [open, dismissible, onOpenChange]);

    if (!open || typeof document === 'undefined') return null;

    return createPortal(
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
        {/* Overlay solid 40% tanpa backdrop-blur (DESIGN.md §4.4 & §7) */}
        <div
          className="fixed inset-0 bg-[#202022]/40 dark:bg-black/65 animate-fade-in"
          aria-hidden="true"
          onClick={() => {
            if (dismissible) onOpenChange(false);
          }}
        />
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          className={cn(
            'relative z-10 w-full max-w-[400px] rounded-lg border border-border bg-card p-4 text-card-foreground',
            'shadow-[var(--shadow-sheet)] animate-fade-in',
            className,
          )}
          {...props}
        >
          {showClose && dismissible ? (
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Tutup dialog"
              className="absolute top-2 right-2 inline-flex h-12 w-12 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}
          {children}
        </div>
      </div>,
      document.body,
    );
  },
);
DialogContent.displayName = 'DialogContent';

const DialogHeader = ({ className, ...props }) => (
  <div className={cn('flex flex-col gap-1 pr-10 text-left', className)} {...props} />
);
DialogHeader.displayName = 'DialogHeader';

const DialogTitle = React.forwardRef(({ className, ...props }, ref) => (
  <h2 ref={ref} className={cn('text-section text-foreground', className)} {...props} />
));
DialogTitle.displayName = 'DialogTitle';

const DialogDescription = React.forwardRef(({ className, ...props }, ref) => (
  <p ref={ref} className={cn('text-body-sm text-muted-foreground', className)} {...props} />
));
DialogDescription.displayName = 'DialogDescription';

const DialogFooter = ({ className, ...props }) => (
  <div
    className={cn('mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
    {...props}
  />
);
DialogFooter.displayName = 'DialogFooter';

export {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
};
