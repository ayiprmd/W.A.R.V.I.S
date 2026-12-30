import * as React from 'react';
import { ArrowDown, Mic } from 'lucide-react';
import { cn } from '@/lib/utils';

const FLOATING_CARD_HITBOX_CLASS =
  'group pointer-events-auto -m-1.5 p-1.5 will-change-transform drop-shadow-[0_12px_24px_rgba(32,32,34,0.08)] transition-[filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:drop-shadow-[0_20px_34px_rgba(32,32,34,0.13)] dark:drop-shadow-[0_12px_28px_rgba(0,0,0,0.42)] dark:hover:drop-shadow-[0_20px_38px_rgba(0,0,0,0.58)]';

const FLOATING_LIGHT_NOTE_CLASS =
  'relative w-56 overflow-hidden border border-[#E5E2DC] bg-[#FFFDF8] p-4 will-change-transform [backface-visibility:hidden] transition-[transform,border-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-0 group-hover:-translate-y-1.5 group-hover:border-[#D5D0C7] motion-reduce:transition-none motion-reduce:transform-none dark:border-[#2E2E32] dark:bg-[#1E1E21] dark:group-hover:border-[#3E3E44]';

const FLOATING_DARK_NOTE_CLASS =
  'relative w-56 overflow-hidden border border-[#202022] bg-[#202022] p-4 text-white will-change-transform [backface-visibility:hidden] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-0 group-hover:-translate-y-1.5 motion-reduce:transition-none motion-reduce:transform-none dark:border-[#E5E2DC] dark:bg-[#F5F4F0] dark:text-[#141415]';

const PUNCH_HOLES = [0, 1, 2, 3, 4, 5];

/**
 * 4 Kertas catatan melayang (tanpa pin, tampak berterbangan) di sisi kiri & kanan Hero (>= 1280px).
 * Masing-masing memakai pola kertas notes berbeda:
 * 1) Ruled notebook + garis margin, 2) Dot-grid kontras terbalik, 3) Graph/kotak-kotak, 4) Sobekan bloknote.
 * Tetap menggunakan pola 3 lapis (Anchor -> ScrollWrapper -> IntroWrapper -> Note) untuk GSAP fan-out & scroll collapse.
 */
