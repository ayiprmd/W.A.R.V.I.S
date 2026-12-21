import * as React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Mic } from 'lucide-react';
import { OrangePushpinSvg } from '@/components/landing/OrangePushpinSvg';
import { SplitWords } from '@/components/landing/SplitWords';

/**
 * Kartu CTA Penutup Landing Page bergaya Editorial Split (kontras terbalik:
 * Matte Charcoal #202022 di Light Mode, Warm White #F5F4F0 di Dark Mode)
 * dengan pratinjau kertas catatan (sticky note) berpaku pin oranye.
 */
export function LandingCtaCard({ ref }) {
  return (
    <div
      ref={ref}
      data-reveal-single
      className="landing-cta-atmosphere relative overflow-hidden rounded-[28px] border border-[#2E2E32] text-white dark:border-[#E5E2DC] dark:text-[#141415]"
    >
      {/* Pola grid arsitektural natural yang memudar halus ke tepi */}
      <div
        aria-hidden="true"
        className="landing-cta-grid pointer-events-none absolute inset-0 z-0"
      />

      <div className="relative z-10 grid grid-cols-1 items-center gap-8 px-6 py-10 sm:px-10 sm:py-12 lg:grid-cols-[1.12fr_0.88fr] lg:gap-10 lg:px-12 lg:py-14">
        {/* Kolom Kiri: Copy Editorial + Aksi Utama */}
        <div className="text-center lg:text-left">
          <SplitWords
            as="h2"
            data-scroll-heading
            className="mx-auto max-w-xl font-heading text-3xl leading-[1.08] font-medium tracking-[-0.03em] text-[#F5F4F0] [text-wrap:balance] dark:text-[#141415] sm:text-4xl lg:mx-0 lg:text-[42px]"
          >
            Siap bereskan catatan warung{' '}
            <span className="font-editorial text-[1.07em] font-normal italic tracking-normal text-[#F5F4F0] dark:text-[#141415]">
              hari ini?
            </span>
          </SplitWords>

          <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-[#A09E97] dark:text-[#66645E] sm:text-base lg:mx-0">
            Buka akun toko baru dalam hitungan menit, atau masuk ke warung Anda sekarang. Semua
            omzet, stok, dan kasbon langsung rapi dari satu suara.
          </p>

          <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center lg:justify-start">
            <Link
              to="/register"
              className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#F55814] px-6 py-3 text-[15px] font-semibold text-white transition-colors duration-150 hover:bg-[#D9480A] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F4F0] focus-visible:ring-offset-2 focus-visible:ring-offset-[#202022] dark:focus-visible:ring-[#202022] dark:focus-visible:ring-offset-[#F5F4F0]"
            >
              <span>Daftar Toko</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>

            <Link
              to="/login"
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] px-6 py-3 text-[15px] font-semibold text-[#F5F4F0] transition-colors duration-150 hover:bg-[#F5F4F0] hover:text-[#141415] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F4F0] focus-visible:ring-offset-2 focus-visible:ring-offset-[#202022] dark:border-[#E5E2DC] dark:bg-[#FFFFFF] dark:text-[#202022] dark:hover:bg-[#202022] dark:hover:text-[#FFFFFF] dark:focus-visible:ring-[#202022] dark:focus-visible:ring-offset-[#F5F4F0]"
            >
              Masuk
            </Link>
          </div>

          <p className="mt-6 text-xs text-[#A09E97] dark:text-[#66645E]">
            Gratis dicoba · Berjalan di browser HP &amp; laptop · Dilindungi PIN 6 digit
          </p>
        </div>

        {/* Kolom Kanan: Pratinjau Perintah Suara -> Kertas Catatan Berpin Oranye */}
        <div aria-hidden="true" className="mx-auto w-full max-w-md lg:mx-0 lg:ml-auto">
          {/* Baris Perintah Suara Netral */}
          <div className="mb-7 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 dark:border-[#E5E2DC] dark:bg-[#FFFFFF]">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#F5F4F0] dark:bg-[#F2EFE9] dark:text-[#202022]">
              <Mic className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-[#A09E97] dark:text-[#66645E]">
                Perintah suara warung
              </p>
              <p className="truncate text-[13px] font-medium text-[#F5F4F0] dark:text-[#202022]">
                &ldquo;Indomie laku 10, kasbon Pak Budi 15rb&rdquo;
              </p>
            </div>
          </div>

          {/* Kertas Notes (Memo Warung) dengan Pushpin Oranye di Atas & Lipatan Kertas */}
          <div className="relative origin-top transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:rotate-[1.5deg] lg:hover:rotate-0">
            {/* Pushpin Oranye Menancap di Tengah Atas Kertas */}
            <OrangePushpinSvg className="pointer-events-none absolute -top-5 left-1/2 z-20 h-11 w-9 -translate-x-1/2 drop-shadow-[0_4px_6px_rgba(32,32,34,0.22)]" />

            <div
              className="relative overflow-hidden rounded-tl-[6px] rounded-tr-[6px] rounded-bl-[6px] border border-[#E5E2DC] bg-[#FFFDF8] px-5 pt-6 pb-5 text-[#202022] shadow-[0_14px_30px_rgba(0,0,0,0.24)] dark:shadow-[0_12px_26px_rgba(32,32,34,0.12)]"
              style={{
                clipPath:
                  'polygon(0 0, 100% 0, 100% calc(100% - 22px), calc(100% - 22px) 100%, 0 100%)',
              }}
            >
              {/* Garis buku catatan halus di latar kertas */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-60"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, rgba(229, 226, 220, 0.72) 31px, rgba(229, 226, 220, 0.72) 32px)',
                  backgroundPosition: '0 22px',
                }}
              />

              <div className="relative z-10">
                <div className="flex items-baseline justify-between gap-2 border-b border-dashed border-[#D5D0C7] pb-2.5">
                  <div>
                    <p className="font-heading text-[13px] font-semibold tracking-[-0.01em] text-[#202022]">
                      Notara · Buku Kas
                    </p>
                    <p className="text-[11px] text-[#66645E]">Catatan otomatis</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#66645E]">Baru saja</span>
                </div>

                <div className="mt-3 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#202022]">
                        Indomie Goreng × 10
                      </p>
                      <p className="text-[11px] text-[#66645E] tabular-nums">
                        Penjualan tunai · Sisa stok 54
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold text-[#202022] tabular-nums">
                      +Rp 35.000
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-3 border-t border-dashed border-[#E5E2DC] pt-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#202022]">
                        Kasbon · Pak Budi
                      </p>
                      <p className="text-[11px] text-[#66645E]">Masuk Buku Kasbon</p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold text-[#202022] tabular-nums">
                      Rp 15.000
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-baseline justify-between gap-2 border-t border-[#D5D0C7] pt-3 pr-4">
                  <span className="text-[11px] font-medium text-[#66645E]">
                    Omzet tercatat hari ini
                  </span>
                  <span className="font-mono text-sm font-bold text-[#202022] tabular-nums">
                    Rp 247.500
                  </span>
                </div>
              </div>

              {/* Lipatan sudut kertas kanan bawah (dog-ear note) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bottom-0 h-[22px] w-[22px] rounded-tl-[3px] border-t border-l border-[#DED9CE] bg-[#EFECE3]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default LandingCtaCard;
