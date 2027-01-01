import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronRight,
  Coffee,
  Lock,
  MessageSquare,
  Package,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Store,
  Truck,
  Utensils,
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import NotaraLogo from '@/components/common/NotaraLogo';
import { BackToTopButton } from '@/components/landing/BackToTopButton';
import { LandingCtaCard } from '@/components/landing/LandingCtaCard';
import { LandingHero } from '@/components/landing/LandingHero';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import { HowItWorksRoadmap } from '@/components/landing/HowItWorksRoadmap';
import { RoughUnderline } from '@/components/landing/RoughUnderline';
import { SecurityControlPanel } from '@/components/landing/SecurityControlPanel';
import { SplitWords } from '@/components/landing/SplitWords';
import { useLandingLenis } from '@/components/landing/useLandingLenis';
import { AppShellSkeleton } from '@/components/ui/PageSkeleton';
import { cn } from '@/lib/utils';

gsap.registerPlugin(ScrollTrigger);

const LIGHT_CARD_HOVER_CLASS =
  'transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-1 hover:border-[#D5D0C7] hover:shadow-[0_12px_28px_rgba(32,32,34,0.07)] dark:hover:border-[#3E3E44] dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.38)] motion-reduce:transition-none motion-reduce:hover:translate-y-0';

const DARK_CARD_HOVER_CLASS =
  'transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(32,32,34,0.22)] dark:hover:shadow-[0_16px_36px_rgba(0,0,0,0.5)] motion-reduce:transition-none motion-reduce:hover:translate-y-0';

const BUSINESS_TYPES = [
  { label: 'Warung Kelontong', icon: Store },
  { label: 'Toko Sembako', icon: Package },
  { label: 'Agen Galon & Gas', icon: Truck },
  { label: 'Kios Jajanan', icon: ShoppingBag },
  { label: 'Warung Kopi', icon: Coffee },
  { label: 'Toko Kebutuhan Harian', icon: ShoppingBasket },
  { label: 'Kios Pulsa & Kuota', icon: Smartphone },
  { label: 'Toko Alat Tulis', icon: BookOpen },
  { label: 'Warung Makan', icon: Utensils },
];

const WORKFLOW_STEPS = [
  {
    number: '01',
    title: 'Ucapkan Perintah',
    description:
      'Cukup tekan tombol mikrofon dan sebutkan transaksi, misalnya "Catat Aqua 600ml laku 5".',
  },
  {
    number: '02',
    title: 'Konfirmasi Sebelum Jalan',
    description:
      'Notara menyusun ringkasan data. Aksi penting seperti kirim pesan supplier atau koreksi besar selalu meminta persetujuan dan PIN keamanan 6 digit.',
  },
  {
    number: '03',
    title: 'Laporan Langsung Jadi',
    description:
      'Omzet, untung bersih, stok tersisa, dan rekap kasbon langsung terbarui otomatis tanpa hitung manual malam hari.',
  },
];

const FAQ_ITEMS = [
  {
    id: 'hp-biasa',
    question: 'Apakah bisa dipakai di HP Android biasa tanpa instal aplikasi berat?',
    answer:
      'Bisa. Notara berjalan langsung di browser HP seperti aplikasi web ringan, dan bisa dipasang ke layar utama kalau mau akses cepat.',
  },
  {
    id: 'keamanan-pin',
    question: 'Bagaimana jika suara salah tangkap atau ada aksi kirim pesan ke supplier?',
    answer:
      'Notara selalu menampilkan pratinjau kartu persetujuan sebelum mengubah data. Untuk aksi sensitif seperti kirim pesanan WA ke supplier, tagih kasbon, atau hapus barang, aplikasi wajib meminta PIN 6 digit pemilik warung.',
  },
  {
    id: 'catat-kasbon',
    question: 'Bagaimana cara mencatat kasbon pelanggan lewat suara?',
    answer:
      'Cukup sebut nama pelanggan, barang, dan kata kasbon, misalnya "Catat kasbon Bu Siti minyak goreng 1". Catatan langsung masuk ke Buku Kasbon lengkap dengan umur utang dan tombol tagih WA.',
  },
  {
    id: 'tanpa-ketik',
    question: 'Apakah tetap bisa mencatat atau mengedit secara manual tanpa suara?',
    answer:
      'Tentu. Setiap halaman tetap menyediakan tombol manual, input ketik perintah teks di panel Notara, dan formulir edit yang cepat dipakai saat warung sedang ramai.',
  },
];

