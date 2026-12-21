import * as React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';

const SIZE_CLASSES = {
  sm: 'h-9 w-9',
  md: 'h-10 w-10',
};

function ThemeIconMorph({ isDark, iconClassName }) {
  return (
    <span className={cn('relative inline-flex shrink-0 items-center justify-center', iconClassName)}>
      <Sun
        className={cn(
          'absolute inset-0 h-full w-full transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none',
          isDark ? 'scale-100 rotate-0 opacity-100' : 'scale-0 rotate-90 opacity-0',
        )}
        aria-hidden="true"
      />
      <Moon
        className={cn(
          'absolute inset-0 h-full w-full transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none',
          isDark ? 'scale-0 -rotate-90 opacity-0' : 'scale-100 rotate-0 opacity-100',
        )}
        aria-hidden="true"
      />
    </span>
  );
}

/**
 * Tombol toggle Light/Dark Mode reusable untuk Landing Page, Autentikasi, dan AppShell.
 * Dilengkapi motion bubble melingkar (View Transitions API dari pusat tombol),
 * efek pop gelembung + ripple cincin pada tombol, serta morph rotasi ikon Moon/Sun.
 */
export function ThemeToggle({
  size = 'md',
  showLabel = false,
  className,
  onToggle,
  ...props
}) {
  const { isDark, toggleTheme } = useTheme();
  const [bubblePulse, setBubblePulse] = React.useState({ id: 0, reverse: false });
  const [isPopping, setIsPopping] = React.useState(false);
  const popRafRef = React.useRef(0);

  React.useEffect(
    () => () => {
      if (popRafRef.current) {
        window.cancelAnimationFrame(popRafRef.current);
      }
    },
    [],
  );

  const labelText = isDark ? 'Mode Terang' : 'Mode Gelap';
  const ariaLabel = isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap';

  const triggerBubbleMotion = (reverse) => {
    setBubblePulse((prev) => ({ id: prev.id + 1, reverse }));
    setIsPopping(false);
    if (popRafRef.current) {
      window.cancelAnimationFrame(popRafRef.current);
    }
    popRafRef.current = window.requestAnimationFrame(() => {
      popRafRef.current = 0;
      setIsPopping(true);
    });
  };

  const handleClick = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const origin = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };

    triggerBubbleMotion(isDark);
    toggleTheme(origin);
    onToggle?.(event);
  };

  if (showLabel) {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label={ariaLabel}
        title={ariaLabel}
        className={cn(
          'relative inline-flex min-h-11 w-full items-center justify-between gap-3 overflow-hidden rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2 text-label font-medium text-[#202022] transition-colors duration-200 hover:bg-[#202022] hover:text-[#FFFFFF] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#F5F4F0] dark:hover:bg-[#F5F4F0] dark:hover:text-[#141415]',
          className,
        )}
        {...props}
      >
        <span className="relative z-10 inline-flex min-w-0 items-center gap-2.5">
          <span
            onAnimationEnd={() => setIsPopping(false)}
            className={cn(
              'relative inline-flex items-center justify-center',
              isPopping && 'animate-theme-bubble-pop',
            )}
          >
            <ThemeIconMorph isDark={isDark} iconClassName="h-4 w-4" />
          </span>
          <span className="truncate">{labelText}</span>
        </span>
        <span className="relative z-10 text-caption opacity-70">
          {isDark ? 'Gelap' : 'Terang'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) {
          setIsPopping(false);
        }
      }}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full border border-[#E5E2DC] bg-[#FFFFFF] text-[#202022] transition-colors duration-200 hover:bg-[#202022] hover:text-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#F5F4F0] dark:hover:bg-[#F5F4F0] dark:hover:text-[#141415]',
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        isPopping && 'animate-theme-bubble-pop',
        className,
      )}
      {...props}
    >
      {bubblePulse.id > 0 ? (
        <span
          key={`ring-${bubblePulse.id}`}
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 rounded-full border-2 border-[#F55814]/55 dark:border-[#FF8A54]/60',
            bubblePulse.reverse
              ? 'animate-theme-bubble-ring-reverse'
              : 'animate-theme-bubble-ring',
          )}
        />
      ) : null}

      <ThemeIconMorph isDark={isDark} iconClassName="h-[18px] w-[18px]" />
    </button>
  );
}

export default ThemeToggle;
