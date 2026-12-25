import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AudioWaveform,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Mic,
  Package,
  ReceiptText,
  Users,
} from 'lucide-react';
import { dashboardService } from '@/services/api';
import { useJarvis } from '@/context/JarvisContext';
import { AnimatedCounter } from '@/components/ui/AnimatedCounter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { JarvisMascot } from '@/components/global/JarvisMascot';
import {
  cn,
  formatRupiah,
  formatTimeWIB,
  getTimeGreeting,
} from '@/lib/utils';

const HOME_QUICK_PROMPTS = [
  'Catat Aqua 600ml laku 5',
  'Cek stok yang menipis',
  'Cek kasbon jatuh tempo',
  'Buat pesanan restock',
];

function summarizeTransaction(trx) {
  const displayType = trx.displayType || trx.type;
  if (displayType === 'kasbon_payment') {
    return `Pelunasan kasbon · ${trx.customerName || 'Pelanggan'}`;
  }
  if (displayType === 'kasbon_money') {
    return `Pinjam uang · ${trx.customerName || 'Pelanggan'}`;
  }
  if (Array.isArray(trx.items) && trx.items.length > 0) {
    const first = `${trx.items[0].productName} (${trx.items[0].qty}x)`;
    if (trx.items.length === 1) return first;
    return `${first}, +${trx.items.length - 1} barang lain`;
  }
  return trx.note || trx.code;
}

function getPaymentBadge(trx) {
  const displayType = trx.displayType || trx.type;
  const displayStatus = trx.displayStatus || trx.status;
  if (displayStatus === 'cancelled') {
    return { variant: 'neutral', label: 'Dibatalkan' };
  }
  if (displayType === 'sale_kasbon' || displayType === 'kasbon_money') {
    return { variant: 'warning', label: 'Kasbon' };
  }
  if (displayType === 'kasbon_payment') {
    return { variant: 'safe', label: 'Lunas' };
  }
  return { variant: 'safe', label: 'Tunai' };
}

function HomeSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat data beranda">
      {/* 4 Metric Card Skeletons */}
      <div className="grid w-full grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="min-w-0 rounded-xl border border-border bg-card p-4"
          >
            <div className="h-3 w-20 max-w-full rounded-xs bg-muted animate-skeleton" />
            <div className="mt-3 h-6 w-28 max-w-full rounded-xs bg-muted animate-skeleton" />
            <div className="mt-2 h-3 w-24 max-w-full rounded-xs bg-muted animate-skeleton" />
          </div>
        ))}
      </div>

      {/* 3 Blok Utama: Kartu Komando Jarvis + Perlu Perhatian + Transaksi Terakhir Skeleton */}
      <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-12 lg:grid-rows-[max-content_1fr] lg:items-start lg:gap-6">
        <div className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6 lg:col-span-7 lg:col-start-1 lg:row-start-1">
          <div className="h-5 w-48 max-w-full rounded-xs bg-muted animate-skeleton" />
          <div className="mt-2 h-4 w-64 max-w-full rounded-xs bg-muted animate-skeleton" />
          <div className="mt-4 h-12 w-full rounded-md bg-muted animate-skeleton" />
        </div>

        <div className="min-w-0 rounded-xl border border-border bg-card p-4 lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2">
          <div className="h-5 w-36 max-w-full rounded-xs bg-muted animate-skeleton" />
          <div className="mt-3 space-y-3">
            <div className="h-16 w-full rounded-md bg-muted animate-skeleton" />
            <div className="h-16 w-full rounded-md bg-muted animate-skeleton" />
            <div className="h-16 w-full rounded-md bg-muted animate-skeleton" />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3 self-start lg:col-span-7 lg:col-start-1 lg:row-start-2">
          <div className="flex items-center justify-between gap-2">
            <div className="h-5 w-36 rounded-xs bg-muted animate-skeleton" />
            <div className="h-4 w-20 rounded-xs bg-muted animate-skeleton" />
          </div>
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-4 w-44 max-w-full rounded-xs bg-muted animate-skeleton" />
                  <div className="h-3 w-24 max-w-full rounded-xs bg-muted animate-skeleton" />
                </div>
                <div className="h-5 w-20 shrink-0 rounded-xs bg-muted animate-skeleton" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const {
    voiceState,
    openDrawer,
    simulateVoiceCommand,
    triggerProactiveCommand,
    wakeWordEnabled,
    wakeWordSupported,
    wakeWordStatus,
    toggleWakeWord,
    armWakeWord,
    isOnline,
    dataVersion,
  } = useJarvis();
  const mascotVariant = voiceState === 'processing' ? 'loading' : voiceState || 'idle';

  const wakeWordSubtitle = React.useMemo(() => {
    if (!wakeWordSupported) return 'Browser ini belum mendukung (pakai Chrome/Edge/Safari)';
    if (!wakeWordEnabled) return 'Buka chat & sapa balik otomatis lewat suara';
    if (wakeWordStatus === 'listening') return 'Siaga · Ucapkan "Hi Notara" kapan saja';
    if (wakeWordStatus === 'arming') return 'Menyiapkan mikrofon siaga...';
    if (wakeWordStatus === 'needs_gesture') return 'Ketuk di sini untuk lanjutkan siaga';
    if (wakeWordStatus === 'paused') return 'Siaga dijeda sementara';
    if (wakeWordStatus === 'denied') return 'Izin mikrofon ditolak browser';
    if (wakeWordStatus === 'error') return 'Koneksi suara terganggu · Ketuk coba lagi';
    return 'Buka chat & sapa balik otomatis lewat suara';
  }, [wakeWordEnabled, wakeWordStatus, wakeWordSupported]);

  const [metrics, setMetrics] = React.useState(null);
  const [recentTransactions, setRecentTransactions] = React.useState([]);
  const [alerts, setAlerts] = React.useState([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');

  const [retryTick, setRetryTick] = React.useState(0);

  const handleRetry = () => {
    setLoadError('');
    setIsLoading(true);
    setRetryTick((tick) => tick + 1);
  };

  React.useEffect(() => {
    let active = true;
    dashboardService
      .getSummary()
      .then((summaryRes) => {
        if (!active) return;
        setMetrics(summaryRes);
        setRecentTransactions(
          Array.isArray(summaryRes?.recentTransactions)
            ? summaryRes.recentTransactions.slice(0, 5)
            : [],
        );
        setAlerts(Array.isArray(summaryRes?.alerts) ? summaryRes.alerts : []);
        setLoadError('');
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || 'Gagal memuat data beranda.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataVersion, retryTick]);

  const greeting = React.useMemo(() => getTimeGreeting(), []);

  const displayedAlerts = React.useMemo(() => {
    const stockAlerts = alerts.filter((a) => a.type === 'low_stock').slice(0, 2);
    const kasbonAlerts = alerts.filter((a) => a.type === 'kasbon').slice(0, 2);
    return [...stockAlerts, ...kasbonAlerts].slice(0, 4);
  }, [alerts]);

  if (isLoading && !metrics) {
    return (
      <section className="w-full space-y-4">
        <header>
          <h1 className="text-title text-foreground">Beranda</h1>
        </header>
        <HomeSkeleton />
      </section>
    );
  }

  if (loadError && !metrics) {
    return (
      <section className="w-full space-y-4">
        <header>
          <h1 className="text-title text-foreground">Beranda</h1>
        </header>
        <Card className="flex flex-col items-center justify-center gap-3 p-8 text-center">
          <CircleAlert className="h-8 w-8 text-status-critical-fg" aria-hidden="true" />
          <p className="text-body text-foreground">{loadError}</p>
          <Button variant="secondary" onClick={handleRetry}>
            Coba Lagi
          </Button>
        </Card>
      </section>
    );
  }

  const omzetToday = metrics?.omzetToday ?? 0;
  const cashInToday = metrics?.cashInToday ?? 0;
  const transactionCountToday = metrics?.transactionCountToday ?? 0;
  const profitToday = metrics?.profitToday ?? 0;
  const marginPercent = metrics?.marginPercent ?? 0;
  const totalKasbonActive = metrics?.totalKasbonActive ?? 0;
  const kasbonCustomerCount = metrics?.kasbonCustomerCount ?? 0;
  const lowStockCount = metrics?.lowStockCount ?? 0;

  return (
    <section className="w-full space-y-6">
      {/* Header Judul Halaman (Desktop terlihat jelas, Mobile ringkas) */}
      <header className="flex w-full items-center justify-between gap-2">
        <h1 className="text-title text-foreground">Beranda</h1>
        <span className="text-caption text-muted-foreground">Ringkasan hari ini</span>
      </header>

      {/* A. Ringkasan 4 Kartu Metrik Harian (Opsi C Hybrid, Grid 2x2 Mobile, 4 Kolom Desktop) */}
      <div
        data-tour="home-metrics"
        className="grid w-full grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4"
      >
        {/* 1. Omzet Hari Ini (Kartu Utama Matte Charcoal) */}
        <button
          type="button"
          onClick={() => navigate('/laporan')}
          className={cn(
            'flex min-w-0 flex-col justify-between rounded-xl border border-[#202022] bg-[#202022] p-4 text-left text-white dark:border-[#F55814]/40 dark:bg-[#242428]',
            'transition-all duration-150 ease-out hover:bg-[#363639] active:scale-[0.98] active:bg-[#363639] dark:hover:bg-[#2C2C32] dark:active:bg-[#2C2C32]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          )}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-caption font-semibold text-[#B8B5AE] dark:text-[#A09E97]">
              Omzet Hari Ini
            </span>
            <ChevronRight
              className="h-4 w-4 shrink-0 text-[#F55814] dark:text-[#FF7338]"
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 whitespace-nowrap text-[16px] leading-6 font-bold text-white dark:text-[#F5F4F0] sm:text-[20px] sm:leading-7 lg:text-[17px] lg:leading-6 xl:text-metric">
            <AnimatedCounter value={omzetToday} formatCurrency className="text-white dark:text-[#F5F4F0]" />
          </p>
          <p className="mt-1 truncate text-caption text-[#A8A59E] tabular-nums dark:text-[#A09E97]">
            {transactionCountToday > 0 ? (
              <>
                <AnimatedCounter
                  value={transactionCountToday}
                  className="text-[#A8A59E] dark:text-[#A09E97]"
                />{' '}
                transaksi · Kas{' '}
                <AnimatedCounter
                  value={cashInToday}
                  formatCurrency
                  className="text-[#A8A59E] dark:text-[#A09E97]"
                />
              </>
            ) : (
              'Belum ada transaksi hari ini'
            )}
          </p>
        </button>

        {/* 2. Untung Bersih Hari Ini */}
        <button
          type="button"
          onClick={() => navigate('/laporan')}
          className={cn(
            'flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-4 text-left',
            'transition-all duration-150 ease-out hover:bg-muted/40 active:scale-[0.98] active:bg-muted',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-caption font-semibold text-muted-foreground">
              Untung Bersih
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="mt-2 whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-[20px] sm:leading-7 lg:text-[17px] lg:leading-6 xl:text-metric">
            <AnimatedCounter value={profitToday} formatCurrency />
          </p>
          <p className="mt-1 truncate text-caption text-muted-foreground tabular-nums">
            Margin{' '}
            <AnimatedCounter
              value={omzetToday > 0 ? marginPercent : 0}
              formatPercentage
              decimals={1}
            />
          </p>
        </button>

        {/* 3. Total Kasbon Aktif */}
        <button
          type="button"
          onClick={() => navigate('/transaksi?tab=kasbon')}
          className={cn(
            'flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-4 text-left',
            'transition-all duration-150 ease-out hover:bg-muted/40 active:scale-[0.98] active:bg-muted',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-caption font-semibold text-muted-foreground">
              Kasbon Aktif
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="mt-2 whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-[20px] sm:leading-7 lg:text-[17px] lg:leading-6 xl:text-metric">
            <AnimatedCounter value={totalKasbonActive} formatCurrency />
          </p>
          <p className="mt-1 truncate text-caption text-muted-foreground tabular-nums">
            <AnimatedCounter value={kasbonCustomerCount} /> pelanggan belum lunas
          </p>
        </button>

        {/* 4. Peringatan Stok */}
        <button
          type="button"
          onClick={() => navigate('/restock')}
          className={cn(
            'flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-4 text-left',
            'transition-all duration-150 ease-out hover:bg-muted/40 active:scale-[0.98] active:bg-muted',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-caption font-semibold text-muted-foreground">
              Peringatan Stok
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <p className="whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-[20px] sm:leading-7 lg:text-[17px] lg:leading-6 xl:text-metric">
              <AnimatedCounter value={lowStockCount} suffix=" produk" />
            </p>
          </div>
          <div className="mt-1">
            <Badge variant={lowStockCount > 0 ? 'critical' : 'safe'}>
              {lowStockCount > 0 ? 'Perlu restock' : 'Stok aman'}
            </Badge>
          </div>
        </button>
      </div>

      {/* Grid Utama 3 Blok: Kartu Komando Jarvis, Perlu Perhatian, dan Transaksi Terakhir */}
      <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-12 lg:grid-rows-[max-content_1fr] lg:items-start lg:gap-6">
        {/* Blok 1: Kartu Pusat Komando Suara Jarvis & Quick Prompt Chips */}
        <Card
          data-tour="home-command-card"
          className="relative min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-5 sm:p-6 lg:col-span-7 lg:col-start-1 lg:row-start-1"
        >
          {/* Layer Belakang: Gradasi Oranye Lembut ke Putih */}
          <div
            aria-hidden="true"
            className="jarvis-command-gradient pointer-events-none absolute inset-0 z-0"
          />

          {/* Layer Tengah: Pola Dot Grid Minimalis dengan Masking Vertikal Halus */}
          <div
            aria-hidden="true"
            className="jarvis-command-dots pointer-events-none absolute inset-0 z-[1]"
          />

          {/* Konten Interaktif Kartu */}
          <div className="relative z-10 flex flex-col gap-5">
            <div className="flex items-start gap-3">
              <JarvisMascot
                variant={mascotVariant}
                size="sm"
                showBackdrop
                className="mt-0.5 rounded-full border-border bg-card dark:bg-[#FBFAF6]"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="text-section text-foreground">{greeting}, mau catat apa?</h2>
                <p className="text-body-sm text-muted-foreground">
                  Catat penjualan atau cek stok lewat suara.
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="brand"
              disabled={!isOnline}
              onClick={() => openDrawer()}
              className="w-full"
            >
              <Mic className="h-5 w-5" aria-hidden="true" />
              Bicara dengan Notara
            </Button>

            {/* Kontrol Cepat Mode Siaga Wake-Word "Hi Notara" */}
            <div
              data-tour="home-wake-word"
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card/90 px-3.5 py-2.5 dark:bg-card/95"
            >
              <button
                type="button"
                disabled={!wakeWordSupported || (!isOnline && wakeWordEnabled)}
                onClick={
                  wakeWordStatus === 'needs_gesture' || wakeWordStatus === 'error'
                    ? armWakeWord
                    : toggleWakeWord
                }
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span
                  className={cn(
                    'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150',
                    wakeWordStatus === 'listening'
                      ? 'border-brand/30 bg-brand-soft text-brand dark:text-[#FF7338]'
                      : 'border-border bg-muted text-muted-foreground',
                  )}
                >
                  <AudioWaveform className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-body-sm font-semibold text-foreground">
                    <span className="truncate">Panggil &ldquo;Hi Notara&rdquo;</span>
                    {wakeWordStatus === 'listening' ? (
                      <span
                        aria-hidden="true"
                        className="inline-block h-2 w-2 shrink-0 rounded-full bg-status-safe-fg"
                      />
                    ) : null}
                  </span>
                  <span className="block truncate text-caption text-muted-foreground">
                    {wakeWordSubtitle}
                  </span>
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={wakeWordEnabled}
                aria-label={
                  wakeWordEnabled
                    ? 'Matikan mode siaga panggilan Hi Notara'
                    : 'Aktifkan mode siaga panggilan Hi Notara'
                }
                disabled={!wakeWordSupported}
                onClick={toggleWakeWord}
                className={cn(
                  'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-150',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                  'disabled:cursor-not-allowed disabled:opacity-45',
                  wakeWordEnabled ? 'border-brand bg-brand' : 'border-border bg-muted',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-150',
                    wakeWordEnabled ? 'translate-x-[22px]' : 'translate-x-[2px]',
                  )}
                />
              </button>
            </div>

            <div className="space-y-2.5">
              <p className="text-caption font-semibold text-muted-foreground">Perintah cepat</p>
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 md:flex-wrap md:overflow-visible">
                {HOME_QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={!isOnline}
                    onClick={() => simulateVoiceCommand(prompt)}
                    className={cn(
                      'inline-flex min-h-12 shrink-0 items-center rounded-full border border-border bg-card px-3.5 py-2 text-label text-foreground',
                      'transition-all duration-150 ease-out hover:bg-muted active:scale-[0.98] active:bg-muted',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      'disabled:pointer-events-none disabled:opacity-50',
                    )}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        {/* Blok 2: Kartu Peringatan Proaktif (Stok Menipis & Kasbon Jatuh Tempo) */}
        <section
          data-tour="home-alerts"
          aria-labelledby="alerts-heading"
          className="flex min-w-0 flex-col gap-3 lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="alerts-heading" className="text-section text-foreground">
              Perlu Perhatian
            </h2>
            {alerts.length > 0 ? (
              <Badge variant="critical" className="tabular-nums">
                {alerts.length} peringatan
              </Badge>
            ) : null}
          </div>

          {displayedAlerts.length === 0 ? (
            <Card className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-status-safe-bg text-status-safe-fg">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <Badge variant="safe">Aman</Badge>
              <p className="text-body-sm text-foreground">
                Semua stok aman dan tidak ada kasbon lewat jatuh tempo.
              </p>
            </Card>
          ) : (
            <div className="flex flex-col gap-2.5">
              {displayedAlerts.map((alert) => {
                const isStock = alert.type === 'low_stock';
                const isCritical = alert.severity === 'high';

                return (
                  <Card
                    key={alert.id}
                    className="flex flex-col gap-2.5 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={isCritical ? 'critical' : 'warning'}>
                        {isStock
                          ? isCritical
                            ? 'Stok Habis'
                            : 'Stok Menipis'
                          : 'Kasbon Jatuh Tempo'}
                      </Badge>
                      <span className="inline-flex items-center text-muted-foreground">
                        {isStock ? (
                          <Package className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Users className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-card text-foreground">
                          {isStock
                            ? alert.title
                            : `${alert.title} · ${formatRupiah(alert.amount)}`}
                        </p>
                        <p className="mt-0.5 text-body-sm text-muted-foreground tabular-nums">
                          {alert.subtitle}
                        </p>
                      </div>

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={!isOnline && (isStock || alert.hasPhone)}
                        onClick={() => {
                          if (!isStock && !alert.hasPhone) {
                            navigate('/transaksi?tab=kasbon');
                            return;
                          }
                          if (alert.promptText) {
                            triggerProactiveCommand(alert.promptText);
                          } else {
                            navigate(isStock ? '/restock' : '/transaksi?tab=kasbon');
                          }
                        }}
                        className="shrink-0"
                      >
                        {isStock ? 'Urus Restock' : 'Tagih WA'}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        {/* Blok 3: Daftar Transaksi Terakhir Hari Ini */}
        <section
          data-tour="home-recent-transactions"
          aria-labelledby="recent-trx-heading"
          className="flex min-w-0 flex-col gap-3 self-start lg:col-span-7 lg:col-start-1 lg:row-start-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="recent-trx-heading" className="text-section text-foreground">
              Transaksi Terakhir
            </h2>
            <Link
              to="/transaksi"
              className="inline-flex min-h-12 -my-2 -mr-2 shrink-0 items-center gap-1 rounded-md px-2 text-label text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Lihat Semua</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-card px-4 py-8 text-center">
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <ReceiptText className="h-7 w-7" aria-hidden="true" />
              </span>
              <p className="max-w-sm text-body text-foreground">
                Belum ada transaksi hari ini. Tekan tombol mikrofon atau catat manual untuk mulai.
              </p>
              <Button
                type="button"
                variant="brand"
                disabled={!isOnline}
                onClick={() => openDrawer()}
              >
                <Mic className="h-5 w-5" aria-hidden="true" />
                Bicara dengan Notara
              </Button>
            </Card>
          ) : (
            <Card className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {recentTransactions.slice(0, 5).map((trx) => {
                const badge = getPaymentBadge(trx);
                const displayStatus = trx.displayStatus || trx.status;
                const canCorrect =
                  displayStatus !== 'cancelled' &&
                  Array.isArray(trx.items) &&
                  trx.items.length > 0;

                return (
                  <div
                    key={trx.id}
                    className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-caption text-muted-foreground tabular-nums">
                          {formatTimeWIB(trx.createdAt)}
                        </span>
                        <Badge variant={badge.variant} className="shrink-0">
                          {badge.label}
                        </Badge>
                        {displayStatus === 'corrected' || trx.isCorrected ? (
                          <Badge variant="neutral" className="shrink-0">
                            Dikoreksi
                          </Badge>
                        ) : null}
                      </div>
                      <p className="break-words text-body-sm font-medium text-foreground">
                        {summarizeTransaction(trx)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                      <span className="whitespace-nowrap text-right font-mono text-body-sm font-semibold text-foreground tabular-nums xl:text-card">
                        {formatRupiah(trx.totalAmount)}
                      </span>

                      {canCorrect ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={!isOnline}
                          onClick={() =>
                            simulateVoiceCommand(`Koreksi transaksi ${trx.code}`)
                          }
                          className="min-w-[84px] shrink-0"
                        >
                          Koreksi
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate('/transaksi')}
                          className="min-w-[84px] shrink-0 text-muted-foreground"
                        >
                          Detail
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </Card>
          )}
        </section>
      </div>
    </section>
  );
}

export default HomePage;
