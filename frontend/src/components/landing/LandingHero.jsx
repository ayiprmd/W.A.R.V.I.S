import * as React from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { HeroFloatingCards } from '@/components/landing/HeroFloatingCards';
import { RoughUnderline } from '@/components/landing/RoughUnderline';
import { SplitWords } from '@/components/landing/SplitWords';
import { useTypewriter } from '@/hooks/useTypewriter';

const HERO_VOICE_EXAMPLES = [
  '"Catat Aqua 600ml laku 5"',
  '"Bu Siti kasbon 25 ribu"',
  '"Cek stok Indomie yang menipis"',
  '"Berapa omzet hari ini?"',
  '"Catat restock minyak 1 dus"',
];

export function LandingHero({ onStartDemo, isEnteringDemo = false, onNavigateAnchor }) {
  const {
    displayText: voicePreviewText,
    fullText: voiceFullExample,
    prefersReducedMotion: isReducedMotion,
  } = useTypewriter(HERO_VOICE_EXAMPLES, {
    typeSpeed: 48,
    deleteSpeed: 28,
    holdDuration: 1800,
    nextPhraseDelay: 260,
  });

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
            className="mx-auto max-w-[630px] font-heading text-4xl leading-[1.08] font-medium tracking-[-0.03em] text-[#202022] [text-wrap:balance] dark:text-[#F5F4F0] sm:text-5xl lg:text-[62px]"
          >
            Catat penjualan &amp; cek stok, cukup{' '}
            <span className="font-editorial text-[1.07em] font-normal italic tracking-normal text-[#202022] dark:text-[#F5F4F0]">
              ngomong
            </span>{' '}
            ke{' '}
            <RoughUnderline
              initialDelay={0.58}
              className="font-editorial text-[1.07em] font-normal italic tracking-normal text-[#F55814]"
            >
              Notara.
            </RoughUnderline>
          </SplitWords>

          <p
            data-hero-reveal
            className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#66645E] dark:text-[#A09E97] sm:text-lg"
          >
            Kelola kasir, kasbon, dan stok barang warung lewat perintah suara. Tanpa ribet
            mengetik, catatan langsung tersusun otomatis.
          </p>

          {/* Action Bar Tengah: Display Pil Non-Interaktif + Tombol Coba Demo */}
          <div data-hero-reveal className="mt-8 flex flex-col items-center">
            <div
              data-hero-pill-bar
              className="mx-auto flex w-full max-w-md cursor-default select-none items-center justify-between gap-2 rounded-full border border-[#E5E2DC] bg-[#FFFFFF] p-1.5 pl-4 shadow-[0_8px_28px_rgba(32,32,34,0.06)] dark:border-[#2E2E32] dark:bg-[#1C1C1E] dark:shadow-[0_8px_28px_rgba(0,0,0,0.38)] sm:pl-5"
            >
              <div
                data-hero-pill-display
                className="flex min-h-[1.5rem] min-w-0 flex-1 cursor-default select-none items-center overflow-hidden whitespace-nowrap text-left text-[13px] text-[#66645E] dark:text-[#A09E97] sm:text-sm"
              >
                <span className="sr-only">{voiceFullExample}</span>
                <span
                  aria-hidden="true"
                  className="inline-flex max-w-full items-center overflow-hidden whitespace-nowrap"
                >
                  <span className="truncate">{voicePreviewText}</span>
                  {!isReducedMotion ? (
                    <span className="animate-typewriter-cursor ml-0.5 inline-block h-[1em] w-[2px] shrink-0 rounded-full bg-[#F55814] align-middle" />
                  ) : null}
                </span>
              </div>

              <button
                type="button"
                onClick={onStartDemo}
                disabled={isEnteringDemo}
                className="group inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#F55814] px-4 py-2.5 text-sm font-medium text-white transition-colors duration-200 hover:bg-[#202022] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-70 dark:hover:bg-[#F5F4F0] dark:hover:text-[#141415] dark:focus-visible:ring-[#F5F4F0] sm:px-5"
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
              className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-[#66645E] transition-colors duration-200 hover:text-[#202022] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] dark:text-[#A09E97] dark:hover:text-[#F5F4F0] dark:focus-visible:ring-[#F5F4F0]"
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
