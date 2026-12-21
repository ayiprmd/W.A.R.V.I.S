import * as React from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { cn } from '@/lib/utils';

gsap.registerPlugin(ScrollTrigger);

const PATH_LENGTH = 300;

/**
 * Komponen garis bawah SVG bergaya editorial (hitam Matte Charcoal di Light Mode,
 * oranye Signal Orange di Dark Mode) tanpa kotak latar belakang.
 * Animasi stroke-dashoffset (kiri ke kanan) terpicu otomatis saat awal masuk viewport
 * maupun setiap kali elemen masuk kembali saat scroll (onEnter & onEnterBack), serta
 * tampil penuh secara statis bila prefers-reduced-motion aktif.
 */
export function RoughUnderline({
  children,
  initialDelay = 0.16,
  className = '',
  strokeClassName = 'stroke-[#202022] dark:stroke-[#F55814]',
}) {
  const rootRef = React.useRef(null);
  const stroke1Ref = React.useRef(null);
  const stroke2Ref = React.useRef(null);

  React.useLayoutEffect(() => {
    const rootEl = rootRef.current;
    if (!rootEl) return undefined;

    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: reduce)', () => {
        rootEl.setAttribute('data-rough-active', 'true');
        if (stroke1Ref.current) {
          gsap.set(stroke1Ref.current, { strokeDasharray: PATH_LENGTH, strokeDashoffset: 0 });
        }
        if (stroke2Ref.current) {
          gsap.set(stroke2Ref.current, { strokeDasharray: PATH_LENGTH, strokeDashoffset: 0 });
        }
      });

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const s1El = stroke1Ref.current;
        const s2El = stroke2Ref.current;

        const setInitialHidden = () => {
          rootEl.setAttribute('data-rough-active', 'false');
          if (s1El) {
            gsap.set(s1El, { strokeDasharray: PATH_LENGTH, strokeDashoffset: PATH_LENGTH });
          }
          if (s2El) {
            gsap.set(s2El, { strokeDasharray: PATH_LENGTH, strokeDashoffset: PATH_LENGTH });
          }
        };

        setInitialHidden();

        const tl = gsap.timeline({ paused: true });
        if (s1El) {
          tl.to(
            s1El,
            {
              strokeDashoffset: 0,
              duration: 0.66,
              ease: 'power3.out',
            },
            0,
          );
        }
        if (s2El) {
          tl.to(
            s2El,
            {
              strokeDashoffset: 0,
              duration: 0.54,
              ease: 'power2.out',
            },
            0.16,
          );
        }

        let hasPlayedInitial = false;
        let pendingDelayCall = null;

        const playReveal = (delaySec) => {
          if (pendingDelayCall) {
            pendingDelayCall.kill();
            pendingDelayCall = null;
          }
          tl.pause(0);
          rootEl.setAttribute('data-rough-active', 'true');
          if (delaySec > 0) {
            pendingDelayCall = gsap.delayedCall(delaySec, () => {
              pendingDelayCall = null;
              tl.play(0);
            });
          } else {
            tl.play(0);
          }
        };

        const resetReveal = () => {
          if (pendingDelayCall) {
            pendingDelayCall.kill();
            pendingDelayCall = null;
          }
          tl.pause(0);
          setInitialHidden();
        };

        const trigger = ScrollTrigger.create({
          trigger: rootEl,
          start: 'top 92%',
          end: 'bottom 8%',
          onEnter: () => {
            const delaySec = !hasPlayedInitial ? initialDelay : 0.08;
            hasPlayedInitial = true;
            playReveal(delaySec);
          },
          onEnterBack: () => {
            hasPlayedInitial = true;
            playReveal(0.08);
          },
          onLeave: () => {
            resetReveal();
          },
          onLeaveBack: () => {
            resetReveal();
          },
        });

        if (trigger.isActive && !hasPlayedInitial) {
          hasPlayedInitial = true;
          playReveal(initialDelay);
        }

        return () => {
          if (pendingDelayCall) {
            pendingDelayCall.kill();
            pendingDelayCall = null;
          }
          trigger.kill();
          tl.kill();
        };
      });
    }, rootRef);

    return () => {
      ctx.revert();
    };
  }, [initialDelay]);

  return (
    <span
      ref={rootRef}
      data-rough-underline
      className={cn('relative inline-block whitespace-nowrap', className)}
    >
      <span className="relative z-10">{children}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 220 20"
        fill="none"
        preserveAspectRatio="none"
        className="pointer-events-none absolute -bottom-2 left-0 z-10 h-[14px] w-full overflow-visible"
      >
        <path
          ref={stroke1Ref}
          d="M 3 10.5 Q 58 4.2, 114 8.2 T 217 6.5"
          pathLength={PATH_LENGTH}
          style={{ '--rough-len': PATH_LENGTH }}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn('rough-stroke-1', strokeClassName)}
        />
        <path
          ref={stroke2Ref}
          d="M 8 15.8 Q 66 11.4, 128 14.4 T 212 12.6"
          pathLength={PATH_LENGTH}
          style={{ '--rough-len': PATH_LENGTH }}
          strokeOpacity="0.72"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn('rough-stroke-2', strokeClassName)}
        />
      </svg>
    </span>
  );
}

export default RoughUnderline;
