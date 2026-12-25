import * as React from 'react';
import { Check, CircleAlert, ExternalLink, Minus, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { PinModal6Digit } from '@/components/global/PinModal6Digit';
import { cn, formatNumber, formatRupiah, formatTimeWIB } from '@/lib/utils';

const RISK_BADGE_MAP = {
  low: { variant: 'low', label: 'Risiko Rendah' },
  medium: { variant: 'medium', label: 'Risiko Sedang' },
  high: { variant: 'high', label: 'Risiko Tinggi · Butuh PIN' },
};

const STATUS_BADGE_MAP = {
  pending: { variant: 'neutral', label: 'Menunggu' },
  approved: { variant: 'safe', label: 'Berhasil Dieksekusi' },
  rejected: { variant: 'neutral', label: 'Ditolak' },
  failed: { variant: 'critical', label: 'Gagal' },
  expired: { variant: 'neutral', label: 'Kedaluwarsa' },
};

/**
 * Kartu Persetujuan HITL 3 Tingkat Risiko (DESIGN.md §2.2 & §5.5):
 * - Permukaan #FFFFFF + border netral seragam 1px solid #E5E2DC (tanpa border kiri berwarna)
 * - Tingkat risiko hanya ditandai melalui Badge Pill di header kartu dan tombol aksi
 * - Risiko Tinggi otomatis membuka PinModal6Digit saat tombol utama ditekan
 */
export function HITLCard({
  card,
  onApprove,
  onReject,
  disabled = false,
  className,
}) {
  const [isEditing, setIsEditing] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [pinModalOpen, setPinModalOpen] = React.useState(false);
  const [localError, setLocalError] = React.useState('');
  const isSubmittingRef = React.useRef(false);

  // State edit lokal yang otomatis terikat pada card.toolCallId aktif (tanpa setState-in-effect)
  const [editSession, setEditSession] = React.useState({
    cardId: card?.toolCallId || '',
    items: null,
    changes: null,
    waMessage: null,
  });

  const isSameSession = editSession.cardId === (card?.toolCallId || '');
  const editedItems = (isSameSession && editSession.items) || card?.args?.items || [];
  const editedChanges = (isSameSession && editSession.changes) || card?.args?.changes || [];
  const editedWaMessage =
    isSameSession && editSession.waMessage !== null
      ? editSession.waMessage
      : card?.args?.waMessage || '';

  const updateEditSession = (updater) => {
    const currentId = card?.toolCallId || '';
    setEditSession((prev) => {
      const base =
        prev.cardId === currentId
          ? prev
          : {
              cardId: currentId,
              items: card?.args?.items || [],
              changes: card?.args?.changes || [],
              waMessage: card?.args?.waMessage || '',
            };
      return updater(base);
    });
  };

  if (!card) return null;

  const riskLevel = card.riskLevel || 'low';
  const status = card.status || 'pending';
  const isPending = status === 'pending';
  const riskMeta = RISK_BADGE_MAP[riskLevel] || RISK_BADGE_MAP.low;
  const statusMeta = STATUS_BADGE_MAP[status] || STATUS_BADGE_MAP.pending;

  const buildEditedArgs = () => {
    const next = {};
    if (editedItems.length > 0) {
      next.items = editedItems;
      if (card.toolName === 'draftPurchaseOrder') {
        next.estimatedTotal = editedItems.reduce(
          (sum, it) => sum + Number(it.qtyOrdered || 1) * Number(it.unitPriceEstimate || 0),
          0,
        );
      } else {
        next.totalAmount = editedItems.reduce(
          (sum, it) => sum + Number(it.qty || 1) * Number(it.sellPrice || 0),
          0,
        );
      }
    }
    if (editedChanges.length > 0) {
      next.changes = editedChanges;
    }
    if (typeof card.args?.waMessage === 'string') {
      next.waMessage = editedWaMessage.trim();
    }
    return Object.keys(next).length > 0 ? next : null;
  };

  const handleAdjustItemQty = (index, delta) => {
    updateEditSession((base) => ({
      ...base,
      items: (base.items || card?.args?.items || []).map((item, i) => {
        if (i !== index) return item;
        if (card.toolName === 'draftPurchaseOrder') {
          const nextQty = Math.max(1, Number(item.qtyOrdered || 1) + delta);
          return { ...item, qtyOrdered: nextQty };
        }
        const nextQty = Math.max(1, Number(item.qty || 1) + delta);
        return {
          ...item,
          qty: nextQty,
          subtotal: nextQty * Number(item.sellPrice || 0),
        };
      }),
    }));
  };

  const handleAdjustChangeQty = (index, delta) => {
    updateEditSession((base) => ({
      ...base,
      changes: (base.changes || card?.args?.changes || []).map((ch, i) => {
        if (i !== index) return ch;
        const nextQty = Math.max(0, Number(ch.afterQty ?? 1) + delta);
        return { ...ch, afterQty: nextQty };
      }),
    }));
  };

  const executeApprove = async (pin = '') => {
    if (!onApprove || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setLocalError('');
    try {
      await onApprove(card.toolCallId, {
        approvalMethod: riskLevel === 'high' ? 'pin' : 'screen',
        pin,
        editedArgs: buildEditedArgs(),
      });
      setIsEditing(false);
    } catch (err) {
      setLocalError(err?.message || 'Gagal menjalankan tindakan. Silakan coba lagi.');
      if (err?.status === 403 || err?.status === 429) {
        throw err;
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handlePrimaryClick = () => {
    if (!isPending || disabled || isSubmittingRef.current || isSubmitting) return;
    setLocalError('');
    if (riskLevel === 'high') {
      if (typeof card.args?.waMessage === 'string' && !editedWaMessage.trim()) {
        setLocalError('Pesan WhatsApp tidak boleh kosong.');
        return;
      }
      setPinModalOpen(true);
      return;
    }
    executeApprove('');
  };

  const handleRejectClick = async () => {
    if (!onReject || !isPending || disabled || isSubmittingRef.current || isSubmitting) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setLocalError('');
    try {
      await onReject(card.toolCallId);
    } catch (err) {
      setLocalError(err?.message || 'Gagal membatalkan tindakan.');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const displayTotal =
    card.toolName === 'draftPurchaseOrder'
      ? editedItems.reduce(
          (sum, it) => sum + Number(it.qtyOrdered || 1) * Number(it.unitPriceEstimate || 0),
          0,
        ) || card.args?.estimatedTotal
      : card.toolName === 'recordKasbonPayment'
        ? card.args?.amount
        : card.toolName === 'sendKasbonReminders' || card.toolName === 'sendKasbonReminderWA'
          ? card.args?.amount
          : editedItems.reduce(
              (sum, it) => sum + Number(it.subtotal ?? Number(it.qty || 1) * Number(it.sellPrice || 0)),
              0,
            ) || card.args?.totalAmount;

  const recipientName = card.args?.supplierName || card.args?.customerName || '';
  const recipientPhone = card.args?.supplierPhone || card.args?.customerPhone || '';
  const isKasbonSaleCard =
    (card.toolName === 'recordSale' && card.args?.paymentMethod === 'kasbon') ||
    card.toolName === 'recordKasbon';
  const isDestructiveAction =
    Boolean(card.destructive) ||
    ['deleteProduct', 'deleteSupplier', 'cancelTransaction', 'resetDemo'].includes(card.toolName);
  const canEditCard =
    card.allowEdit !== false &&
    (editedItems.length > 0 ||
      editedChanges.length > 0 ||
      (typeof card.args?.waMessage === 'string' && card.args.waMessage.length > 0));
  const primaryHighLabel =
    card.primaryLabel ||
    (card.toolName === 'deleteProduct' || card.toolName === 'deleteSupplier'
      ? 'Hapus Permanen'
      : 'Konfirmasi dengan PIN');
  const rejectLabel = card.rejectLabel || (riskLevel === 'high' ? 'Tolak' : 'Batal');

  return (
    <>
      <article
        className={cn(
          'flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground',
          className,
        )}
      >
        {/* Baris 1: Badge Pill Risiko (kiri) + Badge Pill Status (kanan) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant={riskMeta.variant}>{riskMeta.label}</Badge>
          <Badge variant={statusMeta.variant}>
            {status === 'approved' ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
            {status === 'failed' ? <CircleAlert className="h-3 w-3" aria-hidden="true" /> : null}
            {statusMeta.label}
          </Badge>
        </div>

        {/* Judul Aksi & Keterangan Dampak */}
        <div className="space-y-1">
          <h3 className="text-card text-foreground">{card.title}</h3>
          {card.description ? (
            <p className="text-body-sm text-muted-foreground">{card.description}</p>
          ) : null}
        </div>

        {/* Tujuan untuk WA / Supplier / Pelanggan */}
        {recipientName ? (
          isKasbonSaleCard ? (
            <div className="space-y-1.5 text-body-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground">Pelanggan</span>
                <span className="font-semibold text-foreground">{recipientName}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground">Nomor WA</span>
                {recipientPhone ? (
                  <span className="font-mono-code font-medium text-foreground">
                    {recipientPhone}
                  </span>
                ) : (
                  <span className="text-caption text-muted-foreground">Belum diisi</span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
              <span className="text-muted-foreground">Tujuan</span>
              <span className="font-semibold text-foreground">
                {recipientName}
                {recipientPhone ? (
                  <span className="ml-1.5 font-mono-code font-normal text-muted-foreground">
                    {recipientPhone}
                  </span>
                ) : null}
              </span>
            </div>
          )
        ) : null}

        {/* Detail Item Penjualan / Kasbon / PO */}
        {editedItems.length > 0 ? (
          <div className="divide-y divide-border border-y border-border">
            {editedItems.map((item, idx) => {
              const isPo = card.toolName === 'draftPurchaseOrder';
              const qty = isPo ? item.qtyOrdered : item.qty;
              const unit = isPo ? item.purchaseUnit : item.sellUnit;
              const hasPoRefPrice = isPo
                ? item.hasRefPrice !== undefined
                  ? Boolean(item.hasRefPrice)
                  : Number(item.unitPriceEstimate || 0) > 0
                : true;
              const rowSubtotal = isPo
                ? Number(item.qtyOrdered || 1) * Number(item.unitPriceEstimate || 0)
                : Number(item.subtotal ?? Number(item.qty || 1) * Number(item.sellPrice || 0));

              const normUnit = (v) => {
                const s = String(v || '').trim().toLowerCase();
                return s === 'buah' || s === 'biji' || s === 'pc' ? 'pcs' : s;
              };
              const isDifferentUnit =
                Boolean(unit) &&
                Boolean(item.sellUnit) &&
                normUnit(unit) !== normUnit(item.sellUnit);
              const unitsPerPack = Number(item.unitsPerPurchase || 1);
              const showPoConversion = isPo && isDifferentUnit && unitsPerPack > 1;
              const isPoConversionUnknown =
                isPo &&
                (Boolean(item.conversionUnknown) || (isDifferentUnit && unitsPerPack <= 1));

              return (
                <div
                  key={`${item.productId || item.productName}-${idx}`}
                  className="flex items-center justify-between gap-2 py-2.5 text-body-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">{item.productName}</p>
                    <p className="text-caption text-muted-foreground tabular-nums">
                      {formatNumber(qty)} {unit}
                      {showPoConversion
                        ? ` (${formatNumber(qty * unitsPerPack)} ${item.sellUnit || 'pcs'})`
                        : isPoConversionUnknown
                          ? ` · isi per ${unit} belum diatur`
                          : ''}
                    </p>
                  </div>

                  {isEditing && isPending ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAdjustItemQty(idx, -1)}
                        aria-label={`Kurangi ${item.productName}`}
                        className="inline-flex h-12 w-12 items-center justify-center rounded-sm border border-border bg-card text-foreground hover:bg-muted"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span className="w-8 text-center text-label font-semibold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAdjustItemQty(idx, 1)}
                        aria-label={`Tambah ${item.productName}`}
                        className="inline-flex h-12 w-12 items-center justify-center rounded-sm border border-border bg-card text-foreground hover:bg-muted"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : isPo && !hasPoRefPrice ? (
                    <span className="shrink-0 text-right text-caption text-muted-foreground">
                      Belum ada ref.
                    </span>
                  ) : (
                    <span className="shrink-0 text-right font-semibold text-foreground tabular-nums">
                      {formatRupiah(rowSubtotal)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Detail Pembayaran Kasbon */}
        {card.toolName === 'recordKasbonPayment' && card.args ? (
          <div className="space-y-1.5 rounded-sm bg-muted p-3 text-body-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Kasbon sebelumnya</span>
              <span className="font-medium text-foreground tabular-nums">
                {formatRupiah(card.args.beforeBalance)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Dibayar sekarang</span>
              <span className="font-semibold text-status-safe-fg tabular-nums">
                {formatRupiah(card.args.amount)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-1.5">
              <span className="font-semibold text-foreground">Sisa kasbon</span>
              <span className="font-bold text-foreground tabular-nums">
                {formatRupiah(card.args.afterBalance)}
              </span>
            </div>
          </div>
        ) : null}

        {/* Tabel Sebelum -> Sesudah untuk Risiko Sedang */}
        {editedChanges.length > 0 ? (
          <div className="overflow-x-auto rounded-sm border border-border">
            <table className="w-full min-w-[260px] border-collapse text-body-sm">
              <thead>
                <tr className="bg-muted text-left text-caption font-semibold text-muted-foreground">
                  <th className="px-3 py-2">Barang</th>
                  <th className="px-3 py-2 text-right">Sebelum</th>
                  <th className="px-3 py-2 text-right">Sesudah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card">
                {editedChanges.map((ch, idx) => (
                  <tr key={`${ch.productId || ch.productName}-${idx}`}>
                    <td className="px-3 py-2 font-medium text-foreground">{ch.productName}</td>
                    <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">
                      {ch.beforeQty} {ch.sellUnit || ''}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-foreground tabular-nums">
                      {isEditing && isPending ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleAdjustChangeQty(idx, -1)}
                            aria-label={`Kurangi ${ch.productName}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-sm border border-border bg-card hover:bg-muted"
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <span className="w-7 text-center tabular-nums">{ch.afterQty}</span>
                          <button
                            type="button"
                            onClick={() => handleAdjustChangeQty(idx, 1)}
                            aria-label={`Tambah ${ch.productName}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-sm border border-border bg-card hover:bg-muted"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        `${ch.afterQty} ${ch.sellUnit || ''}`
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {/* Tabel Perubahan Field Sebelum -> Sesudah (Supplier, Produk, Pelanggan, Pengaturan) */}
        {Array.isArray(card.args?.fieldChanges) && card.args.fieldChanges.length > 0 ? (
          <div className="overflow-x-auto rounded-sm border border-border">
            <table className="w-full min-w-[260px] border-collapse text-body-sm">
              <thead>
                <tr className="bg-muted text-left text-caption font-semibold text-muted-foreground">
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Sebelum</th>
                  <th className="px-3 py-2">Sesudah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card">
                {card.args.fieldChanges.map((fc, idx) => {
                  const isNumericField = /whatsapp|telepon|hp|harga|stok|total/i.test(
                    String(fc.label || ''),
                  );
                  return (
                    <tr key={`${fc.label}-${idx}`}>
                      <td className="px-3 py-2 font-medium text-foreground">{fc.label}</td>
                      <td
                        className={cn(
                          'break-words px-3 py-2 text-muted-foreground',
                          isNumericField && 'font-mono-code text-caption tabular-nums',
                        )}
                      >
                        {fc.before ?? '-'}
                      </td>
                      <td
                        className={cn(
                          'break-words px-3 py-2 font-semibold text-foreground',
                          isNumericField && 'font-mono-code text-caption tabular-nums',
                        )}
                      >
                        {fc.after ?? '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {/* Dampak Perubahan (Risiko Sedang) */}
        {Array.isArray(card.args?.impacts) && card.args.impacts.length > 0 ? (
          <div className="rounded-sm bg-muted p-3 text-body-sm">
            <p className="text-caption font-semibold text-muted-foreground">Dampak perubahan</p>
            <ul className="mt-1 space-y-0.5 text-foreground tabular-nums">
              {card.args.impacts.map((imp, i) => (
                <li key={i}>{imp}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Draf Pesan WA untuk Risiko Tinggi */}
        {typeof card.args?.waMessage === 'string' && card.args.waMessage ? (
          <div className="space-y-1.5">
            <p className="text-caption font-semibold text-muted-foreground">Draf pesan WhatsApp</p>
            {isEditing && isPending ? (
              <Textarea
                value={editedWaMessage}
                onChange={(e) =>
                  updateEditSession((base) => ({ ...base, waMessage: e.target.value }))
                }
                rows={4}
                aria-label="Edit draf pesan WhatsApp"
                className="min-h-24 text-body-sm"
              />
            ) : (
              <div className="whitespace-pre-line rounded-sm bg-muted p-3 text-body-sm text-foreground">
                {editedWaMessage}
              </div>
            )}
          </div>
        ) : null}

        {/* Alasan Jarvis */}
        {card.reasoning && riskLevel !== 'low' ? (
          <div className="rounded-sm bg-muted p-3 text-body-sm">
            <p className="text-caption font-semibold text-muted-foreground">Alasan Notara</p>
            <p className="mt-1 text-foreground">{card.reasoning}</p>
          </div>
        ) : null}

        {/* Total Nominal Rupiah */}
        {typeof displayTotal === 'number' && displayTotal > 0 && card.toolName !== 'recordKasbonPayment' ? (
          <div className="flex items-center justify-between pt-1">
            <span className="text-body-sm font-semibold text-muted-foreground">
              {card.toolName === 'draftPurchaseOrder' ? 'Estimasi total' : 'Total'}
            </span>
            <span className="text-card font-bold text-foreground tabular-nums">
              {formatRupiah(displayTotal)}
            </span>
          </div>
        ) : null}

        {/* Pesan Error Lokal (hanya tampil saat kartu masih menunggu tindakan) */}
        {isPending && localError ? (
          <p role="alert" className="text-body-sm font-medium text-destructive">
            {localError}
          </p>
        ) : null}

        {/* Tombol Aksi (Hanya saat Menunggu) */}
        {isPending ? (
          <div className="flex flex-col gap-2 pt-1">
            {riskLevel === 'low' ? (
              <>
                <Button
                  variant="default"
                  onClick={handlePrimaryClick}
                  disabled={disabled || isSubmitting}
                  loading={isSubmitting}
                  className="w-full"
                >
                  {card.primaryLabel || 'OK / Simpan'}
                </Button>
                <div className={cn('grid gap-2', canEditCard ? 'grid-cols-2' : 'grid-cols-1')}>
                  {canEditCard ? (
                    <Button
                      variant="secondary"
                      onClick={() => setIsEditing((prev) => !prev)}
                      disabled={disabled || isSubmitting}
                      className="w-full"
                    >
                      {isEditing ? 'Selesai Edit' : 'Edit'}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    onClick={handleRejectClick}
                    disabled={disabled || isSubmitting}
                    className="w-full"
                  >
                    {rejectLabel}
                  </Button>
                </div>
                <p className="text-center text-caption text-muted-foreground">
                  atau ucapkan "OK"
                </p>
              </>
            ) : null}

            {riskLevel === 'medium' ? (
              <>
                <Button
                  variant="default"
                  onClick={handlePrimaryClick}
                  disabled={disabled || isSubmitting}
                  loading={isSubmitting}
                  className="w-full"
                >
                  {card.primaryLabel || 'Konfirmasi Perubahan'}
                </Button>
                <div className={cn('grid gap-2', canEditCard ? 'grid-cols-2' : 'grid-cols-1')}>
                  {canEditCard ? (
                    <Button
                      variant="secondary"
                      onClick={() => setIsEditing((prev) => !prev)}
                      disabled={disabled || isSubmitting}
                      className="w-full"
                    >
                      {isEditing ? 'Selesai Edit' : 'Edit'}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    onClick={handleRejectClick}
                    disabled={disabled || isSubmitting}
                    className="w-full"
                  >
                    {rejectLabel}
                  </Button>
                </div>
                <p className="text-center text-caption text-muted-foreground">
                  atau ucapkan "OK"
                </p>
              </>
            ) : null}

            {riskLevel === 'high' ? (
              <>
                <Button
                  variant={isDestructiveAction ? 'destructive' : 'default'}
                  onClick={handlePrimaryClick}
                  disabled={disabled || isSubmitting}
                  loading={isSubmitting}
                  className="w-full"
                >
                  {primaryHighLabel}
                </Button>
                <div className={cn('grid gap-2', canEditCard ? 'grid-cols-2' : 'grid-cols-1')}>
                  {canEditCard ? (
                    <Button
                      variant="secondary"
                      onClick={() => setIsEditing((prev) => !prev)}
                      disabled={disabled || isSubmitting}
                      className="w-full"
                    >
                      {isEditing ? 'Selesai Edit' : 'Edit'}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    onClick={handleRejectClick}
                    disabled={disabled || isSubmitting}
                    className="w-full"
                  >
                    {rejectLabel}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        {/* Ringkasan Siklus Selesai */}
        {status === 'approved' ? (
          <div className="space-y-2.5 border-t border-border pt-2.5">
            <p className="text-body-sm font-medium text-status-safe-fg tabular-nums">
              Tersimpan{card.executedAt ? ` ${formatTimeWIB(card.executedAt)}` : ''}
              {card.executionResult ? ` · ${card.executionResult}` : ''}
            </p>
            {card.waUrl ? (
              <a
                href={card.waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-[#166534] px-4 py-2.5 text-label font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:bg-[#15803D]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Buka WhatsApp
              </a>
            ) : null}
          </div>
        ) : null}

        {status === 'rejected' ? (
          <p className="border-t border-border pt-2.5 text-body-sm text-muted-foreground">
            Tindakan dibatalkan oleh pemilik warung.
          </p>
        ) : null}

        {status === 'expired' ? (
          <p className="border-t border-border pt-2.5 text-body-sm text-muted-foreground">
            Sudah lewat 15 menit. Ucapkan ulang perintah untuk menyusun kartu baru.
          </p>
        ) : null}
      </article>

      {/* Modal PIN 6 Digit untuk Risiko Tinggi */}
      <PinModal6Digit
        open={pinModalOpen}
        onOpenChange={setPinModalOpen}
        contextLabel={`Untuk: ${card.title}`}
        onSuccess={(verifiedPin) => executeApprove(verifiedPin)}
      />
    </>
  );
}

export default HITLCard;
