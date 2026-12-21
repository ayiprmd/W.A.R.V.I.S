import * as React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';

const SIZE_CLASSES = {
  sm: 'h-9 w-9',
  md: 'h-10 w-10',
};

/**
 * Tombol toggle Light/Dark Mode reusable untuk Landing Page, Autentikasi, dan AppShell.
 * Menampilkan ikon Moon saat Light Mode dan ikon Sun saat Dark Mode.
 */
export function ThemeToggle({
  size = 'md',
  showLabel = false,
  className,
  onToggle,
  ...props
}) {
  const { isDark, toggleTheme } = useTheme();

  const labelText = isDark ? 'Mode Terang' : 'Mode Gelap';
  const ariaLabel = isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap';

  const handleClick = (event) => {
    toggleTheme();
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
          'inline-flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2 text-label font-medium text-[#202022] transition-colors duration-200 hover:bg-[#202022] hover:text-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#F5F4F0] dark:hover:bg-[#F5F4F0] dark:hover:text-[#141415]',
          className,
        )}
        {...props}
      >
        <span className="inline-flex min-w-0 items-center gap-2.5">
          {isDark ? (
            <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">{labelText}</span>
        </span>
        <span className="text-caption opacity-70">{isDark ? 'Gelap' : 'Terang'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border border-[#E5E2DC] bg-[#FFFFFF] text-[#202022] transition-colors duration-200 hover:bg-[#202022] hover:text-[#FFFFFF] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#F5F4F0] dark:hover:bg-[#F5F4F0] dark:hover:text-[#141415]',
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        className,
      )}
      {...props}
    >
      {isDark ? (
        <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
      ) : (
        <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
      )}
    </button>
  );
}

export default ThemeToggle;
