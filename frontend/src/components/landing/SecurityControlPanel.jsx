import * as React from 'react';
import { Check, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

const AUTO_ADVANCE_MS = 5200;

const SECURITY_PILLARS = [
  {
    id: 'preview',
    number: '01',
    title: 'Pratinjau Sebelum Simpan',
    description:
      'Semua nominal, item, dan stok tampil ringkas untuk dicek sebelum dicatat.',
  },
  {
    id: 'pin',
    number: '02',
    title: 'Verifikasi PIN 6 Digit',
    description:
      'Pengiriman pesan WhatsApp, hapus produk, dan koreksi besar terlindungi PIN pemilik.',
  },
  {
    id: 'audit',
    number: '03',
    title: 'Riwayat Aktivitas Agen',
    description:
      'Setiap tindakan Notara tercatat rapi dengan stempel jam sehingga pemilik selalu pegang kendali.',
  },
];

const AUDIT_LOG_SAMPLES = [
  {
    time: '14:12',
    title: 'Catat penjualan tunai',
    detail: 'Aqua 600ml 5x · Rp 20.000',
    accent: 'safe',
  },
  {
    time: '14:18',
    title: 'Draf PO disetujui via PIN',
    detail: 'Agen Tirta Jaya · 3 dus',
    accent: 'brand',
  },
  {
    time: '14:24',
    title: 'Catat kasbon pelanggan',
    detail: 'Bu Siti · Rp 25.000',
    accent: 'safe',
  },
];

function usePrefersReducedMotion() {
  const [reduced, setReduced] = React.useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event) => setReduced(event.matches);
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    }
    query.addListener(onChange);
    return () => query.removeListener(onChange);
  }, []);

  return reduced;
}

