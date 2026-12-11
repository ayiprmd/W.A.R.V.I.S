import * as React from 'react';
import { cn } from '@/lib/utils';

function easeOutExpo(t) {
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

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

function formatCounterValue(
  rawValue,
  { decimals, formatCurrency, formatPercentage, prefix, suffix },
) {
  const numeric = Number.isFinite(rawValue) ? rawValue : 0;
  const safeNum = Object.is(numeric, -0) || Math.abs(numeric) < 1e-9 ? 0 : numeric;
  let formatted;

  if (formatCurrency) {
    const rounded = Math.round(safeNum) || 0;
    formatted =
      rounded < 0
        ? `-Rp ${Math.abs(rounded).toLocaleString('id-ID')}`
        : `Rp ${rounded.toLocaleString('id-ID')}`;
  } else if (formatPercentage) {
    formatted = `${safeNum.toLocaleString('id-ID', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}%`;
  } else if (decimals > 0) {
    formatted = safeNum.toLocaleString('id-ID', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  } else {
    formatted = (Math.round(safeNum) || 0).toLocaleString('id-ID');
  }

  return `${prefix}${formatted}${suffix}`;
}

export function AnimatedCounter({
  value = 0,
  duration = 900,
  prefix = '',
  suffix = '',
  decimals = 0,
  formatCurrency = false,
  formatPercentage = false,
  className = '',
}) {
  const numericValue = Number(value);
  const targetValue = Number.isFinite(numericValue) ? numericValue : 0;
  const safeDuration =
    Number.isFinite(Number(duration)) && Number(duration) > 0 ? Number(duration) : 900;
  const safeDecimals =
    Number.isInteger(decimals) && decimals > 0 ? Math.min(decimals, 6) : 0;

  const prefersReducedMotion = React.useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [animatedValue, setAnimatedValue] = React.useState(0);
  const currentValueRef = React.useRef(0);

  React.useEffect(() => {
    if (prefersReducedMotion) {
      return undefined;
    }

    const startValue = currentValueRef.current;
    const delta = targetValue - startValue;

    if (delta === 0) {
      return undefined;
    }

    let rafId = null;
    let startTime = null;
    let lastRendered = startValue;
    const precisionFactor = safeDecimals > 0 ? 10 ** safeDecimals : 1;

    const step = (timestamp) => {
      if (startTime === null) {
        startTime = timestamp;
      }

      const elapsed = timestamp - startTime;
      const progress = Math.min(1, Math.max(0, elapsed / safeDuration));
      const eased = easeOutExpo(progress);
      const rawCurrent = startValue + delta * eased;
      const nextValue =
        progress >= 1
          ? targetValue
          : safeDecimals === 0
            ? Math.round(rawCurrent)
            : Math.round(rawCurrent * precisionFactor) / precisionFactor;

      currentValueRef.current = nextValue;

      if (nextValue !== lastRendered) {
        lastRendered = nextValue;
        setAnimatedValue(nextValue);
      }

      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        rafId = null;
      }
    };

    rafId = window.requestAnimationFrame(step);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [prefersReducedMotion, targetValue, safeDuration, safeDecimals]);

  const visibleValue = prefersReducedMotion ? targetValue : animatedValue;
  const formattedText = formatCounterValue(visibleValue, {
    decimals: safeDecimals,
    formatCurrency,
    formatPercentage,
    prefix,
    suffix,
  });

  return (
    <span className={cn('font-mono tabular-nums', className)}>
      {formattedText}
    </span>
  );
}

export default AnimatedCounter;
