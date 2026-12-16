import * as React from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger);

const LENIS_CLASSES = ['lenis', 'lenis-smooth', 'lenis-stopped', 'lenis-scrolling'];

function subscribeMediaQuery(mediaQuery, handler) {
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }
  mediaQuery.addListener(handler);
  return () => mediaQuery.removeListener(handler);
}

function cleanupScrollDom() {
  if (typeof document === 'undefined') return;
  for (const el of [document.documentElement, document.body]) {
    if (!el) continue;
    el.classList.remove(...LENIS_CLASSES);
    if (el.style.overflow) el.style.overflow = '';
    if (el.style.height) el.style.height = '';
  }
}

/**
 * Mengaktifkan Lenis smooth scroll khusus desktop (pointer: fine) ketika
 * prefers-reduced-motion tidak aktif, terhubung penuh ke GSAP ScrollTrigger.
 */
export function useLandingLenis() {
  const lenisRef = React.useRef(null);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const finePointerQuery = window.matchMedia('(pointer: fine)');
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    let updateLenis = null;
    let handleLenisScroll = null;

    const stopLenis = () => {
      if (updateLenis) {
        gsap.ticker.remove(updateLenis);
        updateLenis = null;
      }
      if (lenisRef.current) {
        if (handleLenisScroll) {
          lenisRef.current.off('scroll', handleLenisScroll);
          handleLenisScroll = null;
        }
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      gsap.ticker.lagSmoothing(500, 33);
      cleanupScrollDom();
    };

    const startLenis = () => {
      if (lenisRef.current) return;
      if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

      const lenis = new Lenis({
        lerp: 0.1,
        smoothWheel: true,
        autoRaf: false,
      });

      lenisRef.current = lenis;
      handleLenisScroll = () => ScrollTrigger.update();
      lenis.on('scroll', handleLenisScroll);

      updateLenis = (time) => {
        lenis.raf(time * 1000);
      };
      gsap.ticker.add(updateLenis);
      gsap.ticker.lagSmoothing(0);
    };

    const syncLenisMode = () => {
      if (finePointerQuery.matches && !reducedMotionQuery.matches) {
        startLenis();
      } else {
        stopLenis();
      }
    };

    syncLenisMode();

    const unsubPointer = subscribeMediaQuery(finePointerQuery, syncLenisMode);
    const unsubMotion = subscribeMediaQuery(reducedMotionQuery, syncLenisMode);

    return () => {
      unsubPointer();
      unsubMotion();
      stopLenis();
    };
  }, []);

  const scrollToTop = React.useCallback(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (lenisRef.current) {
      if (prefersReducedMotion) {
        lenisRef.current.scrollTo(0, { immediate: true });
      } else {
        lenisRef.current.scrollTo(0);
      }
      return;
    }

    if (typeof window === 'undefined') return;
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, []);

  const scrollToAnchor = React.useCallback((target, options = {}) => {
    const offset = options.offset ?? -96;
    const isTop = target === '#top' || target === 'top';
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isTop) {
      scrollToTop();
      return;
    }

    if (lenisRef.current && !prefersReducedMotion) {
      lenisRef.current.scrollTo(target, { offset });
      return;
    }

    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const selector = target.startsWith('#') ? target : `#${target}`;
    const el = document.querySelector(selector);
    if (!el) return;

    const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY + offset);
    window.scrollTo({
      top,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [scrollToTop]);

  return { scrollToAnchor, scrollToTop };
}

export default useLandingLenis;
