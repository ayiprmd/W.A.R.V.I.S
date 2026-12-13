import * as React from 'react';
import { HeroMockupTilt } from '@/components/landing/HeroMockupTilt';
import { RoughUnderline } from '@/components/landing/RoughUnderline';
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
      className="landing-hero-atmosphere relative overflow-x-clip pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-16 lg:pb-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Kolom Kiri: Judul, Deskripsi & 2 Tombol Sejajar */}
          <div className="text-left lg:col-span-6">
            <SplitWords
              as="h1"
              data-hero-title
              className="font-editorial text-[36px] leading-[1.12] font-normal tracking-[-0.02em] text-[#202022] sm:text-5xl lg:text-[52px] xl:text-[56px]"
            >
              Catat penjualan &amp; cek stok, cukup ngomong ke{' '}
              <RoughUnderline
                variant="underline"
                className="font-sans font-bold tracking-tight text-[#F55814]"
              >
                W.A.R.V.I.S.
              </RoughUnderline>
            </SplitWords>

            <p
              data-hero-reveal
              className="mt-6 max-w-xl text-base leading-relaxed text-[#66645E] sm:text-lg"
            >
              Kelola kasir, kasbon, dan stok barang warung lewat perintah suara.{' '}
              <strong className="font-semibold text-[#202022]">
                Tanpa ribet mengetik, catatan langsung tersusun otomatis.
              </strong>
            </p>

            <p
              data-hero-reveal
              className="mt-3 max-w-xl text-sm leading-relaxed text-[#66645E]"
            >
              Dirancang untuk warung kelontong, toko sembako, dan usaha harian di Indonesia.
            </p>

            <div data-hero-reveal className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onStartDemo}
                disabled={isEnteringDemo}
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#F55814] px-5 py-3 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#D9480A] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-70"
              >
                {isEnteringDemo ? 'Menyiapkan Demo...' : 'Coba Demo'}
              </button>

              <a
                href="#cara-kerja"
                onClick={handleScrollToHowItWorks}
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#E5E2DC] bg-[#FFFFFF]/85 px-5 py-3 text-sm font-medium text-[#202022] transition-all duration-150 hover:bg-[#FFFFFF] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2"
              >
                Lihat Cara Kerja
              </a>
            </div>
          </div>

          {/* Kolom Kanan: Mockup iPhone 3D Tilt (Khusus Desktop >= 1024px) */}
          <div className="hidden items-center justify-center lg:col-span-6 lg:flex">
            <div data-hero-mockup className="flex w-full items-center justify-center">
              <HeroMockupTilt />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default LandingHero;