function PreviewConfirmationMock({ prefersReducedMotion }) {
  const [confirmed, setConfirmed] = React.useState(false);

  React.useEffect(() => {
    if (prefersReducedMotion) return undefined;
    const timer = window.setTimeout(() => {
      setConfirmed(true);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [prefersReducedMotion]);

  return (
    <div className="security-panel-enter w-full rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-4 shadow-[0_14px_30px_rgba(32,32,34,0.08)] dark:border-[#2E2E32] dark:bg-[#1C1C1E] dark:shadow-[0_16px_34px_rgba(0,0,0,0.45)] sm:p-5">
      <div className="flex items-start justify-between gap-3 border-b border-dashed border-[#E5E2DC] pb-3 dark:border-[#2E2E32]">
        <div className="min-w-0">
          <p className="font-heading text-[15px] font-medium tracking-[-0.02em] text-[#202022] dark:text-[#F5F4F0]">
            Konfirmasi Catat Penjualan
          </p>
          <p className="mt-0.5 truncate text-xs text-[#66645E] dark:text-[#A09E97]">
            Suara: &ldquo;Catat Aqua 600ml laku 5&rdquo;
          </p>
        </div>
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-medium transition-colors duration-200',
            confirmed
              ? 'text-[#202022] dark:text-[#F5F4F0]'
              : 'text-[#66645E] dark:text-[#A09E97]',
          )}
        >
          {confirmed ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
          <span>{confirmed ? 'Tercatat' : 'Pratinjau'}</span>
        </span>
      </div>

      <div className="mt-3.5 rounded-xl border border-[#ECE8E0] bg-[#FBFAF6] px-3.5 py-3 dark:border-[#2A2A2E] dark:bg-[#141415]">
        <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[#202022] dark:text-[#F5F4F0]">
          <span>Aqua 600ml &times; 5</span>
          <span className="font-mono font-semibold tabular-nums">Rp 20.000</span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#66645E] tabular-nums dark:text-[#A09E97]">
          <span>Pembayaran tunai</span>
          <span>Stok 43 &rarr; 38 botol</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
        <span className="text-xs text-[#66645E] dark:text-[#A09E97]">
          {confirmed ? 'Saldo kas dan stok diperbarui' : 'Data belum disimpan ke kas'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmed(false)}
            className="rounded-[9px] border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#4A4843] transition-colors hover:bg-[#F2EFE9] dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#C5C3BC] dark:hover:bg-[#2E2E32]"
          >
            Ubah
          </button>
          <button
            type="button"
            onClick={() => setConfirmed(true)}
            className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#202022] px-3.5 py-1.5 text-xs font-medium text-white transition-all duration-200 hover:bg-[#363639] dark:bg-[#F5F4F0] dark:text-[#141415] dark:hover:bg-[#E5E2DC]"
          >
            {confirmed ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            <span>{confirmed ? 'Disimpan' : 'Simpan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function PinVerificationMock({ prefersReducedMotion }) {
  const [filledCount, setFilledCount] = React.useState(prefersReducedMotion ? 6 : 2);

  React.useEffect(() => {
    if (prefersReducedMotion) return undefined;
    const timers = [
      window.setTimeout(() => setFilledCount(3), 420),
      window.setTimeout(() => setFilledCount(4), 840),
      window.setTimeout(() => setFilledCount(5), 1260),
      window.setTimeout(() => setFilledCount(6), 1720),
    ];
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [prefersReducedMotion]);

  const isVerified = filledCount >= 6;

  return (
    <div className="security-panel-enter w-full rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-4 shadow-[0_14px_30px_rgba(32,32,34,0.08)] dark:border-[#2E2E32] dark:bg-[#1C1C1E] dark:shadow-[0_16px_34px_rgba(0,0,0,0.45)] sm:p-5">
      <div className="flex items-start justify-between gap-3 border-b border-dashed border-[#E5E2DC] pb-3 dark:border-[#2E2E32]">
        <div className="min-w-0">
          <p className="font-heading text-[15px] font-medium tracking-[-0.02em] text-[#202022] dark:text-[#F5F4F0]">
            Kirim Draf PO ke Agen Tirta Jaya
          </p>
          <p className="mt-0.5 truncate text-xs text-[#66645E] dark:text-[#A09E97]">
            Aqua 600ml 2 dus · Teh Pucuk 1 dus
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-medium text-[#66645E] dark:text-[#A09E97]">
          <Lock className="h-3 w-3" aria-hidden="true" />
          <span>PIN 6 Digit</span>
        </span>
      </div>

      <p className="mt-3.5 text-xs text-[#66645E] dark:text-[#A09E97]">
        Masukkan PIN keamanan pemilik warung
      </p>

      <div className="mt-2.5 grid grid-cols-6 gap-1.5 sm:gap-2" aria-hidden="true">
        {Array.from({ length: 6 }).map((_, index) => {
          const isFilled = index < filledCount;
          const isActiveSlot = index === filledCount && !isVerified;
          const isJustTyped = index === filledCount - 1 && !isVerified;

          return (
            <div
              key={index}
              className={cn(
                'flex h-10 items-center justify-center rounded-[10px] border-[1.5px] font-mono text-base font-semibold transition-all duration-200 sm:h-12 sm:text-lg',
                isActiveSlot
                  ? 'border-[#202022] bg-[#FFFFFF] text-[#202022] shadow-[0_0_0_2px_rgba(32,32,34,0.08)] dark:border-[#F5F4F0] dark:bg-[#252528] dark:text-[#F5F4F0] dark:shadow-[0_0_0_2px_rgba(245,244,240,0.12)]'
                  : isJustTyped
                    ? 'border-[#202022] bg-[#FFFFFF] text-[#202022] dark:border-[#F5F4F0] dark:bg-[#252528] dark:text-[#F5F4F0]'
                    : isFilled
                      ? 'border-[#202022]/75 bg-[#FFFFFF] text-[#202022] dark:border-[#F5F4F0]/55 dark:bg-[#252528] dark:text-[#F5F4F0]'
                      : 'border-[#E5E2DC] bg-[#FBFAF6] text-transparent dark:border-[#2E2E32] dark:bg-[#141415]',
              )}
            >
              {isFilled ? (isJustTyped ? String(index + 1) : '\u2022') : ''}
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 text-xs transition-colors duration-200',
            isVerified
              ? 'font-medium text-[#202022] dark:text-[#F5F4F0]'
              : 'text-[#66645E] dark:text-[#A09E97]',
          )}
        >
          {isVerified ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
          <span>{isVerified ? 'PIN terverifikasi, siap dikirim' : 'Aksi tertahan sampai PIN valid'}</span>
        </span>
        <div className="flex items-center gap-2">
          <span className="rounded-[9px] border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#4A4843] dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#C5C3BC]">
            Batal
          </span>
          <span
            className={cn(
              'rounded-[9px] px-3.5 py-1.5 text-xs font-medium text-white transition-all duration-200',
              isVerified
                ? 'bg-[#F55814] shadow-[0_6px_16px_rgba(245,88,20,0.28)]'
                : 'bg-[#F55814]/55',
            )}
          >
            Setujui
          </span>
        </div>
      </div>
    </div>
  );
}

function AuditTrailMock() {
  return (
    <div className="security-panel-enter w-full rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-4 shadow-[0_14px_30px_rgba(32,32,34,0.08)] dark:border-[#2E2E32] dark:bg-[#1C1C1E] dark:shadow-[0_16px_34px_rgba(0,0,0,0.45)] sm:p-5">
      <div className="flex items-start justify-between gap-3 border-b border-dashed border-[#E5E2DC] pb-3 dark:border-[#2E2E32]">
        <div className="min-w-0">
          <p className="font-heading text-[15px] font-medium tracking-[-0.02em] text-[#202022] dark:text-[#F5F4F0]">
            Log Aktivitas Notara
          </p>
          <p className="mt-0.5 text-xs text-[#66645E] dark:text-[#A09E97]">
            Seluruh tindakan tersimpan kronologis
          </p>
        </div>
        <span className="shrink-0 font-mono text-[11px] font-medium text-[#66645E] dark:text-[#A09E97]">
          Hari ini
        </span>
      </div>

      <div className="mt-3 space-y-2">
        {AUDIT_LOG_SAMPLES.map((log, index) => (
          <div
            key={log.time}
            style={{ animationDelay: `${index * 95}ms` }}
            className="security-row-enter flex items-center justify-between gap-2.5 rounded-xl border border-[#ECE8E0] bg-[#FBFAF6] px-3 py-2 dark:border-[#2A2A2E] dark:bg-[#141415]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className={cn(
                  'h-1.5 w-1.5 shrink-0 rounded-full',
                  log.accent === 'brand'
                    ? 'bg-[#202022] dark:bg-[#F5F4F0]'
                    : 'bg-[#66645E]/55 dark:bg-[#A09E97]/55',
                )}
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[#202022] dark:text-[#F5F4F0]">
                  {log.title}
                </p>
                <p className="truncate text-[11px] text-[#66645E] tabular-nums dark:text-[#A09E97]">
                  {log.detail}
                </p>
              </div>
            </div>
            <span className="shrink-0 font-mono text-[11px] text-[#66645E] tabular-nums dark:text-[#A09E97]">
              {log.time}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2 text-xs text-[#66645E] dark:text-[#A09E97]">
        <span>Pemilik dapat tinjau atau koreksi kapan saja</span>
        <span className="shrink-0 font-mono tabular-nums">3 aktivitas</span>
      </div>
    </div>
  );
}

export function SecurityControlPanel() {
  const containerRef = React.useRef(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [isPaused, setIsPaused] = React.useState(false);
  const [isInView, setIsInView] = React.useState(false);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver !== 'function') {
      setIsInView(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const shouldAutoCycle = !prefersReducedMotion && !isPaused && isInView;

  React.useEffect(() => {
    if (!shouldAutoCycle) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SECURITY_PILLARS.length);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [shouldAutoCycle, activeIndex]);

  const activePillar = SECURITY_PILLARS[activeIndex];

  const handleKeyDown = (event, index) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      setActiveIndex((index + 1) % SECURITY_PILLARS.length);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setActiveIndex((index - 1 + SECURITY_PILLARS.length) % SECURITY_PILLARS.length);
    }
  };

  return (
    <div
      ref={containerRef}
      id="keamanan"
      data-reveal-single
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(event) => {
        if (!containerRef.current?.contains(event.relatedTarget)) {
          setIsPaused(false);
        }
      }}
      className="mt-12 scroll-mt-24 rounded-[22px] border border-[#E5E2DC] bg-[#FFFFFF] p-4 shadow-[0_12px_32px_rgba(32,32,34,0.05)] dark:border-[#2E2E32] dark:bg-[#1C1C1E] dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] sm:mt-16 sm:p-5"
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.02fr_1fr] lg:gap-5">
        {/* Kolom Kiri: 3 Tab Lapisan Keamanan Interaktif */}
        <div
          role="tablist"
          aria-label="Lapisan keamanan Notara"
          className="flex flex-col gap-2.5"
        >
          {SECURITY_PILLARS.map((pillar, index) => {
            const isActive = index === activeIndex;
            const tabId = `security-tab-${pillar.id}`;
            const panelId = `security-panel-${pillar.id}`;

            return (
              <button
                key={pillar.id}
                id={tabId}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={panelId}
                onClick={() => setActiveIndex(index)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                className={cn(
                  'relative overflow-hidden rounded-2xl border px-4 py-3.5 text-left transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F55814] motion-reduce:transition-none sm:px-5 sm:py-4',
                  isActive
                    ? 'border-[#202022] bg-[#202022] text-[#FFFFFF] shadow-[0_10px_24px_rgba(32,32,34,0.14)] dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#141415] dark:shadow-[0_10px_24px_rgba(0,0,0,0.42)]'
                    : 'border-[#ECE8E0] bg-[#FBFAF6] text-[#202022] hover:border-[#D5D0C7] hover:bg-[#F5F2EB] dark:border-[#2A2A2E] dark:bg-[#141415] dark:text-[#F5F4F0] dark:hover:border-[#3A3A40] dark:hover:bg-[#222225]',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-heading text-[15px] font-medium tracking-[-0.02em] sm:text-base">
                    {pillar.title}
                  </span>
                  <span
                    aria-hidden={isActive ? 'true' : undefined}
                    className={cn(
                      'shrink-0 font-mono text-[11px] font-semibold tracking-wide text-[#66645E] transition-opacity duration-200 dark:text-[#A09E97]',
                      isActive ? 'opacity-0' : 'opacity-100',
                    )}
                  >
                    {pillar.number}
                  </span>
                </div>

                <p
                  className={cn(
                    'mt-1.5 text-xs leading-relaxed sm:text-[13px]',
                    isActive
                      ? 'text-[#C5C3BC] dark:text-[#52504B]'
                      : 'text-[#66645E] dark:text-[#A09E97]',
                  )}
                >
                  {pillar.description}
                </p>

                {/* Indikator progress tipis di tepi bawah tab aktif */}
                {isActive ? (
                  <span
                    key={`progress-${pillar.id}-${shouldAutoCycle ? 'run' : 'idle'}`}
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none absolute right-0 bottom-0 left-0 h-[3px] origin-left bg-[#F55814]',
                      shouldAutoCycle ? 'security-progress-bar' : 'scale-x-100',
                    )}
                    style={
                      shouldAutoCycle
                        ? { animationDuration: `${AUTO_ADVANCE_MS}ms` }
                        : undefined
                    }
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Kolom Kanan: Stage Live Mini-Preview Antarmuka Notara */}
        <div
          id={`security-panel-${activePillar.id}`}
          role="tabpanel"
          aria-labelledby={`security-tab-${activePillar.id}`}
          className="security-stage-dots relative flex min-h-[268px] items-center justify-center overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FBFAF6] p-4 dark:border-[#2E2E32] dark:bg-[#141415] sm:min-h-[286px] sm:p-6"
        >
          {activePillar.id === 'preview' ? (
            <PreviewConfirmationMock
              key="preview"
              prefersReducedMotion={prefersReducedMotion}
            />
          ) : null}
          {activePillar.id === 'pin' ? (
            <PinVerificationMock
              key="pin"
              prefersReducedMotion={prefersReducedMotion}
            />
          ) : null}
          {activePillar.id === 'audit' ? <AuditTrailMock key="audit" /> : null}
        </div>
      </div>
    </div>
  );
}

export default SecurityControlPanel;
