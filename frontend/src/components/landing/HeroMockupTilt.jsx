import * as React from 'react';
import { cn } from '@/lib/utils';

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

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

const DEFAULT_TILT = {
  rotateX: 0,
  rotateY: 0,
  shadowX: 0,
  shadowY: 24,
  isHovered: false,
};

/**
 * Penampil mockup iPhone dari shots.so dengan efek interaktif 3D Tilt halus khusus desktop.
 * Menggunakan CSS 3D Transform murni (perspective, rotateX, rotateY) dan nonaktif otomatis
 * ketika preferensi perangkat prefers-reduced-motion aktif.
 */
export function HeroMockupTilt({ className = '' }) {
  const prefersReducedMotion = React.useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [tilt, setTilt] = React.useState(DEFAULT_TILT);

  const handleMouseMove = (event) => {
    if (prefersReducedMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const relX = clamp((event.clientX - rect.left) / rect.width - 0.5, -0.5, 0.5);
    const relY = clamp((event.clientY - rect.top) / rect.height - 0.5, -0.5, 0.5);

    setTilt({
      rotateY: relX * 22,
      rotateX: -relY * 16,
      shadowX: Math.round(-relX * 28),
      shadowY: Math.round(24 - relY * 20),
      isHovered: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt(DEFAULT_TILT);
  };

  const isTilting = !prefersReducedMotion && tilt.isHovered;
  const transformValue = prefersReducedMotion
    ? 'none'
    : `rotateX(${tilt.rotateX.toFixed(2)}deg) rotateY(${tilt.rotateY.toFixed(2)}deg) scale(${tilt.isHovered ? 1.02 : 1})`;
  const filterValue = prefersReducedMotion
    ? 'drop-shadow(0px 24px 36px rgba(32, 32, 34, 0.18))'
    : `drop-shadow(${tilt.shadowX}px ${tilt.shadowY}px ${tilt.isHovered ? 40 : 36}px rgba(32, 32, 34, 0.18))`;

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ perspective: '1100px' }}
      className={cn(
        'relative inline-flex w-full max-w-[310px] items-center justify-center xl:max-w-[340px]',
        className,
      )}
    >
      <div
        className={cn(
          'w-full will-change-transform motion-reduce:transition-none',
          isTilting
            ? 'transition-[transform,filter] duration-150 ease-out'
            : 'transition-[transform,filter] duration-500 ease-out',
        )}
        style={{
          transformStyle: 'preserve-3d',
          transform: transformValue,
          filter: filterValue,
        }}
      >
        <img
          src="/mockups/hero-mockup.png"
          alt="Tampilan aplikasi mobile W.A.R.V.I.S di halaman Beranda"
          loading="eager"
          decoding="async"
          draggable={false}
          className="pointer-events-none h-auto w-full max-w-[310px] select-none object-contain xl:max-w-[340px]"
        />
      </div>
    </div>
  );
}

export default HeroMockupTilt;
