import * as React from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartColumn, ChevronRight, Mic, PackageX } from 'lucide-react';
import { reportService } from '@/services/api';
import { useJarvis } from '@/context/JarvisContext';
import { useTheme } from '@/context/ThemeContext';
import { AnimatedCounter } from '@/components/ui/AnimatedCounter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn, formatNumber, formatRupiah } from '@/lib/utils';

const PERIOD_OPTIONS = [
  { value: 'today', label: 'Hari Ini', chartSubtitle: 'Perbandingan omzet dan estimasi laba per jam hari ini' },
  { value: 'yesterday', label: 'Kemarin', chartSubtitle: 'Perbandingan omzet dan estimasi laba per jam kemarin' },
  { value: 'week', label: '7 Hari', chartSubtitle: 'Perbandingan omzet dan estimasi laba selama 7 hari terakhir' },
  { value: 'month', label: '30 Hari', chartSubtitle: 'Perbandingan omzet dan estimasi laba selama 30 hari terakhir' },
];

function formatCompactAxisRupiah(value) {
  const num = Number(value || 0);
  if (num >= 1000000) {
    const jt = num / 1000000;
    return `${Number.isInteger(jt) ? jt : jt.toFixed(1).replace('.', ',')} jt`;
  }
  if (num >= 1000) {
    return `${Math.round(num / 1000)} rb`;
  }
  return String(num);
}

