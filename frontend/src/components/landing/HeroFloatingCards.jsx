import * as React from 'react';
import { ArrowDown, Mic } from 'lucide-react';
import { cn } from '@/lib/utils';

const FLOATING_CARD_HITBOX_CLASS = 'group pointer-events-auto absolute p-1.5 -m-1.5';

const FLOATING_LIGHT_CARD_CLASS =
  'w-56 rounded-2xl border border-[#E5E2DC]/90 bg-[#FFFFFF]/90 p-4 shadow-[0_12px_32px_rgba(32,32,34,0.06)] backdrop-blur-md will-change-transform [backface-visibility:hidden] transition-[transform,box-shadow,border-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-0 group-hover:-translate-y-1.5 group-hover:border-[#D5D0C7] group-hover:shadow-[0_20px_40px_rgba(32,32,34,0.10)] motion-reduce:transition-none motion-reduce:transform-none dark:border-[#2E2E32] dark:bg-[#1C1C1E]/90 dark:shadow-[0_12px_32px_rgba(0,0,0,0.38)] dark:group-hover:border-[#3E3E44] dark:group-hover:shadow-[0_20px_40px_rgba(0,0,0,0.5)]';

const FLOATING_DARK_CARD_CLASS =
  'w-56 rounded-2xl border border-[#202022] bg-[#202022] p-4 text-white shadow-[0_14px_34px_rgba(32,32,34,0.18)] will-change-transform [backface-visibility:hidden] transition-[transform,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-0 group-hover:-translate-y-1.5 group-hover:shadow-[0_22px_44px_rgba(32,32,34,0.24)] motion-reduce:transition-none motion-reduce:transform-none dark:border-[#3A3A40] dark:bg-[#242428] dark:shadow-[0_14px_34px_rgba(0,0,0,0.48)] dark:group-hover:shadow-[0_22px_44px_rgba(0,0,0,0.6)]';

/**
 * 4 Kartu mikro melayang di sisi kiri & kanan Hero khusus desktop lebar (>= 1280px).
 * Menggunakan pola Outer Hitbox (statis, target animasi masuk GSAP) + Inner Card (rotasi & hover halus)
 * agar tidak pernah menutupi teks judul/CTA di 1280px-1920px.
 */
export function HeroFloatingCards() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden xl:block">
      {/* Kiri Atas (-rotate-3): Perintah suara */}
      <div
        data-hero-card
        className={cn(FLOATING_CARD_HITBOX_CLASS, 'top-6 left-4 2xl:left-8')}
      >
        <article className={cn(FLOATING_LIGHT_CARD_CLASS, '-rotate-3')}>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FFF1EB] text-[#F55814] dark:bg-[#F55814]/15 dark:text-[#FF8A54]">
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="text-xs font-medium text-[#66645E] dark:text-[#A09E97]">
              Perintah suara
            </span>
          </div>

          <p className="mt-2.5 text-[13px] leading-relaxed font-medium text-[#202022] dark:text-[#F5F4F0]">
            &ldquo;Aqua 600ml laku 5, kasbon Bu Siti 25rb&rdquo;
          </p>
        </article>
      </div>

      {/* Kiri Bawah (rotate-2): Kartu ringkasan gelap Omzet Hari Ini */}
      <div
        data-hero-card
        className={cn(FLOATING_CARD_HITBOX_CLASS, 'bottom-6 left-4 2xl:left-8')}
      >
        <article className={cn(FLOATING_DARK_CARD_CLASS, 'rotate-2')}>
          <p className="text-xs font-medium text-[#B8B5AE] dark:text-[#A09E97]">Omzet Hari Ini</p>
          <p className="mt-1.5 font-mono text-[22px] leading-tight font-semibold tracking-[-0.02em] text-white tabular-nums dark:text-[#F5F4F0]">
            Rp 212.500
          </p>
          <p className="mt-2 text-xs text-[#B8B5AE] tabular-nums dark:text-[#A09E97]">
            Margin 19,3% · 6 transaksi
          </p>
        </article>
      </div>

      {/* Kanan Atas (rotate-3): Peringatan stok */}
      <div
        data-hero-card
        className={cn(FLOATING_CARD_HITBOX_CLASS, 'top-6 right-4 2xl:right-8')}
      >
        <article className={cn(FLOATING_LIGHT_CARD_CLASS, 'rotate-3')}>
          <p className="text-xs font-medium text-[#66645E] dark:text-[#A09E97]">Peringatan stok</p>
          <p className="mt-2 text-sm font-semibold text-[#202022] dark:text-[#F5F4F0]">
            Indomie Goreng
          </p>
          <span className="mt-2.5 inline-flex items-center rounded-full bg-[#FEF9C3] px-2.5 py-1 text-[11px] font-medium text-[#854D0E] tabular-nums dark:bg-amber-500/15 dark:text-amber-300">
            Sisa 64 · Perlu restock
          </span>
        </article>
      </div>

      {/* Kanan Bawah (-rotate-2): Alur otomatis */}
      <div
        data-hero-card
        className={cn(FLOATING_CARD_HITBOX_CLASS, 'right-4 bottom-6 2xl:right-8')}
      >
        <article className={cn(FLOATING_LIGHT_CARD_CLASS, '-rotate-2')}>
          <p className="text-xs font-medium text-[#66645E] dark:text-[#A09E97]">Alur otomatis</p>

          <div className="mt-3 flex flex-col items-center gap-1.5">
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
            <span className="inline-flex w-full items-center justify-center rounded-full bg-[#FFF1EB] px-3 py-1.5 text-xs font-medium text-[#F55814] dark:bg-[#F55814]/15 dark:text-[#FF8A54]">
              Tercatat
            </span>
          </div>
        </article>
      </div>
    </div>
  );
}

export default HeroFloatingCards;
