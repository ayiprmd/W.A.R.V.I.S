import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Coffee,
  History,
  Lock,
  MessageSquare,
  Package,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Store,
  Truck,
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { BackToTopButton } from '@/components/landing/BackToTopButton';
import { LandingHero } from '@/components/landing/LandingHero';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import { HowItWorksRoadmap } from '@/components/landing/HowItWorksRoadmap';
import { RoughUnderline } from '@/components/landing/RoughUnderline';
import { SplitWords } from '@/components/landing/SplitWords';
import { useLandingLenis } from '@/components/landing/useLandingLenis';
import { Badge } from '@/components/ui/badge';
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

const GUARDRAIL_ITEMS = [
  {
    icon: ShieldCheck,
    title: 'Pratinjau Sebelum Simpan',
    description: 'Semua nominal, item, dan stok tampil ringkas untuk dicek sebelum dicatat.',
  },
  {
    icon: Lock,
    title: 'Verifikasi PIN 6 Digit',
    description: 'Pengiriman pesan WhatsApp, hapus produk, dan koreksi besar terlindungi PIN.',
  },
  {
    icon: History,
    title: 'Riwayat Aktivitas Agen',
    description: 'Setiap tindakan Notara tercatat rapi sehingga pemilik warung selalu pegang kendali.',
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
        className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-4 text-left transition-colors duration-150 hover:bg-[#FBFAF6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#202022] dark:hover:bg-[#252528] dark:focus-visible:ring-[#F5F4F0] sm:px-6"
      >
        <span className="text-[15px] leading-snug font-medium text-[#202022] dark:text-[#F5F4F0]">
          {item.question}
        </span>
        <ChevronRight
          className={cn(
            'h-4 w-4 shrink-0 transition-[transform,color] duration-200 motion-reduce:transition-none',
            isOpen
              ? 'rotate-90 text-[#F55814] dark:text-[#FF7338]'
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
          'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
          isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <div className="border-t border-[#E5E2DC]/60 bg-[#FBFAF6]/60 px-4 pt-3 pb-4 text-sm leading-relaxed text-[#66645E] dark:border-[#2E2E32]/80 dark:bg-[#141415]/60 dark:text-[#A09E97] sm:px-6">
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

          const heroCards = pageRef.current?.querySelectorAll('[data-hero-card]');
          if (heroCards?.length) {
            heroTl.from(
              heroCards,
              {
                y: 20,
                opacity: 0,
                scale: 0.96,
                duration: 0.65,
                stagger: 0.08,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
              },
              '-=0.4',
            );
          }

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

        {/* Bagian 3: Strip Jenis Usaha */}
        <section
          aria-label="Jenis usaha yang didukung"
          className="border-y border-[#E5E2DC] bg-[#FFFFFF]/65 py-8 dark:border-[#2E2E32] dark:bg-[#1C1C1E]/65 sm:py-10"
        >
          <div className="mx-auto max-w-5xl px-4">
            <p className="text-center text-xs font-medium text-[#66645E] dark:text-[#A09E97] sm:text-sm">
              Dirancang khusus untuk operasional harian usaha mikro di Indonesia
            </p>
            <div
              data-reveal-group
              className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
            >
              {BUSINESS_TYPES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    data-reveal-item
                    className={cn(
                      'flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#E5E2DC]/80 bg-[#FFFFFF] px-3 py-2.5 text-center dark:border-[#2E2E32] dark:bg-[#1C1C1E]',
                      LIGHT_CARD_HOVER_CLASS,
                    )}
                  >
                    <Icon
                      className="h-4 w-4 shrink-0 text-[#66645E] dark:text-[#A09E97]"
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-medium text-[#202022] dark:text-[#F5F4F0]">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bagian 4: Fitur Inti (Bento Grid) */}
        <section id="fitur" className="scroll-mt-24 py-14 sm:py-20">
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
              {/* Kartu 1: Hero Gelap Matte Charcoal */}
              <div
                data-reveal-item
                className={cn(
                  'flex flex-col justify-between gap-5 rounded-2xl border border-[#202022] bg-[#202022] p-6 text-white dark:border-[#3A3A40] dark:bg-[#242428]',
                  DARK_CARD_HOVER_CLASS,
                )}
              >
                <div className="space-y-2">
                  <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-[#FFE2D2]">
                    Ringkasan Otomatis
                  </span>
                  <h3 className="text-lg font-semibold text-white dark:text-[#F5F4F0]">
                    Catat Penjualan &amp; Laba Otomatis
                  </h3>
                  <p className="text-sm leading-relaxed text-[#B8B5AE] dark:text-[#A09E97]">
                    Sebut barang yang laku, Notara langsung menghitung omzet, modal pokok, dan
                    margin harian.
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-[#B8B5AE] dark:text-[#A09E97]">
                        Omzet Hari Ini
                      </p>
                      <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums dark:text-[#F5F4F0] sm:text-2xl">
                        Rp 212.500
                      </p>
                    </div>
                    <span className="inline-flex items-center rounded-full bg-[#FFF1EB] px-2.5 py-1 font-mono text-xs font-semibold text-[#B83B06] tabular-nums dark:bg-[#F55814]/20 dark:text-[#FF8A54]">
                      Margin 19,3%
                    </span>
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
                  <Badge variant="critical">Lewat 7 hari</Badge>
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
                  <Badge variant="critical">Perlu restock</Badge>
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

                <div className="space-y-2 rounded-xl bg-[#F2EFE9] p-3.5 text-xs text-[#202022] dark:bg-[#252528] dark:text-[#F5F4F0]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#202022] dark:text-[#F5F4F0]">
                      <MessageSquare
                        className="h-3.5 w-3.5 text-[#F55814] dark:text-[#FF7338]"
                        aria-hidden="true"
                      />
                      <span>Agen Tirta Jaya</span>
                    </span>
                    <Badge variant="high">Butuh PIN</Badge>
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
        <section id="cara-kerja" className="scroll-mt-24 py-14 sm:py-20">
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

            <div
              id="keamanan"
              data-reveal-single
              className="mt-12 scroll-mt-24 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-5 dark:border-[#2E2E32] dark:bg-[#1C1C1E] sm:mt-16 sm:p-6"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {GUARDRAIL_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-start gap-3">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EB] text-[#F55814] dark:bg-[#F55814]/15 dark:text-[#FF7338]">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#202022] dark:text-[#F5F4F0]">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#66645E] dark:text-[#A09E97]">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Bagian 6: FAQ Accordion & CTA Penutup */}
        <section id="faq" className="scroll-mt-24 py-14 sm:py-20">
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
            <div
              ref={ctaSectionRef}
              data-reveal-single
              className="landing-cta-atmosphere rounded-3xl border border-[#E5E2DC] px-6 py-12 text-center dark:border-[#2E2E32] sm:px-10 sm:py-16"
            >
              <SplitWords
                as="h2"
                data-scroll-heading
                className="mx-auto max-w-2xl font-heading text-3xl leading-[1.08] font-medium tracking-[-0.03em] text-[#202022] dark:text-[#F5F4F0] sm:text-4xl"
              >
                Siap bereskan catatan warung hari ini?
              </SplitWords>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#66645E] dark:text-[#A09E97] sm:text-base">
                Buka akun toko baru dalam hitungan menit, atau masuk ke warung Anda sekarang.
              </p>

              <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                <Link
                  to="/register"
                  className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#F55814] px-6 py-3 text-[15px] font-semibold text-white transition-all duration-150 hover:bg-[#D9480A] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 dark:hover:bg-[#FF6A2B] dark:focus-visible:ring-[#F5F4F0]"
                >
                  Daftar Toko
                </Link>

                <Link
                  to="/login"
                  className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#E5E2DC] bg-[#FFFFFF] px-6 py-3 text-[15px] font-semibold text-[#202022] transition-all duration-150 hover:bg-[#F2EFE9] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#F5F4F0] dark:hover:bg-[#2E2E32] dark:focus-visible:ring-[#F5F4F0]"
                >
                  Masuk
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer Minimalis */}
      <footer
        ref={footerRef}
        className="border-t border-[#E5E2DC] bg-[#FBFAF6] py-8 dark:border-[#2E2E32] dark:bg-[#141415]"
      >
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 px-4 text-center sm:flex-row sm:text-left">
          <div>
            <p className="font-heading text-sm font-semibold tracking-[-0.02em] text-[#202022] dark:text-[#F5F4F0]">
              Notara · Asisten Usaha
            </p>
            <p className="mt-1 text-xs text-[#66645E] dark:text-[#A09E97]">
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