function ReportChartTooltip({ active, payload, label }) {
  if (!active || !Array.isArray(payload) || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-md border border-border bg-card px-3 py-2.5 text-foreground shadow-[var(--shadow-fab)]">
      <p className="mb-1.5 text-caption font-semibold text-foreground">{label}</p>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div
            key={entry.dataKey}
            className="flex items-center justify-between gap-4 text-body-sm"
          >
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                style={{ backgroundColor: entry.color }}
                aria-hidden="true"
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-semibold text-foreground tabular-nums">
              {formatRupiah(entry.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReportsPage() {
  const { dataVersion, simulateVoiceCommand, showToast } = useJarvis();
  const { isDark } = useTheme();
  const [period, setPeriod] = React.useState('today');
  const [reportState, setReportState] = React.useState({
    loadedKey: '',
    summary: null,
    products: null,
  });

  const requestKey = `${period}-${dataVersion}`;
  const isLoading = reportState.loadedKey !== requestKey;

  React.useEffect(() => {
    let active = true;
    reportService
      .getReport({ period })
      .then((res) => {
        if (!active) return;
        setReportState({
          loadedKey: `${period}-${dataVersion}`,
          summary: res,
          products: {
            topSelling: res?.topSelling || res?.topProducts || [],
            deadStock: res?.deadStock || [],
            agentNote: res?.agentNote || '',
          },
        });
      })
      .catch(() => {
        if (!active) return;
        setReportState((prev) => ({ ...prev, loadedKey: `${period}-${dataVersion}` }));
        showToast('Gagal memuat data laporan penjualan.', 'danger');
      });

    return () => {
      active = false;
    };
  }, [period, dataVersion, showToast]);

  const activePeriodMeta =
    PERIOD_OPTIONS.find((opt) => opt.value === period) || PERIOD_OPTIONS[0];
  const summary = reportState.summary;
  const topSelling = React.useMemo(
    () => reportState.products?.topSelling || [],
    [reportState.products],
  );
  const deadStock = reportState.products?.deadStock || [];
  const agentNote = reportState.products?.agentNote || '';

  const maxRevenue = React.useMemo(() => {
    if (topSelling.length === 0) return 1;
    return Math.max(1, ...topSelling.map((item) => Number(item.revenueContribution || 0)));
  }, [topSelling]);

  return (
    <section className="flex flex-col gap-5">
      {/* Header & Tombol Tanya Jarvis */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-title text-foreground">Laporan & Analitik</h1>
          <p className="text-body-sm text-muted-foreground">
            Ringkasan omzet, estimasi laba bersih, pelunasan kasbon, dan produk terlaris warung.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          data-tour="reports-ask-ai"
          onClick={() =>
            simulateVoiceCommand(
              period === 'week'
                ? 'Berapa omset dan produk terlaris 7 hari ini'
                : period === 'month'
                  ? 'Berapa omzet dan produk terlaris bulan ini'
                  : 'Berapa omset dan produk terlaris hari ini',
            )
          }
          className="w-full shrink-0 sm:w-auto"
        >
          <Mic className="h-5 w-5" aria-hidden="true" />
          <span>Tanya Notara soal Laporan</span>
        </Button>
      </header>

      {/* Filter Rentang Waktu */}
      <div
        data-tour="reports-period-filter"
        role="group"
        aria-label="Pilih rentang waktu laporan"
        className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
      >
        {PERIOD_OPTIONS.map((opt) => {
          const isSelected = period === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPeriod(opt.value)}
              aria-pressed={isSelected}
              className={cn(
                'inline-flex min-h-12 items-center justify-center rounded-md border px-4 text-body-sm font-semibold',
                'transition-all duration-150 ease-out active:scale-[0.98]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                isSelected
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-muted',
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* 4 Kartu Ringkasan Kinerja (Grid 2x2 Mobile, 4 Kolom Desktop) */}
      <div
        data-tour="reports-metrics"
        className="grid w-full grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4"
      >
        {isLoading && !summary ? (
          [1, 2, 3, 4].map((idx) => (
            <Card key={idx}>
              <CardContent className="space-y-2 p-4">
                <div className="h-3.5 w-20 animate-skeleton rounded bg-muted" />
                <div className="h-7 w-28 animate-skeleton rounded bg-muted" />
                <div className="h-3.5 w-24 animate-skeleton rounded bg-muted" />
              </CardContent>
            </Card>
          ))
        ) : (
          <>
            <Card>
              <CardContent className="flex min-w-0 flex-col gap-1 p-4">
                <span className="truncate text-caption font-medium text-muted-foreground">Total Omzet</span>
                <span className="whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-[20px] sm:leading-7 lg:text-[17px] lg:leading-6 xl:text-metric">
                  <AnimatedCounter value={summary?.omzet ?? 0} formatCurrency />
                </span>
                <span className="truncate text-caption text-muted-foreground tabular-nums">
                  Modal HPP <AnimatedCounter value={summary?.hpp ?? 0} formatCurrency />
                </span>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex min-w-0 flex-col gap-1 p-4">
                <span className="truncate text-caption font-medium text-muted-foreground">
                  Estimasi Laba Bersih
                </span>
                <span className="whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-[20px] sm:leading-7 lg:text-[17px] lg:leading-6 xl:text-metric">
                  <AnimatedCounter value={summary?.profit ?? 0} formatCurrency />
                </span>
                <div className="pt-0.5">
                  <Badge variant="safe" className="tabular-nums">
                    Margin{' '}
                    <AnimatedCounter
                      value={summary?.marginPercent ?? 0}
                      formatPercentage
                      decimals={1}
                    />
                  </Badge>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex min-w-0 flex-col gap-1 p-4">
                <span className="truncate text-caption font-medium text-muted-foreground">
                  Total Transaksi
                </span>
                <span className="whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-[20px] sm:leading-7 lg:text-[17px] lg:leading-6 xl:text-metric">
                  <AnimatedCounter value={summary?.transactionCount ?? 0} />
                </span>
                <span className="truncate text-caption text-muted-foreground">
                  Penjualan lunas &amp; kasbon
                </span>
              </CardContent>
            </Card>

            <Link
              to="/transaksi?tab=kasbon"
              className="group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Card className="h-full transition-colors duration-150 group-hover:bg-muted/40">
                <CardContent className="flex h-full min-w-0 flex-col gap-1 p-4">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-caption font-medium text-muted-foreground">
                      Kasbon Terbayar
                    </span>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </div>
                  <span className="whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-[20px] sm:leading-7 lg:text-[17px] lg:leading-6 xl:text-metric">
                    <AnimatedCounter value={summary?.kasbonPaid ?? 0} formatCurrency />
                  </span>
                  <span className="truncate text-caption text-muted-foreground tabular-nums">
                    Sisa piutang <AnimatedCounter value={summary?.totalKasbonUnpaid ?? 0} formatCurrency />
                  </span>
                </CardContent>
              </Card>
            </Link>
          </>
        )}
      </div>

      {/* Grafik Omzet & Estimasi Laba (Recharts BarChart Flat Solid) */}
      <Card data-tour="reports-chart">
        <CardHeader className="pb-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ChartColumn className="h-5 w-5 text-foreground" aria-hidden="true" />
                <span>Grafik Omzet & Estimasi Laba</span>
              </CardTitle>
              <CardDescription>{activePeriodMeta.chartSubtitle}</CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-caption font-semibold text-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-[2px] bg-primary"
                  aria-hidden="true"
                />
                <span>Omzet</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-[2px] bg-brand"
                  aria-hidden="true"
                />
                <span>Estimasi Laba</span>
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-2">
          {isLoading && !summary ? (
            <div className="h-[250px] w-full animate-skeleton rounded-md bg-muted md:h-[300px]" />
          ) : (summary?.series || []).length === 0 ? (
            <div className="flex h-[240px] items-center justify-center rounded-md bg-muted px-4 text-center">
              <p className="text-body-sm text-muted-foreground">
                Belum ada data penjualan untuk ditampilkan pada periode ini.
              </p>
            </div>
          ) : (
            <div className="h-[250px] w-full md:h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.series}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#2E2E32' : '#E5E2DC'}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: isDark ? '#A09E97' : '#66645E', fontSize: 12 }}
                    axisLine={{ stroke: isDark ? '#2E2E32' : '#E5E2DC' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactAxisRupiah}
                    tick={{ fill: isDark ? '#A09E97' : '#66645E', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip
                    content={<ReportChartTooltip />}
                    cursor={{ fill: isDark ? '#252528' : '#F2EFE9', opacity: 0.6 }}
                  />
                  <Bar
                    dataKey="omzet"
                    name="Omzet"
                    fill={isDark ? '#F5F4F0' : '#202022'}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="untung"
                    name="Estimasi Laba"
                    fill="#F55814"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Daftar 5 Produk Terlaris */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>5 Produk Terlaris</CardTitle>
              <CardDescription>
                Urutan berdasarkan kontribusi omzet pada periode {activePeriodMeta.label}.
              </CardDescription>
            </div>
            <Badge variant="neutral" className="tabular-nums">
              Top {topSelling.length}
            </Badge>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading && topSelling.length === 0 ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="space-y-2 py-1">
                  <div className="h-4 w-2/3 animate-skeleton rounded bg-muted" />
                  <div className="h-2 w-full animate-skeleton rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : topSelling.length === 0 ? (
            <p className="rounded-md bg-muted p-4 text-body-sm text-muted-foreground">
              Belum ada data penjualan produk pada periode ini.
            </p>
          ) : (
            <ol className="divide-y divide-border">
              {topSelling.map((item, idx) => {
                const revenue = Number(item.revenueContribution || 0);
                const proportionPct = Math.max(6, Math.round((revenue / maxRevenue) * 100));

                return (
                  <li key={item.productId} className="py-3.5 first:pt-0 last:pb-0">
                    <Link
                      to={`/produk?search=${encodeURIComponent(item.name)}`}
                      className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-muted text-caption font-bold text-foreground tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-body font-semibold text-foreground">
                              {item.name}
                            </p>
                            <p className="text-caption text-muted-foreground tabular-nums">
                              Terjual {formatNumber(item.unitsSold)} {item.sellUnit} · Estimasi
                              laba {formatRupiah(item.profitContribution)}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="text-body font-bold text-foreground tabular-nums">
                            {formatRupiah(revenue)}
                          </p>
                          <p className="text-caption text-muted-foreground">Omzet</p>
                        </div>
                      </div>

                      {/* Bar Proporsi Flat Solid Signal Orange di atas track subtle surface */}
                      <div
                        className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-muted"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${proportionPct}%` }}
                        />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>

      {/* Catatan Ringkas & Produk Jarang Laku (Read-Only) */}
      {(agentNote || deadStock.length > 0) ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <PackageX className="h-5 w-5 text-foreground" aria-hidden="true" />
                <span>Catatan Stok & Barang Jarang Laku</span>
              </CardTitle>
              {deadStock.length > 0 ? (
                <Badge variant="warning" className="tabular-nums">
                  {deadStock.length} item
                </Badge>
              ) : (
                <Badge variant="safe">Aktif</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {agentNote ? (
              <p className="rounded-md bg-muted p-3 text-body-sm text-foreground">{agentNote}</p>
            ) : null}

            {deadStock.length > 0 ? (
              <ul className="divide-y divide-border">
                {deadStock.map((item) => (
                  <li
                    key={item.productId}
                    className="py-2.5 first:pt-0 last:pb-0"
                  >
                    <Link
                      to={`/produk?search=${encodeURIComponent(item.name)}`}
                      className="flex items-center justify-between gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-body-sm font-semibold text-foreground">
                          {item.name}
                        </p>
                        <p className="text-caption text-muted-foreground tabular-nums">
                          Terjual {formatNumber(item.sold14Days)} dalam 14 hari · Sisa{' '}
                          {formatNumber(item.stock)} {item.sellUnit}
                        </p>
                      </div>
                      <span className="shrink-0 text-body-sm font-semibold text-foreground tabular-nums">
                        Modal {formatRupiah(item.tiedCapital)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </section>
  );
}

export default ReportsPage;
