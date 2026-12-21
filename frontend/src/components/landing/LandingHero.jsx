import * as React from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { HeroFloatingCards } from '@/components/landing/HeroFloatingCards';
import { SplitWords } from '@/components/landing/SplitWords';

export function LandingHero({ onStartDemo, isEnteringDemo = false, onNavigateAnchor }) {
  const handleScrollToHowItWorks = (event) => {
    if (typeof onNavigateAnchor === 'function') {
      event.preventDefault();
      onNavigateAnchor('#cara-kerja');
      return;
    }
    const target = document.getElementById('cara-kerja');
    if (!target) return;
    event.preventDefault();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  return (
    <section
      id="top"
      className="landing-hero-atmosphere relative overflow-x-clip pt-16 pb-20 sm:pt-24 sm:pb-24 lg:pt-24 lg:pb-28"
    >
      <div className="relative mx-auto flex max-w-[1360px] items-center justify-center px-4 sm:px-6 xl:min-h-[520px]">
        {/* 4 Kartu Mini Melayang di Sisi Kiri & Kanan (Desktop >= 1280px) */}
        <HeroFloatingCards />

        {/* Konten Editorial Terpusat */}
        <div className="relative z-10 mx-auto w-full max-w-3xl text-center xl:max-w-[680px] 2xl:max-w-3xl">
          <SplitWords
            as="h1"
            data-hero-title
            className="mx-auto max-w-[630px] font-heading text-4xl leading-[1.08] font-medium tracking-[-0.03em] text-[#202022] [text-wrap:balance] sm:text-5xl lg:text-[62px]"
          >
            Catat penjualan &amp; cek stok, cukup{' '}
            <span className="font-editorial text-[1.07em] font-normal italic tracking-normal text-[#202022] underline decoration-[#F55814]/40 decoration-[2px] underline-offset-[0.14em]">
              ngomong
            </span>{' '}
            ke{' '}
            <span className="font-editorial text-[1.07em] font-normal italic tracking-normal text-[#F55814]">
              Notara.
            </span>
          </SplitWords>

          <p
            data-hero-reveal
            className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#66645E] sm:text-lg"
          >
            Kelola kasir, kasbon, dan stok barang warung lewat perintah suara. Tanpa ribet
            mengetik, catatan langsung tersusun otomatis.
          </p>

          {/* Action Bar Tengah (Interactive Pill Bar) */}
          <div data-hero-reveal className="mt-8 flex flex-col items-center">
            <div className="group mx-auto flex w-full max-w-md items-center justify-between gap-2 rounded-full border border-[#E5E2DC] bg-[#FFFFFF] p-1.5 pl-5 shadow-[0_8px_28px_rgba(32,32,34,0.06)] transition-[border-color,box-shadow] duration-200 hover:border-[#D5D0C7] hover:shadow-[0_12px_32px_rgba(32,32,34,0.09)]">
              <button
                type="button"
                onClick={onStartDemo}
                disabled={isEnteringDemo}
                className="min-w-0 flex-1 truncate rounded-full py-2 text-left text-sm text-[#66645E] transition-colors duration-150 hover:text-[#202022] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] disabled:pointer-events-none disabled:opacity-70"
              >
                &ldquo;Catat Aqua 600ml laku 5...&rdquo;
              </button>

              <button
                type="button"
                onClick={onStartDemo}
                disabled={isEnteringDemo}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#F55814] px-5 py-2.5 text-sm font-medium text-white transition-colors duration-200 hover:bg-[#202022] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-70"
              >
                <span>{isEnteringDemo ? 'Menyiapkan...' : 'Coba Demo'}</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </button>
            </div>

            <a
              href="#cara-kerja"
              onClick={handleScrollToHowItWorks}
              className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-[#66645E] transition-colors duration-200 hover:text-[#202022] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022]"
            >
              <span>Lihat Cara Kerja</span>
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

export default LandingHero;
