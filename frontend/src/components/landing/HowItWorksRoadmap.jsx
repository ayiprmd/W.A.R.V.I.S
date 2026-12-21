import * as React from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { OrangePushpinSvg } from '@/components/landing/OrangePushpinSvg';
import { cn } from '@/lib/utils';

gsap.registerPlugin(ScrollTrigger);

// Variasi kemiringan, offset asimetris, dan letak pin agar 3 kertas notes tampak organik/abstrak
// tanpa mengubah geometri garis S-curve SVG maupun posisi node 01/02/03.
const ROADMAP_NOTE_STYLES = [
  {
    // Langkah 01: pin di pojok kanan atas
    tilt: 'origin-[85%_0%] -rotate-[0.9deg] md:-rotate-[2.4deg] md:-translate-y-2 md:translate-x-2 hover:rotate-0 hover:-translate-y-3',
    pinPosition: 'right-6 -rotate-6',
  },
  {
    // Langkah 02: pin di pojok kiri atas
    tilt: 'origin-[15%_0%] rotate-[0.8deg] md:rotate-[2.1deg] md:translate-y-2.5 md:-translate-x-2 hover:rotate-0 hover:translate-y-1',
    pinPosition: 'left-6 rotate-12',
  },
  {
    // Langkah 03: pin di tengah atas
    tilt: 'origin-top -rotate-[0.7deg] md:-rotate-[1.6deg] md:-translate-y-1 md:-translate-x-3 hover:rotate-0 hover:-translate-y-2',
    pinPosition: 'left-1/2 -translate-x-1/2 -rotate-3',
  },
];

function subscribeReducedMotion(mediaQuery, handler) {
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }
  mediaQuery.addListener(handler);
  return () => mediaQuery.removeListener(handler);
}

function sampleCubicLength(p0, c1, c2, p3, steps = 32) {
  let length = 0;
  let prevX = p0.x;
  let prevY = p0.y;

  for (let s = 1; s <= steps; s += 1) {
    const t = s / steps;
    const inv = 1 - t;
    const x =
      inv * inv * inv * p0.x +
      3 * inv * inv * t * c1.x +
      3 * inv * t * t * c2.x +
      t * t * t * p3.x;
    const y =
      inv * inv * inv * p0.y +
      3 * inv * inv * t * c1.y +
      3 * inv * t * t * c2.y +
      t * t * t * p3.y;

    length += Math.hypot(x - prevX, y - prevY);
    prevX = x;
    prevY = y;
  }

  return length;
}

function buildRoadmapGeometry(points) {
  if (!points.length) {
    return { d: '', thresholds: [] };
  }
  if (points.length === 1) {
    return {
      d: `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`,
      thresholds: [0.02],
    };
  }

  const isVerticalRail = points.every(
    (pt, i) => i === 0 || Math.abs(pt.x - points[0].x) < 12,
  );

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  const cumulativeAtPoint = [0];
  let totalLen = 0;

  for (let i = 0; i < points.length - 1; i += 1) {
    const pA = points[i];
    const pB = points[i + 1];
    const dy = pB.y - pA.y;

    let c1;
    let c2;

    if (isVerticalRail) {
      const direction = i % 2 === 0 ? 1 : -1;
      const amp = 12;
      c1 = { x: pA.x + direction * amp, y: pA.y + dy * 0.35 };
      c2 = { x: pB.x + direction * amp, y: pB.y - dy * 0.35 };
    } else {
      c1 = { x: pA.x, y: pA.y + dy * 0.55 };
      c2 = { x: pB.x, y: pB.y - dy * 0.55 };
    }

    d += ` C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${pB.x.toFixed(1)} ${pB.y.toFixed(1)}`;
    totalLen += sampleCubicLength(pA, c1, c2, pB, 32);
    cumulativeAtPoint.push(totalLen);
  }

  const thresholds = points.map((_, i) => {
    if (i === 0) return 0.02;
    if (i === points.length - 1) return 0.96;
    if (totalLen <= 0) return 0.5;
    return Math.max(0.15, Math.min(0.85, cumulativeAtPoint[i] / totalLen - 0.015));
  });

  return { d, thresholds };
}

/**
 * Roadmap interaktif dengan kurva S-curve SVG yang mengisi dan surut dua arah
 * mengikuti progres scroll (GSAP ScrollTrigger scrub).
 */
