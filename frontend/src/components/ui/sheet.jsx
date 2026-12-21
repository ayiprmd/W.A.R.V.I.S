import * as React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const SheetContext = React.createContext({
  open: false,
  onOpenChange: () => {},
});

function Sheet({ open: controlledOpen, defaultOpen = false, onOpenChange, children }) {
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
    <SheetContext.Provider value={{ open, onOpenChange: handleOpenChange }}>
      {children}
    </SheetContext.Provider>
  );
}

const SheetTrigger = React.forwardRef(({ children, asChild = false, onClick, ...props }, ref) => {
  const { onOpenChange } = React.useContext(SheetContext);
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
SheetTrigger.displayName = 'SheetTrigger';

const SheetClose = React.forwardRef(({ children, asChild = false, onClick, ...props }, ref) => {
  const { onOpenChange } = React.useContext(SheetContext);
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
SheetClose.displayName = 'SheetClose';

/**
 * Responsive Sheet sesuai DESIGN.md §5.2 & §5.7:
 * - Mobile (< 768px): Bottom Sheet (rounded-t-2xl, handle 32x4, max-h 90dvh)
 * - Desktop (>= 768px): Right Sheet (lebar 420px / 480px, tinggi penuh)
 * - Overlay rgba(32, 32, 34, 0.40) TANPA blur.
 */
const SheetContent = React.forwardRef(
  (
    {
      className,
      children,
      side = 'responsive',
      desktopWidth = 'md:w-[480px]',
      showHandle = true,
      dismissible = true,
      zIndexClass = 'z-50',
      ariaLabel,
      ...props
    },
    ref,
  ) => {
    const { open, onOpenChange } = React.useContext(SheetContext);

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

    const positionClasses =
      side === 'bottom'
        ? 'inset-x-0 bottom-0 max-h-[90dvh] rounded-t-2xl border-t border-border animate-sheet-in'
        : side === 'right'
          ? cn(
              'inset-y-0 right-0 h-full w-full max-w-[480px] border-l border-border animate-sheet-right-in',
              desktopWidth,
            )
          : cn(
              'inset-x-0 bottom-0 max-h-[90dvh] rounded-t-2xl border-t border-border animate-sheet-in',
              'md:inset-x-auto md:inset-y-0 md:right-0 md:h-full md:max-h-none md:rounded-none md:border-t-0 md:border-l md:animate-sheet-right-in',
              desktopWidth,
            );

    return createPortal(
      <div className={cn('fixed inset-0', zIndexClass)}>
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
            'fixed z-10 flex flex-col bg-card text-card-foreground shadow-[var(--shadow-sheet)]',
            positionClasses,
            className,
          )}
          {...props}
        >
          {showHandle ? (
            <div className="flex justify-center pt-2 pb-1 md:hidden" aria-hidden="true">
              <div className="h-1 w-8 rounded-full bg-border" />
            </div>
          ) : null}
          {children}
        </div>
      </div>,
      document.body,
    );
  },
);
SheetContent.displayName = 'SheetContent';

const SheetHeader = ({ className, showClose = true, dismissible = true, children, ...props }) => {
  const { onOpenChange } = React.useContext(SheetContext);

  return (
    <div
      className={cn(
        'flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2',
        className,
      )}
      {...props}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {showClose && dismissible ? (
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Tutup panel"
          className="-mr-2 inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
};
SheetHeader.displayName = 'SheetHeader';

const SheetTitle = React.forwardRef(({ className, ...props }, ref) => (
  <h2 ref={ref} className={cn('truncate text-section text-foreground', className)} {...props} />
));
SheetTitle.displayName = 'SheetTitle';

const SheetDescription = React.forwardRef(({ className, ...props }, ref) => (
  <p ref={ref} className={cn('text-body-sm text-muted-foreground', className)} {...props} />
));
SheetDescription.displayName = 'SheetDescription';

const SheetBody = ({ className, ...props }) => (
  <div className={cn('flex-1 overflow-y-auto px-4 py-4', className)} {...props} />
);
SheetBody.displayName = 'SheetBody';

/**
 * Sticky footer di bawah sheet sesuai DESIGN.md §1.4 & §4.5 (thumb-zone + safe-area).
 */
const SheetFooter = ({ className, ...props }) => (
  <div
    className={cn(
      'shrink-0 border-t border-border bg-card px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]',
      className,
    )}
    {...props}
  />
);
SheetFooter.displayName = 'SheetFooter';

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetBody,
  SheetFooter,
};