export function HeroFloatingCards({ anchorRefs, scrollWrapperRefs, introWrapperRefs }) {
  const setAnchorRef = (index) => (el) => {
    if (anchorRefs) anchorRefs.current[index] = el;
  };
  const setScrollRef = (index) => (el) => {
    if (scrollWrapperRefs) scrollWrapperRefs.current[index] = el;
  };
  const setIntroRef = (index) => (el) => {
    if (introWrapperRefs) introWrapperRefs.current[index] = el;
  };

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 hidden xl:block">
      {/* 1. Kiri Atas (-rotate-3): Kertas Bergaris + Garis Margin Buku Catatan */}
      <div
        ref={setAnchorRef(0)}
        data-hero-card-anchor="top-left"
        className="absolute top-6 left-4 2xl:left-8"
      >
        <div ref={setScrollRef(0)} data-hero-card-scroll className="flow-root will-change-transform">
          <div ref={setIntroRef(0)} data-hero-card-intro className={FLOATING_CARD_HITBOX_CLASS}>
            <article
              className={cn(
                FLOATING_LIGHT_NOTE_CLASS,
                'rounded-tl-[5px] rounded-tr-[5px] rounded-bl-[5px] pl-6 -rotate-3',
              )}
              style={{
                clipPath:
                  'polygon(0 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%)',
              }}
            >
              {/* Pola garis buku tulis + garis margin kiri halus */}
              <div
                aria-hidden="true"
                className="paper-note-lines pointer-events-none absolute inset-0 opacity-75"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 left-3.5 border-l border-[#F55814]/25 dark:border-[#FF7338]/25"
              />

              <div className="relative z-10">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#E5E2DC] bg-[#F2EFE9] text-[#4A4843] dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#C5C3BC]">
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-medium text-[#66645E] dark:text-[#A09E97]">
                    Perintah suara
                  </span>
                </div>

                <p className="mt-2.5 text-[13px] leading-relaxed font-medium text-[#202022] dark:text-[#F5F4F0]">
                  &ldquo;Aqua 600ml laku 5, kasbon Bu Siti 25rb&rdquo;
                </p>
              </div>

              {/* Lipatan sudut kanan bawah */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bottom-0 h-4 w-4 rounded-tl-[2px] border-t border-l border-[#DED9CE] bg-[#EFECE3] dark:border-[#3A3A40] dark:bg-[#2B2B30]"
              />
            </article>
          </div>
        </div>
      </div>

      {/* 2. Kiri Bawah (rotate-2): Kertas Dot-Grid Kontras Terbalik (Omzet Hari Ini) */}
      <div
        ref={setAnchorRef(1)}
        data-hero-card-anchor="bottom-left"
        className="absolute bottom-6 left-4 2xl:left-8"
      >
        <div ref={setScrollRef(1)} data-hero-card-scroll className="flow-root will-change-transform">
          <div ref={setIntroRef(1)} data-hero-card-intro className={FLOATING_CARD_HITBOX_CLASS}>
            <article
              className={cn(
                FLOATING_DARK_NOTE_CLASS,
                'rounded-tl-[5px] rounded-tr-[5px] rounded-br-[5px] rotate-2',
              )}
              style={{
                clipPath: 'polygon(0 0, 100% 0, 100% 100%, 16px 100%, 0 calc(100% - 16px))',
              }}
            >
              {/* Pola titik dot-grid buku kas */}
              <div
                aria-hidden="true"
                className="paper-note-dots-inverted pointer-events-none absolute inset-0"
              />

              <div className="relative z-10">
                <p className="border-b border-dashed border-white/15 pb-1.5 text-xs font-medium text-[#B8B5AE] dark:border-[#D5D0C7] dark:text-[#66645E]">
                  Omzet Hari Ini
                </p>
                <p className="mt-2 font-mono text-[22px] leading-tight font-semibold tracking-[-0.02em] text-white tabular-nums dark:text-[#141415]">
                  Rp 212.500
                </p>
                <p className="mt-2 text-xs text-[#B8B5AE] tabular-nums dark:text-[#66645E]">
                  Margin 19,3% · 6 transaksi
                </p>
              </div>

              {/* Lipatan sudut kiri bawah */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-0 h-4 w-4 rounded-tr-[2px] border-t border-r border-white/15 bg-[#2E2E32] dark:border-[#DED9CE] dark:bg-[#E7E3D9]"
              />
            </article>
          </div>
        </div>
      </div>

      {/* 3. Kanan Atas (rotate-3): Kertas Kotak-Kotak / Graph Paper (Peringatan Stok) */}
      <div
        ref={setAnchorRef(2)}
        data-hero-card-anchor="top-right"
        className="absolute top-6 right-4 2xl:right-8"
      >
        <div ref={setScrollRef(2)} data-hero-card-scroll className="flow-root will-change-transform">
          <div ref={setIntroRef(2)} data-hero-card-intro className={FLOATING_CARD_HITBOX_CLASS}>
            <article
              className={cn(
                FLOATING_LIGHT_NOTE_CLASS,
                'rounded-tl-[5px] rounded-bl-[5px] rounded-br-[5px] rotate-3',
              )}
              style={{
                clipPath: 'polygon(0 0, calc(100% - 16px) 0, 100% 16px, 100% 100%, 0 100%)',
              }}
            >
              {/* Pola kertas kotak-kotak (grid block) */}
              <div
                aria-hidden="true"
                className="paper-note-grid pointer-events-none absolute inset-0"
              />

              <div className="relative z-10 pr-2">
                <p className="text-xs font-medium text-[#66645E] dark:text-[#A09E97]">
                  Peringatan stok
                </p>
                <p className="mt-2 text-sm font-semibold text-[#202022] dark:text-[#F5F4F0]">
                  Indomie Goreng
                </p>
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#66645E] tabular-nums dark:text-[#A09E97]">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#66645E] dark:bg-[#A09E97]"
                    aria-hidden="true"
                  />
                  <span>Sisa 64 · Perlu restock</span>
                </p>
              </div>

              {/* Lipatan sudut kanan atas */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 right-0 h-4 w-4 rounded-bl-[2px] border-b border-l border-[#DED9CE] bg-[#EFECE3] dark:border-[#3A3A40] dark:bg-[#2B2B30]"
              />
            </article>
          </div>
        </div>
      </div>

      {/* 4. Kanan Bawah (-rotate-2): Kertas Sobekan Bloknote / Perforated Pad (Alur Otomatis) */}
      <div
        ref={setAnchorRef(3)}
        data-hero-card-anchor="bottom-right"
        className="absolute right-4 bottom-6 2xl:right-8"
      >
        <div ref={setScrollRef(3)} data-hero-card-scroll className="flow-root will-change-transform">
          <div ref={setIntroRef(3)} data-hero-card-intro className={FLOATING_CARD_HITBOX_CLASS}>
            <article
              className={cn(
                FLOATING_LIGHT_NOTE_CLASS,
                'rounded-t-[3px] rounded-b-[6px] pt-3 -rotate-2',
              )}
            >
              {/* Lubang spiral bloknote + garis sobekan putus-putus di tepi atas */}
              <div
                aria-hidden="true"
                className="mb-2.5 flex items-center justify-between border-b border-dashed border-[#D5D0C7] px-1 pb-2 dark:border-[#34343A]"
              >
                {PUNCH_HOLES.map((hole) => (
                  <span
                    key={hole}
                    className="h-1.5 w-1.5 rounded-full border border-[#D5D0C7] bg-[#FBFAF6] dark:border-[#3E3E44] dark:bg-[#141415]"
                  />
                ))}
              </div>

              <div className="relative z-10">
                <p className="text-xs font-medium text-[#66645E] dark:text-[#A09E97]">
                  Alur otomatis
                </p>

                <div className="mt-2.5 flex flex-col items-center gap-1.5">
                  <span className="inline-flex w-full items-center justify-center rounded-full bg-[#202022] px-3 py-1.5 text-xs font-medium text-white dark:bg-[#F5F4F0] dark:text-[#141415]">
                    Ucapkan
                  </span>
                  <ArrowDown
                    className="h-3 w-3 text-[#66645E]/70 dark:text-[#A09E97]/70"
                    aria-hidden="true"
                  />
                  <span className="inline-flex w-full items-center justify-center rounded-full border border-[#E5E2DC] bg-[#FBFAF6] px-3 py-1.5 text-xs font-medium text-[#202022] dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#F5F4F0]">
                    Konfirmasi
                  </span>
                  <ArrowDown
                    className="h-3 w-3 text-[#66645E]/70 dark:text-[#A09E97]/70"
                    aria-hidden="true"
                  />
                  <span className="inline-flex w-full items-center justify-center rounded-full border border-[#E5E2DC] bg-[#F2EFE9] px-3 py-1.5 text-xs font-medium text-[#202022] dark:border-[#2E2E32] dark:bg-[#2A2A2E] dark:text-[#F5F4F0]">
                    Tercatat
                  </span>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </div>
  );
}

export default HeroFloatingCards;