export function HowItWorksRoadmap({ steps = [], className = '' }) {
  const containerRef = React.useRef(null);
  const trackPathRef = React.useRef(null);
  const progressPathRef = React.useRef(null);
  const nodeRefs = React.useRef([]);
  const cardRefs = React.useRef([]);
  const rowRefs = React.useRef([]);

  React.useLayoutEffect(() => {
    const container = containerRef.current;
    const trackPath = trackPathRef.current;
    const progressPath = progressPathRef.current;
    if (!container || !trackPath || !progressPath || !steps.length) {
      return undefined;
    }

    let isDisposed = false;
    let rafId = 0;
    let gsapCtx = null;
    let lastGeometryKey = '';
    let thresholds = [];
    let prevActive = [];

    const applyActiveStates = (progress, forceAllActive = false) => {
      for (let i = 0; i < steps.length; i += 1) {
        const isActive = forceAllActive || progress >= (thresholds[i] ?? 1);
        if (prevActive[i] === isActive) continue;
        prevActive[i] = isActive;

        const attrValue = isActive ? 'true' : 'false';
        const nodeEl = nodeRefs.current[i];
        const cardEl = cardRefs.current[i];
        if (nodeEl) nodeEl.setAttribute('data-active', attrValue);
        if (cardEl) cardEl.setAttribute('data-active', attrValue);
      }
    };

    const rebuildRoadmap = (force = false) => {
      if (isDisposed) return false;

      const containerRect = container.getBoundingClientRect();
      if (!containerRect.width || !containerRect.height) return false;

      const points = [];
      for (let i = 0; i < steps.length; i += 1) {
        const nodeEl = nodeRefs.current[i];
        if (!nodeEl) return false;
        const nodeRect = nodeEl.getBoundingClientRect();
        points.push({
          x: nodeRect.left - containerRect.left + nodeRect.width / 2,
          y: nodeRect.top - containerRect.top + nodeRect.height / 2,
        });
      }

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const pointsKey = points
        .map((pt) => `${Math.round(pt.x * 2) / 2},${Math.round(pt.y * 2) / 2}`)
        .join('|');
      const geometryKey = `${prefersReducedMotion ? '1' : '0'}:${Math.round(containerRect.width)}x${Math.round(containerRect.height)}:${pointsKey}`;

      if (!force && geometryKey === lastGeometryKey) {
        return false;
      }
      lastGeometryKey = geometryKey;

      if (gsapCtx) {
        gsapCtx.revert();
        gsapCtx = null;
      }

      const geometry = buildRoadmapGeometry(points);
      thresholds = geometry.thresholds;

      trackPath.setAttribute('d', geometry.d);
      progressPath.setAttribute('d', geometry.d);

      const totalLength = progressPath.getTotalLength();
      if (!Number.isFinite(totalLength) || totalLength <= 0) return false;

      prevActive = [];

      if (prefersReducedMotion) {
        progressPath.style.strokeDasharray = 'none';
        progressPath.style.strokeDashoffset = '0';
        applyActiveStates(1, true);
        return true;
      }

      gsapCtx = gsap.context(() => {
        gsap.set(progressPath, {
          strokeDasharray: totalLength,
          strokeDashoffset: totalLength,
        });

        const tween = gsap.to(progressPath, {
          strokeDashoffset: 0,
          ease: 'none',
          scrollTrigger: {
            trigger: container,
            start: 'top 65%',
            end: 'bottom 65%',
            scrub: 0.35,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              applyActiveStates(self.progress, false);
            },
            onRefresh: (self) => {
              applyActiveStates(self.progress, false);
            },
          },
        });

        applyActiveStates(tween.scrollTrigger?.progress ?? 0, false);
      }, containerRef);

      return true;
    };

    const scheduleRebuild = (force = false) => {
      if (isDisposed) return;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        if (isDisposed) return;
        const didRebuild = rebuildRoadmap(force);
        if (didRebuild) {
          ScrollTrigger.refresh();
        }
      });
    };

    rebuildRoadmap(true);

    let resizeObserver = null;
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => {
        scheduleRebuild(false);
      });
      resizeObserver.observe(container);
      for (let i = 0; i < steps.length; i += 1) {
        const rowEl = rowRefs.current[i];
        if (rowEl) resizeObserver.observe(rowEl);
      }
    }

    let unsubReducedMotion = () => {};
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      unsubReducedMotion = subscribeReducedMotion(reducedMotionQuery, () => {
        scheduleRebuild(true);
      });
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!isDisposed) {
          scheduleRebuild(false);
        }
      });
    }

    return () => {
      isDisposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      unsubReducedMotion();
      if (gsapCtx) {
        gsapCtx.revert();
        gsapCtx = null;
      }
    };
  }, [steps]);

  return (
    <div
      ref={containerRef}
      data-roadmap-container
      className={cn('relative mx-auto mt-10 max-w-5xl sm:mt-14', className)}
    >
      <svg
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
      >
        <path
          ref={trackPathRef}
          d=""
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="6 6"
          className="stroke-[#E5E2DC] dark:stroke-[#2E2E32]"
        />
        <path
          ref={progressPathRef}
          d=""
          fill="none"
          stroke="#F55814"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>

      <ol className="relative z-10 flex flex-col gap-y-10 md:gap-y-16 lg:gap-y-24">
        {steps.map((step, index) => {
          const isEven = index % 2 === 0;
          const noteStyle = ROADMAP_NOTE_STYLES[index % ROADMAP_NOTE_STYLES.length];
          return (
            <li
              key={step.number}
              ref={(el) => {
                rowRefs.current[index] = el;
              }}
              className="grid grid-cols-[44px_1fr] items-center gap-x-4 md:grid-cols-[1fr_120px_1fr] md:gap-x-4 lg:grid-cols-[1fr_180px_1fr] lg:gap-x-6"
            >
              <div
                className={cn(
                  'col-start-1 row-start-1 justify-self-center md:col-start-2 md:row-start-1',
                  isEven ? 'md:justify-self-start' : 'md:justify-self-end',
                )}
              >
                <span
                  ref={(el) => {
                    nodeRefs.current[index] = el;
                  }}
                  data-roadmap-node={step.number}
                  data-active="false"
                  className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#E5E2DC] bg-[#FFFFFF] font-mono text-sm font-semibold text-[#66645E] tabular-nums transition-[background-color,border-color,color,box-shadow] duration-300 ease-out motion-reduce:transition-none data-[active=true]:border-[#F55814] data-[active=true]:bg-[#F55814] data-[active=true]:text-white data-[active=true]:ring-4 data-[active=true]:ring-[#FFF1EB] dark:border-[#2E2E32] dark:bg-[#1C1C1E] dark:text-[#A09E97] dark:data-[active=true]:border-[#F55814] dark:data-[active=true]:bg-[#F55814] dark:data-[active=true]:text-white dark:data-[active=true]:ring-[#F55814]/25 md:h-12 md:w-12"
                >
                  {step.number}
                </span>
              </div>

              <div
                ref={(el) => {
                  cardRefs.current[index] = el;
                }}
                data-roadmap-card={step.number}
                data-active="false"
                className={cn(
                  'group relative col-start-2 row-start-1 drop-shadow-[0_10px_22px_rgba(32,32,34,0.07)] transition-[transform,filter] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:drop-shadow-[0_16px_30px_rgba(32,32,34,0.11)] motion-reduce:transform-none motion-reduce:transition-none dark:drop-shadow-[0_12px_26px_rgba(0,0,0,0.42)] dark:hover:drop-shadow-[0_18px_34px_rgba(0,0,0,0.55)]',
                  isEven ? 'md:col-start-1 md:row-start-1' : 'md:col-start-3 md:row-start-1',
                  noteStyle.tilt,
                )}
              >
                {/* Pushpin oranye menancap di bagian atas kertas notes */}
                <OrangePushpinSvg
                  className={cn(
                    'pointer-events-none absolute -top-5 z-20 h-10 w-8 drop-shadow-[0_3px_5px_rgba(32,32,34,0.22)] transition-transform duration-300 group-data-[active=true]:scale-105 motion-reduce:transition-none',
                    noteStyle.pinPosition,
                  )}
                />

                <article
                  className="relative flex flex-col gap-2.5 overflow-hidden rounded-tl-[6px] rounded-tr-[6px] rounded-bl-[6px] border border-[#E5E2DC] bg-[#FFFDF8] px-5 pt-6 pb-6 transition-colors duration-200 group-data-[active=true]:border-[#F55814]/45 dark:border-[#2E2E32] dark:bg-[#1E1E21] dark:group-data-[active=true]:border-[#F55814]/50 sm:px-6 sm:pt-7 sm:pb-6"
                  style={{
                    clipPath:
                      'polygon(0 0, 100% 0, 100% calc(100% - 22px), calc(100% - 22px) 100%, 0 100%)',
                  }}
                >
                  {/* Garis buku catatan halus */}
                  <div
                    aria-hidden="true"
                    className="paper-note-lines pointer-events-none absolute inset-0 opacity-75"
                  />

                  <div className="relative z-10 flex flex-col gap-2 pr-3">
                    <span className="border-b border-dashed border-[#E5E2DC] pb-1.5 font-mono text-xs font-medium text-[#66645E] tabular-nums transition-colors duration-300 group-data-[active=true]:text-[#F55814] motion-reduce:transition-none dark:border-[#2E2E32] dark:text-[#A09E97] dark:group-data-[active=true]:text-[#FF7338]">
                      Langkah {step.number}
                    </span>
                    <h3 className="text-base font-semibold text-[#202022] dark:text-[#F5F4F0]">
                      {step.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[#66645E] dark:text-[#A09E97]">
                      {step.description}
                    </p>
                  </div>

                  {/* Lipatan sudut kertas kanan bawah (dog-ear note) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 bottom-0 h-[22px] w-[22px] rounded-tl-[3px] border-t border-l border-[#DED9CE] bg-[#EFECE3] dark:border-[#3A3A40] dark:bg-[#2B2B30]"
                  />
                </article>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default HowItWorksRoadmap;