function FaqAccordionItem({ item, isOpen, onToggle }) {
  const triggerId = `landing-faq-trigger-${item.id}`;
  const panelId = `landing-faq-panel-${item.id}`;

  return (
    <div>
      <button
        id={triggerId}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => onToggle(item.id)}
        className={cn(
          'flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-4 text-left transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F55814] motion-reduce:transition-none sm:px-6',
          isOpen
            ? 'bg-[#202022] text-[#FFFFFF] hover:bg-[#2B2B2E] dark:bg-[#F5F4F0] dark:text-[#141415] dark:hover:bg-[#EAE8E2]'
            : 'bg-[#FFFFFF] text-[#202022] hover:bg-[#FBFAF6] dark:bg-[#1C1C1E] dark:text-[#F5F4F0] dark:hover:bg-[#252528]',
        )}
      >
        <span className="text-[15px] leading-snug font-medium">
          {item.question}
        </span>
        <ChevronRight
          className={cn(
            'h-4 w-4 shrink-0 transition-[transform,color] duration-200 motion-reduce:transition-none',
            isOpen
              ? 'rotate-90 text-[#FF7338] dark:text-[#F55814]'
              : 'text-[#66645E] dark:text-[#A09E97]',
          )}
          aria-hidden="true"
        />
      </button>

      <div
        id={panelId}
        role="region"
        aria-labelledby={triggerId}
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-250 ease-out motion-reduce:transition-none',
          isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="overflow-hidden">
          <div className="bg-[#FFFFFF] px-4 py-4 text-sm leading-relaxed text-[#4A4843] dark:bg-[#1C1C1E] dark:text-[#C5C3BC] sm:px-6">
            {item.answer}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingPage() {
  const navigate = useNavigate();
  const { loginDemoMode } = useAuth();
  const { bumpDataVersion, showToast } = useJarvis();

  const pageRef = React.useRef(null);
  const ctaSectionRef = React.useRef(null);
  const footerRef = React.useRef(null);
  const bottomTriggerRefs = React.useMemo(() => [ctaSectionRef, footerRef], []);
  const { scrollToAnchor, scrollToTop } = useLandingLenis();

  const [isEnteringDemo, setIsEnteringDemo] = React.useState(false);
  const [openFaqId, setOpenFaqId] = React.useState(null);

  React.useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      mm.add(
        '(prefers-reduced-motion: no-preference)',
        () => {
          // 1. Hero entrance (jalan langsung saat mount tanpa menunggu scroll)
          const heroTl = gsap.timeline({ defaults: { ease: 'power3.out' } });

          heroTl.from('[data-hero-title] .reveal-word', {
            yPercent: 105,
            opacity: 0,
            duration: 0.65,
            stagger: 0.045,
            ease: 'power3.out',
            clearProps: 'transform,willChange',
          });

          heroTl.from(
            '[data-hero-reveal]',
            {
              y: 16,
              opacity: 0,
              duration: 0.55,
              stagger: 0.08,
              ease: 'power3.out',
              clearProps: 'transform',
            },
            '-=0.35',
          );

          // 2. Judul seksi di bawah Hero (reveal per kata saat di-scroll)
          gsap.utils.toArray('[data-scroll-heading]').forEach((heading) => {
            const words = heading.querySelectorAll('.reveal-word');
            if (!words.length) return;
            gsap.from(words, {
              yPercent: 105,
              opacity: 0,
              duration: 0.65,
              stagger: 0.05,
              ease: 'power3.out',
              clearProps: 'transform,willChange',
              scrollTrigger: {
                trigger: heading,
                start: 'top 85%',
                once: true,
              },
            });
          });

          // 3. Stagger reveal kelompok kartu (matikan CSS transition selama tween agar tidak bentrok dengan Tailwind hover)
          gsap.utils.toArray('[data-reveal-group]').forEach((group) => {
            const items = group.querySelectorAll('[data-reveal-item]');
            if (!items.length) return;
            gsap.set(items, { transition: 'none' });
            gsap.from(items, {
              y: 24,
              opacity: 0,
              duration: 0.6,
              stagger: 0.08,
              ease: 'power2.out',
              clearProps: 'transform,transition',
              scrollTrigger: {
                trigger: group,
                start: 'top 82%',
                once: true,
              },
            });
          });

          // 4. Reveal kontainer tunggal (kartu Keamanan, wadah FAQ Accordion, dan CTA Penutup)
          gsap.utils.toArray('[data-reveal-single]').forEach((el) => {
            gsap.from(el, {
              y: 24,
              opacity: 0,
              duration: 0.6,
              ease: 'power2.out',
              clearProps: 'transform',
              scrollTrigger: {
                trigger: el,
                start: 'top 82%',
                once: true,
              },
            });
          });
        },
        pageRef,
      );
    }, pageRef);

    return () => {
      ctx.revert();
    };
  }, []);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      ScrollTrigger.refresh();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [openFaqId]);

  const handleStartDemo = async () => {
    if (isEnteringDemo) return;
    setIsEnteringDemo(true);
    try {
      await loginDemoMode();
      bumpDataVersion();
      showToast('Mode Demo siap digunakan.', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      showToast(err?.message || 'Gagal membuka Mode Demo. Silakan coba lagi.', 'danger');
      setIsEnteringDemo(false);
    }
  };

  const handleToggleFaq = (faqId) => {
    setOpenFaqId((prev) => (prev === faqId ? null : faqId));
  };

  return (
    <div
      ref={pageRef}
      className="min-h-dvh overflow-x-clip bg-[#FBFAF6] text-[#202022] dark:bg-[#141415] dark:text-[#F5F4F0]"
    >
      {/* Bagian 1: Floating Pill Top Navbar */}
      <LandingNavbar onNavigateAnchor={scrollToAnchor} />

      <main>
        {/* Bagian 2: Hero Section */}
        <LandingHero
          onStartDemo={handleStartDemo}
          isEnteringDemo={isEnteringDemo}
          onNavigateAnchor={scrollToAnchor}
        />

        {/* Bagian 3: Strip Jenis Usaha (Infinite Marquee Minimalis) */}
        <section
          aria-label="Jenis usaha yang didukung"
          className="border-y border-[#E5E2DC] bg-[#FFFFFF]/65 py-8 dark:border-[#2E2E32] dark:bg-[#1C1C1E]/65 sm:py-9"
        >
          <div className="mx-auto max-w-6xl px-4">
            <p className="text-center text-xs font-medium text-[#66645E] dark:text-[#A09E97] sm:text-sm">
              Dirancang khusus untuk operasional harian usaha mikro di Indonesia
            </p>

            <div data-reveal-single className="business-marquee-viewport mt-6">
              <div className="business-marquee-track">
                {[0, 1].map((copyIndex) => (
                  <ul
                    key={copyIndex}
                    aria-hidden={copyIndex === 1 ? 'true' : undefined}
                    className={cn(
                      'flex shrink-0 items-center motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-y-3',
                      copyIndex === 1 && 'business-marquee-clone',
                    )}
                  >
                    {BUSINESS_TYPES.map((item) => {
                      const Icon = item.icon;
                      return (
                        <li
                          key={`${copyIndex}-${item.label}`}
                          className="inline-flex shrink-0 items-center whitespace-nowrap"
                        >
                          <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[#4A4843] transition-colors duration-200 hover:text-[#202022] dark:text-[#A09E97] dark:hover:text-[#F5F4F0] sm:text-sm">
                            <Icon
                              className="h-4 w-4 shrink-0 text-[#66645E]/80 dark:text-[#A09E97]/80"
                              aria-hidden="true"
                            />
                            <span>{item.label}</span>
                          </span>
                          <span
                            aria-hidden="true"
                            className="mx-6 h-1 w-1 shrink-0 rounded-full bg-[#D5D0C7] dark:bg-[#34343A] sm:mx-8"
                          />
                        </li>
                      );
                    })}
                  </ul>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Bagian 4: Fitur Inti (Bento Grid) */}
        <section id="fitur" className="landing-section-fitur scroll-mt-24 py-14 sm:py-20">
          <div className="mx-auto max-w-5xl px-4">
            <div className="mx-auto max-w-2xl text-center">
              <SplitWords
                as="h2"
                data-scroll-heading
                className="font-heading text-3xl leading-[1.08] font-medium tracking-[-0.03em] text-[#202022] dark:text-[#F5F4F0] sm:text-4xl"
              >
                Semua catatan warung beres dalam{' '}
                <RoughUnderline className="font-editorial text-[1.08em] font-normal italic tracking-normal text-[#202022] dark:text-[#F5F4F0]">
                  satu suara
                </RoughUnderline>
              </SplitWords>
              <p className="mt-3 text-sm leading-relaxed text-[#66645E] dark:text-[#A09E97] sm:text-base">
                Dari penjualan tunai, buku kasbon, sampai pantau stok menipis tersusun rapi di
                satu tempat.
              </p>
            </div>

            <div data-reveal-group className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Kartu 1: Kartu Kontras Terbalik (Matte Charcoal di Light Mode, Warm White di Dark Mode) */}
              <div
                data-reveal-item
                className={cn(
                  'flex flex-col justify-between gap-5 rounded-2xl border border-[#202022] bg-[#202022] p-6 text-white dark:border-[#E5E2DC] dark:bg-[#F5F4F0] dark:text-[#141415]',
                  DARK_CARD_HOVER_CLASS,
                )}
              >
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-white dark:text-[#141415]">
                    Catat Penjualan &amp; Laba Otomatis
                  </h3>
                  <p className="text-sm leading-relaxed text-[#B8B5AE] dark:text-[#66645E]">
                    Sebut barang yang laku, Notara langsung menghitung omzet, modal pokok, dan
                    margin harian.
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3.5 dark:border-[#E5E2DC] dark:bg-[#FFFFFF]">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-[#B8B5AE] dark:text-[#66645E]">
                        Omzet Hari Ini
                      </p>
                      <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums dark:text-[#141415] sm:text-2xl">
                        Rp 212.500
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-medium text-[#B8B5AE] dark:text-[#66645E]">
                        Margin
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-white tabular-nums dark:text-[#141415]">
                        19,3%
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Kartu 2: Kasbon Tercatat Rapi */}
              <div
                data-reveal-item
                className={cn(
                  'flex flex-col justify-between gap-5 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-6 dark:border-[#2E2E32] dark:bg-[#1C1C1E]',
                  LIGHT_CARD_HOVER_CLASS,
                )}
              >
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-[#202022] dark:text-[#F5F4F0]">
                    Kasbon Tercatat Rapi
                  </h3>
                  <p className="text-sm leading-relaxed text-[#66645E] dark:text-[#A09E97]">
                    Utang pelanggan tersimpan lengkap dengan tanggal jatuh tempo dan pengingat tagih
                    lewat WhatsApp.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E2DC] bg-[#FBFAF6] px-4 py-3 dark:border-[#2E2E32] dark:bg-[#141415]">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#202022] dark:text-[#F5F4F0]">
                      Bu Siti ·{' '}
                      <span className="font-mono tabular-nums">Rp 45.000</span>
                    </p>
                    <p className="text-xs text-[#66645E] dark:text-[#A09E97]">
                      Minyak Goreng Bimoli 1L, Gula
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#DC2626] dark:bg-[#F87171]"
                      aria-hidden="true"
                    />
                    <span>Lewat 7 hari</span>
                  </span>
                </div>
              </div>

              {/* Kartu 3: Peringatan Stok Menipis */}
              <div
                data-reveal-item
                className={cn(
                  'flex flex-col justify-between gap-5 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-6 dark:border-[#2E2E32] dark:bg-[#1C1C1E]',
                  LIGHT_CARD_HOVER_CLASS,
                )}
              >
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-[#202022] dark:text-[#F5F4F0]">
                    Peringatan Stok Menipis
                  </h3>
                  <p className="text-sm leading-relaxed text-[#66645E] dark:text-[#A09E97]">
                    Stok berkurang otomatis tiap kali ada penjualan. Barang yang hampir habis
                    langsung ditandai lebih awal.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E2DC] bg-[#FBFAF6] px-4 py-3 dark:border-[#2E2E32] dark:bg-[#141415]">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#202022] dark:text-[#F5F4F0]">
                      Minyak Goreng Bimoli 1L
                    </p>
                    <p className="text-xs text-[#66645E] tabular-nums dark:text-[#A09E97]">
                      Sisa 4 pouch · Laku 3/hari
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-[#854D0E] dark:text-[#FCD34D]">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#854D0E] dark:bg-[#FCD34D]"
                      aria-hidden="true"
                    />
                    <span>Perlu restock</span>
                  </span>
                </div>
              </div>

              {/* Kartu 4: Draf Pesanan Supplier via WA */}
              <div
                data-reveal-item
                className={cn(
                  'flex flex-col justify-between gap-5 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-6 dark:border-[#2E2E32] dark:bg-[#1C1C1E]',
                  LIGHT_CARD_HOVER_CLASS,
                )}
              >
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-[#202022] dark:text-[#F5F4F0]">
                    Draf Pesanan Supplier via WA
                  </h3>
                  <p className="text-sm leading-relaxed text-[#66645E] dark:text-[#A09E97]">
                    Notara menyiapkan draf pesan kulakan otomatis ke supplier, siap kirim setelah
                    Anda setujui dengan PIN.
                  </p>
                </div>

                <div className="space-y-2 rounded-xl border border-[#E5E2DC] bg-[#FBFAF6] px-4 py-3 text-xs text-[#202022] dark:border-[#2E2E32] dark:bg-[#141415] dark:text-[#F5F4F0]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#202022] dark:text-[#F5F4F0]">
                      <MessageSquare
                        className="h-3.5 w-3.5 text-[#66645E] dark:text-[#A09E97]"
                        aria-hidden="true"
                      />
                      <span>Agen Tirta Jaya</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#66645E] dark:text-[#A09E97]">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      <span>Butuh PIN</span>
                    </span>
                  </div>
                  <p className="leading-relaxed text-[#66645E] dark:text-[#A09E97]">
                    Pesan Aqua 600ml 2 dus dan Teh Pucuk 350ml 1 dus untuk stok besok pagi.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bagian 5: Cara Kerja & Keamanan */}
        <section id="cara-kerja" className="landing-section-workflow scroll-mt-24 py-14 sm:py-20">
          <div className="mx-auto max-w-5xl px-4">
            <div className="mx-auto max-w-2xl text-center">
              <SplitWords
                as="h2"
                data-scroll-heading
                className="font-heading text-3xl leading-[1.08] font-medium tracking-[-0.03em] text-[#202022] dark:text-[#F5F4F0] sm:text-4xl"
              >
                Tiga langkah ringan dari suara jadi laporan
              </SplitWords>
              <p className="mt-3 text-sm leading-relaxed text-[#66645E] dark:text-[#A09E97] sm:text-base">
                Tetap cepat saat melayani pembeli, tetap aman karena kontrol akhir ada di tangan
                pemilik warung.
              </p>
            </div>

            <HowItWorksRoadmap steps={WORKFLOW_STEPS} />

            <SecurityControlPanel />
          </div>
        </section>

        {/* Bagian 6: FAQ Accordion & CTA Penutup */}
        <section id="faq" className="landing-section-faq scroll-mt-24 py-14 sm:py-20">
          <div className="mx-auto max-w-3xl px-4">
            <div className="text-center">
              <SplitWords
                as="h2"
                data-scroll-heading
                className="font-heading text-3xl leading-[1.08] font-medium tracking-[-0.03em] text-[#202022] dark:text-[#F5F4F0] sm:text-4xl"
              >
                Pertanyaan yang sering ditanyakan
              </SplitWords>
              <p className="mt-3 text-sm text-[#66645E] dark:text-[#A09E97] sm:text-base">
                Ringkas dan jelas sebelum mencoba langsung di warung Anda.
              </p>
            </div>

            <div
              data-reveal-single
              className="mt-8 divide-y divide-[#E5E2DC] overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] dark:divide-[#2E2E32] dark:border-[#2E2E32] dark:bg-[#1C1C1E]"
            >
              {FAQ_ITEMS.map((item) => (
                <FaqAccordionItem
                  key={item.id}
                  item={item}
                  isOpen={openFaqId === item.id}
                  onToggle={handleToggleFaq}
                />
              ))}
            </div>
          </div>

          <div className="mx-auto mt-14 max-w-5xl px-4 sm:mt-20">
            <LandingCtaCard ref={ctaSectionRef} />
          </div>
        </section>
      </main>

      {/* Footer Minimalis */}
      <footer
        ref={footerRef}
        className="border-t border-[#E5E2DC] bg-[#FBFAF6] py-8 dark:border-[#2E2E32] dark:bg-[#141415]"
      >
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 px-4 text-center sm:flex-row sm:text-left">
          <div className="flex flex-col items-center sm:items-start">
            <a
              href="#top"
              onClick={(event) => {
                event.preventDefault();
                scrollToAnchor('#top');
              }}
              aria-label="Notara, kembali ke atas"
              className="inline-flex items-center rounded-md transition-opacity duration-150 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 dark:focus-visible:ring-[#F5F4F0]"
            >
              <NotaraLogo className="h-5 w-auto sm:h-6" />
            </a>
            <p className="mt-2 text-xs text-[#66645E] dark:text-[#A09E97]">
              Buku catatan warung harian berbasis suara.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 text-xs font-medium text-[#66645E] dark:text-[#A09E97]">
            <a
              href="#fitur"
              onClick={(event) => {
                event.preventDefault();
                scrollToAnchor('#fitur');
              }}
              className="hover:text-[#202022] dark:hover:text-[#F5F4F0]"
            >
              Fitur
            </a>
            <a
              href="#cara-kerja"
              onClick={(event) => {
                event.preventDefault();
                scrollToAnchor('#cara-kerja');
              }}
              className="hover:text-[#202022] dark:hover:text-[#F5F4F0]"
            >
              Cara Kerja
            </a>
            <Link to="/login" className="hover:text-[#202022] dark:hover:text-[#F5F4F0]">
              Masuk
            </Link>
            <Link to="/register" className="hover:text-[#202022] dark:hover:text-[#F5F4F0]">
              Daftar
            </Link>
            <Link to="/privacy" className="hover:text-[#202022] dark:hover:text-[#F5F4F0]">
              Kebijakan Privasi
            </Link>
          </div>

          <p className="text-xs text-[#66645E] dark:text-[#A09E97]">2026 Notara</p>
        </div>
      </footer>

      <BackToTopButton targetRefs={bottomTriggerRefs} onScrollToTop={scrollToTop} />

      {isEnteringDemo ? (
        <AppShellSkeleton overlay label="Menyiapkan data contoh warung" />
      ) : null}
    </div>
  );
}

export default LandingPage;
