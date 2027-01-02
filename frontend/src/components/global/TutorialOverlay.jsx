import * as React from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Mic, X } from 'lucide-react';
import { useTutorial } from '@/context/TutorialContext';
import { useTheme } from '@/context/ThemeContext';
import { Button } from '@/components/ui/button';
import {
  computeFloatingCardPosition,
  computeSpotlightRect,
} from '@/lib/tutorialPosition';
import { cn } from '@/lib/utils';

const MOBILE_BREAKPOINT = 768;
const TARGET_WAIT_TIMEOUT_MS = 2200;

function isElementVisible(el) {
  if (!el || typeof window === 'undefined') return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    Number(style.opacity) === 0
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function findFirstVisibleTarget(selectors = []) {
  if (typeof document === 'undefined') return null;
  for (const selector of selectors) {
    if (!selector) continue;
    const candidates = document.querySelectorAll(selector);
    for (const candidate of candidates) {
      if (isElementVisible(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function isFixedPositionAncestor(el) {
  let node = el;
  while (node && node !== document.body && node !== document.documentElement) {
    const pos = window.getComputedStyle(node).position;
    if (pos === 'fixed' || pos === 'sticky') return true;
    node = node.parentElement;
  }
  return false;
}

function getViewportSize() {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 800, isMobile: false };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  return {
    width,
    height,
    isMobile: width < MOBILE_BREAKPOINT,
  };
}

function getElementBorderRadius(el, fallback = 16) {
  if (!el || typeof window === 'undefined') return fallback;
  const raw = window.getComputedStyle(el).borderRadius;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.round(parsed) + 4, 36);
}

/**
 * Overlay Spotlight & Floating Card untuk fitur "Tutorial Penggunaan".
 * - Backdrop gelap solid (tanpa blur) dengan SVG <mask> cutout berlekuk rapi
 * - Bingkai sorotan 2px solid Signal Orange (#F55814) tanpa efek neon glow
 * - Floating card responsif dengan indikator 1/N (tabular-nums), progress rail,
 *   contoh perintah AI opsional, pointer caret dinamis, dan navigasi keyboard.
 */
export function TutorialOverlay() {
  const {
    isActive,
    activeSession,
    activeSection,
    activeStep,
    nextSection,
    nextStep,
    prevStep,
    skipTutorial,
    continueToNextSection,
  } = useTutorial();
  const { isDark } = useTheme();

  const maskId = React.useId().replace(/:/g, '');
  const cardRef = React.useRef(null);
  const [viewport, setViewport] = React.useState(() => getViewportSize());
  const [measuredSpotlight, setMeasuredSpotlight] = React.useState({
    stepKey: '',
    rect: null,
  });
  const [cardSize, setCardSize] = React.useState({ width: 408, height: 248 });

  const stepKey =
    isActive && activeSection && activeStep
      ? `${activeSection.id}:${activeStep.id}`
      : '';

  const spotlightRect =
    stepKey && measuredSpotlight.stepKey === stepKey
      ? measuredSpotlight.rect
      : null;

  const measureCurrentTarget = React.useCallback(() => {
    const vp = getViewportSize();
    setViewport((prev) =>
      prev.width === vp.width && prev.height === vp.height ? prev : vp,
    );

    if (!activeStep || !stepKey) {
      return null;
    }

    const found = findFirstVisibleTarget(activeStep.targets);
    if (!found) {
      setMeasuredSpotlight({ stepKey, rect: null });
      return null;
    }

    const rect = found.getBoundingClientRect();
    const radius =
      activeStep.spotlightRadius ?? getElementBorderRadius(found, 16);
    const padding = activeStep.spotlightPadding ?? 8;
    const computed = computeSpotlightRect(rect, vp, { padding, radius });
    setMeasuredSpotlight({ stepKey, rect: computed });
    return found;
  }, [activeStep, stepKey]);

  // Temukan elemen target, auto-scroll halus jika perlu, dan pantau mutasi DOM sementara (skeleton -> konten)
  React.useEffect(() => {
    if (!isActive || !activeStep || !stepKey) {
      return undefined;
    }

    let cancelled = false;
    let initRaf = 0;
    let scrollSyncRaf = 0;
    let settleTimer = 0;
    let observerTimeout = 0;
    let mutationObserver = null;
    let resizeObserver = null;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const attachResizeObserver = (el) => {
      if (resizeObserver) resizeObserver.disconnect();
      if (!el || typeof ResizeObserver === 'undefined') return;
      resizeObserver = new ResizeObserver(() => {
        if (!cancelled) measureCurrentTarget();
      });
      resizeObserver.observe(el);
    };

    const scrollTargetIntoSafeZone = (el) => {
      if (!el || isFixedPositionAncestor(el)) return;
      const vp = getViewportSize();
      const rect = el.getBoundingClientRect();
      const topSafe = vp.isMobile ? 76 : 48;
      const bottomSafe = vp.isMobile ? 132 : 84;
      const isComfortablyVisible =
        rect.top >= topSafe && rect.bottom <= vp.height - bottomSafe;

      if (!isComfortablyVisible) {
        const desiredTop =
          rect.height > vp.height * 0.55
            ? topSafe
            : Math.max(topSafe, Math.round((vp.height - rect.height) * 0.32));
        const targetScrollY = Math.max(0, window.scrollY + rect.top - desiredTop);
        window.scrollTo({
          top: targetScrollY,
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
        });

        settleTimer = window.setTimeout(() => {
          if (!cancelled) measureCurrentTarget();
        }, prefersReducedMotion ? 40 : 380);
      }
    };

    const locateAndBind = () => {
      const el = measureCurrentTarget();
      if (el) {
        attachResizeObserver(el);
        scrollTargetIntoSafeZone(el);
        return true;
      }
      return false;
    };

    initRaf = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const foundImmediately = locateAndBind();

      if (!foundImmediately && typeof MutationObserver !== 'undefined') {
        mutationObserver = new MutationObserver(() => {
          if (cancelled) return;
          if (locateAndBind() && mutationObserver) {
            mutationObserver.disconnect();
            mutationObserver = null;
          }
        });
        mutationObserver.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
        });

        observerTimeout = window.setTimeout(() => {
          if (mutationObserver) {
            mutationObserver.disconnect();
            mutationObserver = null;
          }
        }, TARGET_WAIT_TIMEOUT_MS);
      }
    });

    const handleViewportChange = () => {
      if (scrollSyncRaf) return;
      scrollSyncRaf = window.requestAnimationFrame(() => {
        scrollSyncRaf = 0;
        if (!cancelled) measureCurrentTarget();
      });
    };

    window.addEventListener('resize', handleViewportChange, { passive: true });
    window.addEventListener('scroll', handleViewportChange, {
      passive: true,
      capture: true,
    });

    return () => {
      cancelled = true;
      if (initRaf) window.cancelAnimationFrame(initRaf);
      if (scrollSyncRaf) window.cancelAnimationFrame(scrollSyncRaf);
      if (settleTimer) window.clearTimeout(settleTimer);
      if (observerTimeout) window.clearTimeout(observerTimeout);
      if (mutationObserver) mutationObserver.disconnect();
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, { capture: true });
    };
  }, [activeStep, isActive, measureCurrentTarget, stepKey]);

  // Ukur tinggi aktual floating card agar posisi anti-tabrakan selalu akurat
  React.useLayoutEffect(() => {
    if (!isActive || !cardRef.current) return undefined;
    const node = cardRef.current;

    const updateSize = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCardSize((prev) =>
          Math.abs(prev.width - rect.width) < 1 &&
          Math.abs(prev.height - rect.height) < 1
            ? prev
            : { width: rect.width, height: rect.height },
        );
      }
    };

    updateSize();
    const rafId = window.requestAnimationFrame(updateSize);
    if (typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(rafId);
    }
    const ro = new ResizeObserver(updateSize);
    ro.observe(node);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [isActive, stepKey, viewport.width, viewport.height]);

  // Navigasi keyboard (Escape, ArrowRight, ArrowLeft)
  React.useEffect(() => {
    if (!isActive) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        skipTutorial();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        nextStep();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        prevStep();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, nextStep, prevStep, skipTutorial]);

  // Fokuskan kartu saat langkah berubah untuk pengguna keyboard/screen reader
  React.useEffect(() => {
    if (!isActive || !stepKey || !cardRef.current) return;
    cardRef.current.focus({ preventScroll: true });
  }, [isActive, stepKey]);

  if (!isActive || !activeSection || !activeStep || typeof document === 'undefined') {
    return null;
  }

  const totalSteps = activeSection.steps.length;
  const currentIndex = activeSession?.stepIndex ?? 0;
  const stepNumber = currentIndex + 1;
  const isFirstStep = currentIndex === 0;
  const isLastStep = stepNumber >= totalSteps;

  const edgeMargin = viewport.width < 360 ? 12 : 16;
  const cardWidthTarget = viewport.isMobile
    ? Math.min(viewport.width - edgeMargin * 2, 392)
    : Math.min(viewport.width - edgeMargin * 2, 408);

  const cardPos = computeFloatingCardPosition({
    spotlightRect,
    cardSize: { width: cardWidthTarget, height: cardSize.height },
    viewport,
    isMobile: viewport.isMobile,
    preferredPlacement: activeStep.placement || 'auto',
    safeAreaBottom: viewport.isMobile ? 20 : 16,
  });

  const isNarrowCard = cardPos.width < 356;
  const isUltraCompactCard = cardPos.width < 312;
  const isShortViewport = viewport.height < 500;
  const useCompactPrevButton = (isLastStep && Boolean(nextSection)) || isNarrowCard;

  const backdropFill = isDark ? 'rgba(0, 0, 0, 0.74)' : 'rgba(20, 20, 22, 0.58)';

  const renderCaret = () => {
    if (!cardPos.caret) return null;
    const { side, offset } = cardPos.caret;

    if (side === 'top') {
      return (
        <span
          aria-hidden="true"
          style={{ left: `${offset - 6}px` }}
          className="pointer-events-none absolute -top-[7px] h-3 w-3 rotate-45 border-t border-l border-border bg-card"
        />
      );
    }
    if (side === 'bottom') {
      return (
        <span
          aria-hidden="true"
          style={{ left: `${offset - 6}px` }}
          className="pointer-events-none absolute -bottom-[7px] h-3 w-3 rotate-45 border-r border-b border-border bg-card"
        />
      );
    }
    if (side === 'left') {
      return (
        <span
          aria-hidden="true"
          style={{ top: `${offset - 6}px` }}
          className="pointer-events-none absolute -left-[7px] h-3 w-3 rotate-45 border-b border-l border-border bg-card"
        />
      );
    }
    return (
      <span
        aria-hidden="true"
        style={{ top: `${offset - 6}px` }}
        className="pointer-events-none absolute -right-[7px] h-3 w-3 rotate-45 border-t border-r border-border bg-card"
      />
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80]"
      role="presentation"
      data-tutorial-overlay="true"
      data-tutorial-section={activeSection.id}
      data-tutorial-step={activeStep.id}
    >
      {/* 1. Lapisan Backdrop Gelap Solid dengan SVG Mask Cutout (tanpa backdrop-blur) */}
      <svg
        aria-hidden="true"
        width={viewport.width}
        height={viewport.height}
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        className="fixed inset-0 h-full w-full"
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="white" />
            {spotlightRect ? (
              <rect
                x={spotlightRect.left}
                y={spotlightRect.top}
                width={spotlightRect.width}
                height={spotlightRect.height}
                rx={spotlightRect.radius}
                ry={spotlightRect.radius}
                fill="black"
                className="transition-all duration-200 ease-out motion-reduce:transition-none"
              />
            ) : null}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={viewport.width}
          height={viewport.height}
          fill={backdropFill}
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* 2. Bingkai Sorotan Signal Orange Tajam (Flat Solid, Tanpa Neon Glow) */}
      {spotlightRect ? (
        <div
          aria-hidden="true"
          style={{
            left: `${spotlightRect.left}px`,
            top: `${spotlightRect.top}px`,
            width: `${spotlightRect.width}px`,
            height: `${spotlightRect.height}px`,
            borderRadius: `${spotlightRect.radius}px`,
          }}
          className="pointer-events-none fixed border-2 border-brand ring-2 ring-inset ring-white/85 transition-[left,top,width,height,border-radius] duration-200 ease-out motion-reduce:transition-none dark:ring-[#1C1C1E]/90"
        />
      ) : null}

      {/* 3. Floating Tutorial Card (Flat Swiss Modernist, Tabular Progress 1/N) */}
      <div
        ref={cardRef}
        key={stepKey}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notara-tutorial-title"
        aria-describedby="notara-tutorial-desc"
        style={{
          top: `${cardPos.top}px`,
          left: `${cardPos.left}px`,
          width: `${cardPos.width}px`,
        }}
        className={cn(
          'fixed rounded-2xl border border-border bg-card text-card-foreground outline-none',
          'shadow-[0_16px_40px_-8px_rgba(32,32,34,0.22),0_4px_12px_rgba(32,32,34,0.08)] dark:shadow-[0_18px_44px_-8px_rgba(0,0,0,0.62)]',
          'animate-tutorial-card-in',
        )}
      >
        {renderCaret()}

        <div
          data-tutorial-card-inner="true"
          style={{ maxHeight: `${cardPos.maxHeight}px` }}
          className={cn(
            'flex flex-col',
            isUltraCompactCard || isShortViewport ? 'p-3.5' : 'p-4 sm:p-5',
          )}
        >
          {/* Baris Header: Pill Progres 1/N + Nama Section + Tutup */}
          <div className="flex shrink-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                data-tutorial-counter="true"
                className="inline-flex shrink-0 items-center rounded-full bg-brand-soft px-2.5 py-0.5 text-caption font-bold text-brand-soft-foreground tabular-nums"
              >
                {stepNumber} / {totalSteps}
              </span>
              <span className="truncate text-body-sm font-medium text-muted-foreground">
                {activeSection.label}
              </span>
            </div>

            <button
              type="button"
              onClick={skipTutorial}
              aria-label="Lewati tutorial"
              className="-mr-2 -my-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Segmented Progress Rail */}
          <div aria-hidden="true" className="mt-2.5 flex shrink-0 items-center gap-1.5 sm:mt-3">
            {activeSection.steps.map((s, idx) => (
              <span
                key={s.id}
                className={cn(
                  'h-1 flex-1 rounded-full transition-colors duration-200 motion-reduce:transition-none',
                  idx <= currentIndex ? 'bg-brand' : 'bg-muted',
                )}
              />
            ))}
          </div>

          {/* Isi Penjelasan Komponen (aman di-scroll di viewport lanskap pendek) */}
          <div
            className={cn(
              'min-h-0 flex-1 overflow-y-auto overscroll-contain',
              isShortViewport ? 'mt-3' : 'mt-4',
            )}
          >
            <div className="space-y-1.5">
              <h2
                id="notara-tutorial-title"
                className="text-[17px] leading-snug font-bold text-foreground"
              >
                {activeStep.title}
              </h2>
              <p
                id="notara-tutorial-desc"
                className="text-body-sm leading-relaxed text-muted-foreground"
              >
                {activeStep.description}
              </p>
            </div>

            {/* Kotak Tip Perintah AI Opsional */}
            {activeStep.aiTip ? (
              <div className="mt-3.5 flex items-start gap-2.5 rounded-sm bg-muted px-3 py-2.5">
                <Mic
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand dark:text-[#FF7338]"
                  aria-hidden="true"
                />
                <p className="min-w-0 text-body-sm font-medium text-foreground">
                  {activeStep.aiTip}
                </p>
              </div>
            ) : null}
          </div>

          {/* Footer Aksi Ramah Jempol (anti-overflow dari 320px hingga desktop & zoom) */}
          <div
            data-tutorial-footer="true"
            className={cn(
              'flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border',
              isShortViewport ? 'mt-3 pt-3' : 'mt-4 pt-3.5',
            )}
          >
            <button
              type="button"
              onClick={skipTutorial}
              className={cn(
                'inline-flex min-h-10 shrink-0 items-center rounded-sm text-body-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isUltraCompactCard ? 'px-1.5' : 'px-2',
              )}
            >
              {isLastStep && nextSection ? 'Selesai' : 'Lewati'}
            </button>

            <div className="flex min-w-0 max-w-full items-center gap-1.5 sm:gap-2">
              {!isFirstStep ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  onClick={prevStep}
                  aria-label="Langkah sebelumnya"
                  title="Sebelumnya"
                  className={cn(
                    'min-h-10 shrink-0 rounded-md',
                    useCompactPrevButton ? 'w-10 px-0' : 'px-3',
                  )}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  {!useCompactPrevButton ? <span>Sebelumnya</span> : null}
                </Button>
              ) : null}

              {!isLastStep ? (
                <Button
                  type="button"
                  variant="brand"
                  size="compact"
                  onClick={nextStep}
                  className={cn(
                    'min-h-10 min-w-0 max-w-full rounded-md',
                    isUltraCompactCard ? 'px-3' : 'px-3.5',
                  )}
                >
                  <span className="truncate">Lanjut</span>
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Button>
              ) : nextSection ? (
                <Button
                  type="button"
                  variant="brand"
                  size="compact"
                  onClick={continueToNextSection}
                  className={cn(
                    'min-h-10 min-w-0 max-w-full rounded-md',
                    isUltraCompactCard ? 'gap-1.5 px-2.5 text-[13px]' : 'px-3.5',
                  )}
                >
                  <span className="truncate">Ke {nextSection.shortLabel}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="brand"
                  size="compact"
                  onClick={skipTutorial}
                  className="min-h-10 shrink-0 rounded-md px-4"
                >
                  <span>Selesai</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default TutorialOverlay;
