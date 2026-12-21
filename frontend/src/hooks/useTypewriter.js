import * as React from 'react';

function subscribeReducedMotion(callback) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', callback);
    return () => mediaQuery.removeEventListener('change', callback);
  }
  mediaQuery.addListener(callback);
  return () => mediaQuery.removeListener(callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

function subscribePageVisibility(callback) {
  if (typeof document === 'undefined') {
    return () => {};
  }
  document.addEventListener('visibilitychange', callback);
  return () => document.removeEventListener('visibilitychange', callback);
}

function getPageHiddenSnapshot() {
  if (typeof document === 'undefined') return false;
  return Boolean(document.hidden);
}

function getPageHiddenServerSnapshot() {
  return false;
}

/**
 * Hook typewriter bersih dengan cleanup timeout penuh & dukungan prefers-reduced-motion.
 * - Mengetik karakter demi karakter (default 52ms/karakter)
 * - Berhenti sejenak saat satu kalimat lengkap (default 2000ms)
 * - Menghapus karakter lebih cepat (default 30ms/karakter) lalu lanjut kalimat berikutnya
 * - Jika prefers-reduced-motion aktif, kalimat pertama tampil statis tanpa animasi.
 */
export function useTypewriter(
  phrases,
  {
    typeSpeed = 52,
    deleteSpeed = 30,
    holdDuration = 2000,
    nextPhraseDelay = 280,
    paused = false,
  } = {},
) {
  const prefersReducedMotion = React.useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
  const isPageHidden = React.useSyncExternalStore(
    subscribePageVisibility,
    getPageHiddenSnapshot,
    getPageHiddenServerSnapshot,
  );

  const safePhrases = React.useMemo(
    () => (Array.isArray(phrases) && phrases.length > 0 ? phrases : ['']),
    [phrases],
  );

  const [phraseIndex, setPhraseIndex] = React.useState(0);
  const [charCount, setCharCount] = React.useState(() => (safePhrases[0]?.length ? 1 : 0));
  const [phase, setPhase] = React.useState('typing');

  const safeIndex = phraseIndex % safePhrases.length;
  const currentPhrase = safePhrases[safeIndex] ?? '';

  React.useEffect(() => {
    if (prefersReducedMotion || paused || isPageHidden || safePhrases.length === 0) {
      return undefined;
    }

    let timerId = 0;

    if (phase === 'typing') {
      if (charCount < currentPhrase.length) {
        timerId = window.setTimeout(() => {
          setCharCount((prev) => Math.min(prev + 1, currentPhrase.length));
        }, typeSpeed);
      } else if (safePhrases.length > 1) {
        timerId = window.setTimeout(() => {
          setPhase('deleting');
        }, holdDuration);
      }
    } else if (phase === 'deleting') {
      if (charCount > 0) {
        timerId = window.setTimeout(() => {
          setCharCount((prev) => Math.max(prev - 1, 0));
        }, deleteSpeed);
      } else {
        timerId = window.setTimeout(() => {
          setPhraseIndex((prev) => (prev + 1) % safePhrases.length);
          setPhase('typing');
        }, nextPhraseDelay);
      }
    }

    return () => {
      if (timerId) window.clearTimeout(timerId);
    };
  }, [
    prefersReducedMotion,
    paused,
    isPageHidden,
    safePhrases.length,
    currentPhrase.length,
    charCount,
    phase,
    typeSpeed,
    deleteSpeed,
    holdDuration,
    nextPhraseDelay,
  ]);

  if (prefersReducedMotion) {
    return {
      displayText: safePhrases[0] ?? '',
      fullText: safePhrases[0] ?? '',
      activeIndex: 0,
      isTyping: false,
      prefersReducedMotion: true,
    };
  }

  return {
    displayText: currentPhrase.slice(0, charCount),
    fullText: currentPhrase,
    activeIndex: safeIndex,
    isTyping: phase === 'typing' && charCount < currentPhrase.length,
    prefersReducedMotion: false,
  };
}

export default useTypewriter;
