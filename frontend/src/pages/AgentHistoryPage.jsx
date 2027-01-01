import * as React from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Hand,
  History,
  Keyboard,
  Lock,
  Mic,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { agentService } from '@/services/api';
import { useJarvis } from '@/context/JarvisContext';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn, formatNumber, formatRupiah } from '@/lib/utils';

const SHORT_MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const AUDIT_PERIODS = [
  { value: 'today', label: 'Hari Ini' },
  { value: '7d', label: '7 Hari' },
  { value: '30d', label: '30 Hari' },
];

const AUDIT_FILTERS = [
  { value: 'all', label: 'Semua' },
  { value: 'low', label: 'Risiko Rendah' },
  { value: 'medium', label: 'Risiko Sedang' },
  { value: 'high', label: 'Risiko Tinggi' },
  { value: 'cancelled', label: 'Dibatalkan' },
];

function formatFullAuditTimestamp(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '-';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const monthLabel = SHORT_MONTHS_ID[Number(map.month) - 1] || 'Jan';
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${Number(map.day)} ${monthLabel} ${map.year} · ${hour}:${map.minute}`;
}

function getTriggerMeta(triggerType) {
  if (triggerType === 'voice') {
    return { icon: Mic, label: 'Perintah Suara' };
  }
  if (triggerType === 'text') {
    return { icon: Keyboard, label: 'Perintah Teks' };
  }
  if (triggerType === 'proactive') {
    return { icon: BellRing, label: 'Rekomendasi Proaktif' };
  }
  return { icon: Hand, label: 'Aksi Manual' };
}

function getRiskBadge(riskLevel) {
  if (riskLevel === 'high') {
    return { variant: 'high', label: 'Risiko Tinggi' };
  }
  if (riskLevel === 'medium') {
    return { variant: 'medium', label: 'Risiko Sedang' };
  }
  return { variant: 'low', label: 'Risiko Rendah' };
}

function getStatusBadge(log) {
  if (log.status === 'approved') {
    if (log.approvalMethod === 'pin' || log.approvalMethod === 'pin_verified') {
      return { variant: 'safe', label: 'Disetujui + PIN' };
    }
    return { variant: 'safe', label: 'Disetujui' };
  }
  if (log.status === 'failed') {
    return { variant: 'critical', label: 'Gagal' };
  }
  if (log.status === 'pending') {
    return { variant: 'warning', label: 'Menunggu' };
  }
  if (log.status === 'processing') {
    return { variant: 'warning', label: 'Diproses' };
  }
  return { variant: 'neutral', label: 'Dibatalkan' };
}

function getVerificationLabel(approvalMethod) {
  if (approvalMethod === 'pin' || approvalMethod === 'pin_verified') {
    return 'Verifikasi PIN 6 Digit';
  }
  if (approvalMethod === 'voice_ok') return 'Konfirmasi Lisan "OK"';
  return 'Konfirmasi Langsung';
}

function getReferenceCode(payload, fallbackCode = '') {
  if (fallbackCode) return fallbackCode;
  if (!payload || typeof payload !== 'object') return '';
  return payload.poCode || payload.transactionCode || payload.sku || '';
}

function getRelatedLink(log) {
  switch (log.relatedEntityType) {
    case 'transaction':
      return { to: '/transaksi', label: 'Lihat di Transaksi' };
    case 'customer':
      return { to: '/transaksi?tab=kasbon', label: 'Lihat di Buku Kasbon' };
    case 'purchase_order':
      return { to: '/restock', label: 'Lihat di Restock & PO' };
    case 'product':
      return { to: '/produk', label: 'Lihat di Produk' };
    case 'supplier':
      return { to: '/produk?tab=suppliers', label: 'Lihat di Supplier' };
    case 'opname':
      return { to: '/produk?tab=opname', label: 'Lihat di Stok Opname' };
    case 'settings':
      return { to: '/pengaturan', label: 'Lihat di Pengaturan' };
    default:
      return null;
  }
}

function PayloadDetailRows({ payload }) {
  if (!payload || typeof payload !== 'object' || Object.keys(payload).length === 0) {
    return null;
  }

  const rows = [];
  if (payload.supplierName) rows.push({ label: 'Supplier', value: payload.supplierName });
  if (payload.customerName) rows.push({ label: 'Pelanggan', value: payload.customerName });
  if (payload.productName) rows.push({ label: 'Produk', value: payload.productName });
  if (payload.beforeStoreName && payload.storeName) {
    rows.push({
      label: 'Nama Warung',
      value: `${payload.beforeStoreName} -> ${payload.storeName}`,
    });
  }
  if (payload.phone || payload.adminWaNumber || payload.customerPhone) {
    rows.push({
      label: 'Nomor WhatsApp',
      value: payload.phone || payload.adminWaNumber || payload.customerPhone,
      mono: true,
    });
  }
  if (payload.waMode) {
    rows.push({
      label: 'Mode WhatsApp',
      value: payload.waMode === 'real' ? 'WhatsApp Asli' : 'Mode Simulasi (Sandbox)',
    });
  }
  if (payload.beforeBalance !== undefined && payload.afterBalance !== undefined) {
    rows.push({
      label: 'Saldo Kasbon',
      value: `${formatRupiah(payload.beforeBalance)} -> ${formatRupiah(payload.afterBalance)}`,
      tabular: true,
    });
  }
  if (payload.beforeTotal !== undefined && payload.afterTotal !== undefined) {
    rows.push({
      label: 'Perubahan Nominal',
      value: `${formatRupiah(payload.beforeTotal)} -> ${formatRupiah(payload.afterTotal)}`,
      tabular: true,
    });
  }
  const amountVal =
    payload.paidAmount ??
    payload.totalAmount ??
    payload.actualTotal ??
    payload.estimatedTotal ??
    payload.amount;
  if (amountVal !== undefined && Number(amountVal) > 0) {
    rows.push({
      label: 'Nominal',
      value: formatRupiah(amountVal),
      tabular: true,
    });
  }
  if (payload.remaining !== undefined) {
    rows.push({
      label: 'Sisa Saldo',
      value: formatRupiah(payload.remaining),
      tabular: true,
    });
  }
  if (payload.reason) rows.push({ label: 'Alasan', value: payload.reason });

  const hasChanges = Array.isArray(payload.changes) && payload.changes.length > 0;
  const hasItems = Array.isArray(payload.items) && payload.items.length > 0;

  if (rows.length === 0 && !hasChanges && !hasItems) {
    return null;
  }

  return (
    <div className="space-y-2 border-t border-border pt-2.5">
      <p className="text-caption font-semibold text-foreground">Detail Perubahan Data</p>

      {hasChanges ? (
        <div className="overflow-x-auto rounded-sm border border-border bg-card">
          <table className="w-full min-w-[260px] border-collapse text-caption">
            <thead>
              <tr className="bg-muted/70 text-left text-muted-foreground">
                <th className="px-2.5 py-1.5 font-semibold">Bagian</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">Sebelum</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">Sesudah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {payload.changes.map((ch, idx) => (
                <tr key={idx}>
                  <td className="px-2.5 py-1.5 font-medium text-foreground">
                    {ch.item || ch.productName || 'Item'}
                  </td>
                  <td className="px-2.5 py-1.5 text-right text-muted-foreground tabular-nums">
                    {ch.before ?? `${ch.beforeQty} ${ch.sellUnit || ''}`}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-semibold text-foreground tabular-nums">
                    {ch.after ?? `${ch.afterQty} ${ch.sellUnit || ''}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {hasItems ? (
        <ul className="space-y-1 rounded-sm bg-card px-2.5 py-2">
          {payload.items.map((it, idx) => (
            <li
              key={it.productId || idx}
              className="flex items-center justify-between gap-2 text-caption"
            >
              <span className="text-foreground">
                {it.name || it.productName} ({it.qty || it.qtyOrdered}{' '}
                {it.sellUnit || it.purchaseUnit || 'pcs'})
              </span>
              {it.subtotal !== undefined ? (
                <span className="font-semibold text-foreground tabular-nums">
                  {formatRupiah(it.subtotal)}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {rows.length > 0 ? (
        <dl className="space-y-1">
          {rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-3 text-caption">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd
                className={cn(
                  'text-right font-medium text-foreground',
                  row.mono && 'font-mono-code',
                  row.tabular && 'tabular-nums',
                )}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

export function AgentHistoryPage() {
  const { dataVersion, showToast } = useJarvis();
  const [logs, setLogs] = React.useState([]);
  const [summary, setSummary] = React.useState(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [period, setPeriod] = React.useState('30d');
  const [activeFilter, setActiveFilter] = React.useState('all');
  const [expandedIds, setExpandedIds] = React.useState({});

  React.useEffect(() => {
    let active = true;
    agentService
      .getLogs({ period })
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res)) {
          setLogs(res);
          setSummary(null);
        } else {
          setLogs(Array.isArray(res?.logs) ? res.logs : []);
          setSummary(res?.summary || null);
        }
      })
      .catch(() => {
        if (!active) return;
        showToast('Gagal memuat riwayat aktivitas agen.', 'danger');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataVersion, period, showToast]);

  const metrics = React.useMemo(() => {
    if (summary) {
      return {
        total: Number(summary.total ?? logs.length),
        approved: Number(summary.approved ?? 0),
        cancelled: Number(summary.cancelled ?? summary.rejectedOrFailed ?? 0),
      };
    }
    const total = logs.length;
    const approved = logs.filter((l) => l.status === 'approved').length;
    const cancelled = logs.filter(
      (l) => l.status !== 'approved' && l.status !== 'pending' && l.status !== 'processing',
    ).length;
    return { total, approved, cancelled };
  }, [logs, summary]);

  const filteredLogs = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (activeFilter === 'low' && log.riskLevel !== 'low') return false;
      if (activeFilter === 'medium' && log.riskLevel !== 'medium') return false;
      if (activeFilter === 'high' && log.riskLevel !== 'high') return false;
      if (
        activeFilter === 'cancelled' &&
        (log.status === 'approved' || log.status === 'pending' || log.status === 'processing')
      ) {
        return false;
      }

      if (!q) return true;
      const refCode = getReferenceCode(log.actionPayload, log.referenceCode).toLowerCase();
      return (
        (log.summary || '').toLowerCase().includes(q) ||
        (log.inputTranscript || '').toLowerCase().includes(q) ||
        (log.agentReasoning || '').toLowerCase().includes(q) ||
        (log.executionResult || '').toLowerCase().includes(q) ||
        refCode.includes(q)
      );
    });
  }, [logs, activeFilter, searchQuery]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const resetFilters = () => {
    setSearchQuery('');
    setActiveFilter('all');
  };

  return (
    <section className="flex flex-col gap-4">
      <header className="space-y-1">
        <h1 className="text-title text-foreground">Riwayat Aktivitas Agen</h1>
        <p className="text-body-sm text-muted-foreground">
          Catatan lengkap setiap tindakan Notara, tingkat risiko HITL, dan bukti persetujuan PIN.
        </p>
      </header>

      {/* 3 Metrik Ringkas */}
      <div data-tour="audit-metrics" className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <Card>
          <CardContent className="flex flex-col gap-0.5 p-3.5 sm:p-4">
            <span className="text-caption font-medium text-muted-foreground">Total Aktivitas</span>
            <span className="text-section font-bold text-foreground tabular-nums sm:text-metric">
              {formatNumber(metrics.total)}
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-0.5 p-3.5 sm:p-4">
            <span className="text-caption font-medium text-muted-foreground">Disetujui</span>
            <span className="text-section font-bold text-foreground tabular-nums sm:text-metric">
              {formatNumber(metrics.approved)}
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-0.5 p-3.5 sm:p-4">
            <span className="text-caption font-medium text-muted-foreground">Dibatalkan</span>
            <span className="text-section font-bold text-foreground tabular-nums sm:text-metric">
              {formatNumber(metrics.cancelled)}
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Pencarian, Periode & Filter Chip */}
      <div data-tour="audit-filters" className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari tindakan, produk, pelanggan, atau kode PO/TRX"
              className="pl-11"
              aria-label="Cari riwayat aktivitas agen"
            />
          </div>

          <div
            role="group"
            aria-label="Pilih periode riwayat agen"
            className="grid grid-cols-3 gap-1.5 sm:flex sm:shrink-0"
          >
            {AUDIT_PERIODS.map((opt) => {
              const selected = period === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPeriod(opt.value)}
                  aria-pressed={selected}
                  className={cn(
                    'inline-flex min-h-12 items-center justify-center rounded-md border px-3 text-body-sm font-semibold transition-all duration-150 active:scale-[0.98]',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-foreground hover:bg-muted',
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="group"
          aria-label="Filter tingkat risiko dan status aktivitas"
          className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5 sm:flex-wrap"
        >
          {AUDIT_FILTERS.map((flt) => {
            const isSelected = activeFilter === flt.value;
            return (
              <button
                key={flt.value}
                type="button"
                onClick={() => setActiveFilter(flt.value)}
                aria-pressed={isSelected}
                className={cn(
                  'inline-flex min-h-12 shrink-0 items-center justify-center rounded-md border px-3.5 text-body-sm font-semibold',
                  'transition-all duration-150 ease-out active:scale-[0.98]',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                  isSelected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-foreground hover:bg-muted',
                )}
              >
                {flt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Daftar Kartu Audit Trail */}
      <div data-tour="audit-list-area">
      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((idx) => (
            <Card key={idx}>
              <CardContent className="space-y-2.5 p-4">
                <div className="h-4 w-48 animate-skeleton rounded bg-muted" />
                <div className="h-5 w-3/4 animate-skeleton rounded bg-muted" />
                <div className="h-4 w-36 animate-skeleton rounded bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredLogs.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <History className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="text-body font-semibold text-foreground">
              Tidak ada catatan aktivitas yang sesuai pencarian.
            </p>
            <p className="max-w-sm text-body-sm text-muted-foreground">
              Coba hapus filter atau ubah kata kunci untuk melihat seluruh riwayat persetujuan
              agen.
            </p>
            <Button type="button" variant="secondary" onClick={resetFilters}>
              Reset Filter
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredLogs.map((log) => {
            const trigger = getTriggerMeta(log.triggerType);
            const TriggerIcon = trigger.icon;
            const riskBadge = getRiskBadge(log.riskLevel);
            const statusBadge = getStatusBadge(log);
            const refCode = getReferenceCode(log.actionPayload, log.referenceCode);
            const relatedLink = getRelatedLink(log);
            const isExpanded = Boolean(expandedIds[log.id]);

            return (
              <Card key={log.id}>
                <CardContent className="flex flex-col gap-3 p-4">
                  {/* Baris Atas: Timestamp, Kode Ref, Badge Risiko & Status */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-code text-caption text-muted-foreground">
                        {formatFullAuditTimestamp(log.createdAt)}
                      </span>
                      {refCode ? (
                        <span className="rounded-xs bg-muted px-1.5 py-0.5 font-mono-code text-caption font-semibold text-foreground">
                          {refCode}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={riskBadge.variant}>{riskBadge.label}</Badge>
                      <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                    </div>
                  </div>

                  {/* Isi Utama: Ringkasan & Pemicu */}
                  <div className="space-y-1.5">
                    <p className="text-body font-semibold text-foreground">{log.summary}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <TriggerIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{trigger.label}</span>
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        {log.approvalMethod === 'pin' || log.approvalMethod === 'pin_verified' ? (
                          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{getVerificationLabel(log.approvalMethod)}</span>
                      </span>
                    </div>
                  </div>

                  {/* Toggle Lihat Detail Bukti Persetujuan HITL */}
                  <div className="border-t border-border pt-2.5">
                    <button
                      type="button"
                      onClick={() => toggleExpand(log.id)}
                      aria-expanded={isExpanded}
                      className="inline-flex min-h-12 items-center gap-1.5 rounded-md px-2.5 text-body-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>{isExpanded ? 'Tutup Detail' : 'Lihat Detail'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {/* Inset Panel Detail Bukti HITL (tanpa border/shadow kartu ganda) */}
                  {isExpanded ? (
                    <div className="space-y-3 rounded-md bg-muted p-3.5">
                      <div className="space-y-1">
                        <p className="text-caption font-semibold text-foreground">
                          Perintah / Pemicu Awal
                        </p>
                        <p className="text-body-sm text-foreground">
                          {log.inputTranscript || 'Aksi manual dari aplikasi'}
                        </p>
                      </div>

                      {log.agentReasoning && log.agentReasoning !== '-' ? (
                        <div className="space-y-1 border-t border-border pt-2.5">
                          <p className="text-caption font-semibold text-foreground">
                            Alasan Agen
                          </p>
                          <p className="text-body-sm text-muted-foreground">
                            {log.agentReasoning}
                          </p>
                        </div>
                      ) : null}

                      <PayloadDetailRows payload={log.actionPayload} />

                      <div className="space-y-1.5 border-t border-border pt-2.5">
                        <p className="text-caption font-semibold text-foreground">
                          Bukti Persetujuan HITL
                        </p>
                        <dl className="space-y-1 text-caption">
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="text-muted-foreground">Metode Verifikasi</dt>
                            <dd className="font-semibold text-foreground">
                              {getVerificationLabel(log.approvalMethod)}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="text-muted-foreground">Disetujui Oleh</dt>
                            <dd className="font-medium text-foreground">
                              {log.approvedBy || 'Pemilik Warung'}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="text-muted-foreground">Waktu Eksekusi</dt>
                            <dd className="font-mono-code text-foreground">
                              {formatFullAuditTimestamp(log.approvedAt || log.createdAt)}
                            </dd>
                          </div>
                        </dl>
                      </div>

                      {log.executionResult ? (
                        <div className="space-y-1 border-t border-border pt-2.5">
                          <p className="text-caption font-semibold text-foreground">
                            Hasil Eksekusi
                          </p>
                          <p className="text-body-sm text-foreground">{log.executionResult}</p>
                        </div>
                      ) : null}

                      {relatedLink ? (
                        <div className="border-t border-border pt-2.5">
                          <Link
                            to={relatedLink.to}
                            className={cn(
                              buttonVariants({ variant: 'outline', size: 'sm' }),
                              'w-full sm:w-auto',
                            )}
                          >
                            <span>{relatedLink.label}</span>
                            <ExternalLink className="h-4 w-4" aria-hidden="true" />
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      </div>
    </section>
  );
}

export default AgentHistoryPage;
