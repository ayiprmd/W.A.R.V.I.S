import * as React from 'react';
import { ArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Tombol bulat kembali ke atas yang muncul halus saat pengguna mencapai
 * bagian bawah halaman (CTA Penutup / Footer atau >= 75% tinggi scroll).
 */
export function BackToTopButton({
  targetRefs = [],
  onScrollToTop,
  scrollThreshold = 0.75,
}) {
  const [isTargetIntersecting, setIsTargetIntersecting] = React.useState(false);
  const [isPastScrollThreshold, setIsPastScrollThreshold] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver !== 'function') {
      return undefined;
    }

    const elements = targetRefs.map((ref) => ref?.current).filter(Boolean);
    if (!elements.length) return undefined;

    const visibleElements = new Set();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visibleElements.add(entry.target);
          } else {
            visibleElements.delete(entry.target);
          }
        }
        setIsTargetIntersecting(visibleElements.size > 0);
      },
      { threshold: 0.05 },
    );

    for (const el of elements) {
      observer.observe(el);
    }

    return () => {
      observer.disconnect();
    };
  }, [targetRefs]);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return undefined;
    }

    let rafId = 0;

    const evaluateScroll = () => {
      const root = document.documentElement;
      const maxScroll = Math.max(0, root.scrollHeight - window.innerHeight);
      const passed = maxScroll > 0 && window.scrollY / maxScroll >= scrollThreshold;
      setIsPastScrollThreshold(passed);
    };

    const scheduleEvaluate = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        evaluateScroll();
      });
    };

    evaluateScroll();
    window.addEventListener('scroll', scheduleEvaluate, { passive: true });
    window.addEventListener('resize', scheduleEvaluate, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleEvaluate);
      window.removeEventListener('resize', scheduleEvaluate);
    };
  }, [scrollThreshold]);

  const isVisible = isTargetIntersecting || isPastScrollThreshold;

  const handleClick = () => {
    if (typeof onScrollToTop === 'function') {
      onScrollToTop();
      return;
    }

    if (typeof window === 'undefined') return;
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Kembali ke atas"
      title="Kembali ke atas"
      aria-hidden={!isVisible}
      tabIndex={isVisible ? 0 : -1}
      className={cn(
        'fixed right-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-40 flex h-11 w-11 items-center justify-center rounded-full bg-[#202022] text-[#FFFFFF] shadow-[0_10px_24px_rgba(32,32,34,0.18)] transition-[opacity,transform,background-color,color] duration-200 ease-out hover:bg-[#F55814] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 motion-reduce:transition-none dark:bg-[#F5F4F0] dark:text-[#141415] dark:shadow-[0_10px_24px_rgba(0,0,0,0.45)] dark:hover:bg-[#F55814] dark:hover:text-white dark:focus-visible:ring-[#F5F4F0] sm:right-6 sm:bottom-6',
        isVisible
          ? 'pointer-events-auto translate-y-0 opacity-100'
          : 'pointer-events-none translate-y-3 opacity-0',
      )}
    >
      <ArrowUp className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}

export default BackToTopButton;
