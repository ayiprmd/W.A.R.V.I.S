import * as React from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Clock,
  MessageSquare,
  Minus,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  Send,
  Truck,
} from 'lucide-react';
import { productService, restockService, supplierService } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { HITLCard } from '@/components/global/HITLCard';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Textarea } from '@/components/ui/input';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn, formatDateTimeWIB, formatNumber, formatRupiah } from '@/lib/utils';

const PO_STATUS_FILTERS = [
  { value: 'all', label: 'Semua' },
  { value: 'active', label: 'Berjalan' },
  { value: 'completed', label: 'Selesai' },
];

function getPoStatusBadge(status) {
  if (status === 'draft') {
    return { variant: 'neutral', label: 'Draf PO' };
  }
  if (status === 'waiting' || status === 'sent') {
    return { variant: 'selected', label: 'Terkirim ke Supplier' };
  }
  if (status === 'partial') {
    return { variant: 'warning', label: 'Diterima Sebagian' };
  }
  if (status === 'completed' || status === 'received') {
    return { variant: 'safe', label: 'Selesai' };
  }
  return { variant: 'neutral', label: 'Dibatalkan' };
}

function shouldShowPackConversion(item) {
  const norm = (v) => {
    const s = String(v || '').trim().toLowerCase();
    return s === 'buah' || s === 'biji' || s === 'pc' ? 'pcs' : s;
  };
  const pack = norm(item?.purchaseUnit || item?.packUnit);
  const sell = norm(item?.sellUnit || item?.unit);
  const conv = Number(item?.unitsPerPurchase || item?.packConversion || 1);
  return Boolean(pack && sell && pack !== sell && conv > 1 && !item?.conversionUnknown);
}

function buildWaDraftMessage(storeName, supplierName, items) {
  const lines = items
    .filter((it) => it.qtyOrdered > 0)
    .map((it) => {
      if (shouldShowPackConversion(it)) {
        const totalSellUnits = it.qtyOrdered * (it.unitsPerPurchase || 1);
        return `- ${it.productName}: ${it.qtyOrdered} ${it.purchaseUnit} (${totalSellUnits} ${it.sellUnit})`;
      }
      return `- ${it.productName}: ${it.qtyOrdered} ${it.purchaseUnit}`;
    });
  return `Halo ${supplierName}, saya dari ${storeName} ingin memesan:\n${lines.join('\n')}\nMohon konfirmasi total harga terbaru dan jadwal pengiriman. Terima kasih.`;
}

export function RestockPage() {
  const { store } = useAuth();
  const { isOnline, dataVersion, bumpDataVersion, showToast } = useJarvis();
  const storeName = store?.name || 'Warung Berkah Jaya';

  const [activeTab, setActiveTab] = React.useState('recommendations');
  const [poFilter, setPoFilter] = React.useState('all');
  const [currentYear] = React.useState(() => new Date().getFullYear());

  // Data state
  const [recommendations, setRecommendations] = React.useState([]);
  const [alreadyOrdered, setAlreadyOrdered] = React.useState([]);
  const [purchaseOrders, setPurchaseOrders] = React.useState([]);
  const [allProducts, setAllProducts] = React.useState([]);
  const [allSuppliers, setAllSuppliers] = React.useState([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [reloadTick, setReloadTick] = React.useState(0);

  // Draft PO adjustments per product / supplier
  const [draftQtyMap, setDraftQtyMap] = React.useState({});
  const [waMessageOverrides, setWaMessageOverrides] = React.useState({});
  const [editingWaSupplierId, setEditingWaSupplierId] = React.useState(null);

  // HITL Risiko Tinggi Confirmation Sheet (menggunakan HITLCard + PinModal6Digit)
  const [confirmDraft, setConfirmDraft] = React.useState(null);

  // Receive Goods Sheet state
  const [receiveTarget, setReceiveTarget] = React.useState(null);
  const [receiveItems, setReceiveItems] = React.useState([]);
  const [receiveTotalInput, setReceiveTotalInput] = React.useState('');
  const [partialAction, setPartialAction] = React.useState('close'); // 'close' | 'wait_remaining'
  const [receiveError, setReceiveError] = React.useState('');
  const [isReceiving, setIsReceiving] = React.useState(false);

  // Barang Masuk Langsung (tanpa PO, PRD §9.1H)
  const [directOpen, setDirectOpen] = React.useState(false);
  const [directSupplierId, setDirectSupplierId] = React.useState('');
  const [directProductId, setDirectProductId] = React.useState('');
  const [directQty, setDirectQty] = React.useState('1');
  const [directUsePurchaseUnit, setDirectUsePurchaseUnit] = React.useState(true);
  const [directTotal, setDirectTotal] = React.useState('');
  const [directError, setDirectError] = React.useState('');
  const [savingDirect, setSavingDirect] = React.useState(false);

  // Cancel PO dialog state
  const [cancelPoTarget, setCancelPoTarget] = React.useState(null);
  const [cancellingPoId, setCancellingPoId] = React.useState('');

  React.useEffect(() => {
    let active = true;
    Promise.all([
      restockService.getRecommendations(),
      restockService.listPurchaseOrders({ status: 'all' }),
      productService.list(),
      supplierService.list(),
    ])
      .then(([recRes, poRes, prodRes, supRes]) => {
        if (!active) return;
        setRecommendations(recRes?.recommendations || []);
        setAlreadyOrdered(recRes?.alreadyOrdered || []);
        setPurchaseOrders(poRes || []);
        setAllProducts(Array.isArray(prodRes) ? prodRes : []);
        setAllSuppliers(Array.isArray(supRes) ? supRes : []);
      })
      .catch(() => {
        if (!active) return;
        showToast('Gagal memuat data rekomendasi restock dan pesanan.', 'danger');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataVersion, reloadTick, showToast]);

  const refreshData = () => {
    setReloadTick((t) => t + 1);
    bumpDataVersion();
  };

  // Group matched recommendations into automatic PO drafts per supplier
  const supplierDrafts = React.useMemo(() => {
    const groups = new Map();

    for (const rec of recommendations) {
      if (rec.noSupplier || !rec.supplier) continue;
      const supId = rec.supplier.id;
      if (!groups.has(supId)) {
        groups.set(supId, {
          supplier: rec.supplier,
          items: [],
        });
      }
      const qtyOrdered =
        draftQtyMap[rec.productId] !== undefined
          ? draftQtyMap[rec.productId]
          : rec.suggestedPurchaseQty;
      const unitPriceEstimate =
        rec.referencePrice?.pricePerPurchaseUnit ||
        Math.round((rec.estimatedSubtotal || 0) / Math.max(1, rec.suggestedPurchaseQty)) ||
        0;

      groups.get(supId).items.push({
        productId: rec.productId,
        productName: rec.productName,
        purchaseUnit: rec.purchaseUnit,
        sellUnit: rec.sellUnit,
        unitsPerPurchase: rec.unitsPerPurchase || 1,
        qtyOrdered,
        unitPriceEstimate,
        subtotal: qtyOrdered * unitPriceEstimate,
        salesVelocityPerDay: rec.salesVelocityPerDay,
        stock: rec.stock,
      });
    }

    const basePoSeq = 143 + purchaseOrders.length;
    return Array.from(groups.values()).map((group, idx) => {
      const activeItems = group.items.filter((i) => i.qtyOrdered > 0);
      const estimatedTotal = activeItems.reduce((sum, i) => sum + i.subtotal, 0);
      const autoMessage = buildWaDraftMessage(storeName, group.supplier.name, activeItems);
      const waMessage =
        waMessageOverrides[group.supplier.id] !== undefined
          ? waMessageOverrides[group.supplier.id]
          : autoMessage;
      const previewCode = `PO-${currentYear}-${String(basePoSeq + idx).padStart(4, '0')}`;
      const reasoning = activeItems
        .map(
          (it) =>
            `${it.productName} sisa ${it.stock} ${it.sellUnit}, laku ${it.salesVelocityPerDay}/hari`,
        )
        .join('; ');

      return {
        previewCode,
        supplier: group.supplier,
        items: group.items,
        activeItems,
        estimatedTotal,
        autoMessage,
        waMessage,
        reasoning: reasoning || `Pesanan restock otomatis ke ${group.supplier.name}.`,
      };
    });
  }, [
    recommendations,
    draftQtyMap,
    purchaseOrders.length,
    storeName,
    waMessageOverrides,
    currentYear,
  ]);

  const activePoList = React.useMemo(
    () =>
      purchaseOrders.filter((po) => {
        const s = po.displayStatus || po.status;
        return s === 'waiting' || s === 'partial' || s === 'draft';
      }),
    [purchaseOrders],
  );

  const visiblePurchaseOrders = React.useMemo(() => {
    const isPoActive = (po) => {
      const s = po.displayStatus || po.status;
      return s === 'waiting' || s === 'partial' || s === 'draft';
    };
    const isPoDone = (po) => {
      const s = po.displayStatus || po.status;
      return s === 'completed' || s === 'cancelled';
    };

    const sorted = [...purchaseOrders].sort((a, b) => {
      const aActive = isPoActive(a) ? 0 : 1;
      const bActive = isPoActive(b) ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    if (poFilter === 'active') {
      return sorted.filter(isPoActive);
    }
    if (poFilter === 'completed') {
      return sorted.filter(isPoDone);
    }
    return sorted;
  }, [purchaseOrders, poFilter]);

  const adjustDraftQty = (productId, fallbackQty, delta) => {
    setDraftQtyMap((prev) => {
      const current = prev[productId] !== undefined ? prev[productId] : fallbackQty;
      const next = Math.max(0, Number(current) + delta);
      return { ...prev, [productId]: next };
    });
  };

  // HITL Risiko Tinggi: Open Confirmation Sheet (HITLCard -> PinModal6Digit -> createPurchaseOrders)
  const handleOpenSendConfirmation = (draft) => {
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    if (draft.activeItems.length === 0) {
      showToast('Tambahkan minimal satu item pesanan terlebih dahulu.', 'danger');
      return;
    }
    setConfirmDraft(draft);
  };

  const handleApproveSendPoViaHitl = async (_toolCallId, { pin, editedArgs }) => {
    if (!confirmDraft) return;
    const finalItems = (editedArgs?.items || confirmDraft.activeItems).map((it) => ({
      productId: it.productId,
      productName: it.productName,
      purchaseUnit: it.purchaseUnit,
      sellUnit: it.sellUnit,
      unitsPerPurchase: it.unitsPerPurchase,
      qtyOrdered: it.qtyOrdered,
      unitPriceEstimate: it.unitPriceEstimate,
    }));
    const finalTotal =
      editedArgs?.estimatedTotal !== undefined
        ? editedArgs.estimatedTotal
        : confirmDraft.estimatedTotal;
    const finalMessage =
      typeof editedArgs?.waMessage === 'string' && editedArgs.waMessage.trim()
        ? editedArgs.waMessage.trim()
        : confirmDraft.waMessage;

    const orderPayload = {
      previewCode: confirmDraft.previewCode,
      supplierId: confirmDraft.supplier.id,
      supplierName: confirmDraft.supplier.name,
      supplierPhone: confirmDraft.supplier.phone,
      waMessage: finalMessage,
      estimatedTotal: finalTotal,
      reasoning: confirmDraft.reasoning,
      items: finalItems,
    };

    const res = await restockService.createPurchaseOrders({
      orders: [orderPayload],
      pin,
    });
    const createdPo = res?.orders?.[0];
    showToast(
      `Pesanan ${createdPo?.code || orderPayload.previewCode} terkirim ke ${orderPayload.supplierName}.`,
      'success',
    );
    setWaMessageOverrides((prev) => {
      const next = { ...prev };
      delete next[orderPayload.supplierId];
      return next;
    });
    setConfirmDraft(null);
    setActiveTab('orders');
    setPoFilter('all');
    refreshData();
  };

  const openDirectReceiveSheet = () => {
    setDirectSupplierId('');
    setDirectProductId(allProducts[0]?.id || '');
    setDirectQty('1');
    setDirectUsePurchaseUnit(true);
    setDirectTotal('');
    setDirectError('');
    setDirectOpen(true);
  };

  const selectedDirectProduct = React.useMemo(
    () => allProducts.find((p) => p.id === directProductId) || null,
    [allProducts, directProductId],
  );

  const handleSubmitDirectReceive = async (event) => {
    event.preventDefault();
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    setDirectError('');
    if (!selectedDirectProduct) {
      setDirectError('Pilih produk terlebih dahulu.');
      return;
    }
    const qtyNum = Math.max(0, Number(directQty) || 0);
    if (qtyNum <= 0) {
      setDirectError('Jumlah barang masuk harus lebih dari 0.');
      return;
    }
    const totalNum = Math.max(0, Number(directTotal) || 0);
    const unitsPerPurchase = directUsePurchaseUnit
      ? selectedDirectProduct.unitsPerPurchase || 1
      : 1;
    const addedSellUnits = qtyNum * unitsPerPurchase;
    const pricePerUnit = totalNum > 0 ? Math.round(totalNum / qtyNum) : 0;
    const newCostPerSellUnit =
      totalNum > 0 && addedSellUnits > 0 ? Math.round(totalNum / addedSellUnits) : 0;

    setSavingDirect(true);
    try {
      await restockService.directReceive({
        supplierId: directSupplierId || null,
        actualTotal: totalNum,
        items: [
          {
            productId: selectedDirectProduct.id,
            qty: qtyNum,
            usePurchaseUnit: directUsePurchaseUnit,
            pricePerUnit,
            newCostPerSellUnit,
          },
        ],
      });
      setDirectOpen(false);
      showToast('Stok dan harga modal berhasil diperbarui.', 'success');
      refreshData();
    } catch (err) {
      setDirectError(err?.message || 'Gagal mencatat barang masuk langsung.');
    } finally {
      setSavingDirect(false);
    }
  };

  // Receive Goods Handlers
  const openReceiveSheet = (po) => {
    const initialItems = (po.items || []).map((item) => {
      const remaining = Math.max(0, Number(item.qtyOrdered || 0) - Number(item.qtyReceived || 0));
      const pricePerPurchase = Number(item.unitPriceActual || item.unitPriceEstimate || 0);
      const normUnit = (v) => {
        const s = String(v || '').trim().toLowerCase();
        return s === 'buah' || s === 'biji' || s === 'pc' ? 'pcs' : s;
      };
      const isDifferentUnit =
        Boolean(item.purchaseUnit) &&
        Boolean(item.sellUnit) &&
        normUnit(item.purchaseUnit) !== normUnit(item.sellUnit);
      const conversionUnknown =
        Boolean(item.conversionUnknown) ||
        (isDifferentUnit && Number(item.unitsPerPurchase || 1) <= 1);
      const initialConv = conversionUnknown ? 0 : item.unitsPerPurchase || 1;
      return {
        productId: item.productId,
        productName: item.productName,
        purchaseUnit: item.purchaseUnit,
        sellUnit: item.sellUnit,
        unitsPerPurchase: initialConv,
        unitsPerPurchaseInput: conversionUnknown ? '' : String(initialConv),
        conversionUnknown,
        qtyOrdered: Number(item.qtyOrdered || 0),
        qtyAlreadyReceived: Number(item.qtyReceived || 0),
        remainingOrdered: remaining,
        qtyReceivedNow: remaining,
        pricePerPurchaseUnit: pricePerPurchase,
      };
    });

    const calcTotal = initialItems.reduce(
      (sum, it) => sum + it.qtyReceivedNow * it.pricePerPurchaseUnit,
      0,
    );

    setReceiveTarget(po);
    setReceiveItems(initialItems);
    setReceiveTotalInput(String(calcTotal));
    setPartialAction('close');
    setReceiveError('');
  };

  const updateReceiveItemConversion = (productId, rawValue) => {
    setReceiveError('');
    const cleanNum = Math.max(0, Math.floor(Number(rawValue) || 0));
    setReceiveItems((prev) =>
      prev.map((it) =>
        it.productId === productId
          ? {
              ...it,
              unitsPerPurchaseInput: rawValue,
              unitsPerPurchase: cleanNum,
            }
          : it,
      ),
    );
  };

  const updateReceiveItemQty = (productId, delta) => {
    setReceiveError('');
    setReceiveItems((prev) => {
      const next = prev.map((it) =>
        it.productId === productId
          ? { ...it, qtyReceivedNow: Math.max(0, Number(it.qtyReceivedNow || 0) + delta) }
          : it,
      );
      const calcTotal = next.reduce(
        (sum, it) => sum + it.qtyReceivedNow * Number(it.pricePerPurchaseUnit || 0),
        0,
      );
      setReceiveTotalInput(String(calcTotal));
      return next;
    });
  };

  const updateReceiveItemPrice = (productId, value) => {
    const numPrice = Math.max(0, Number(value) || 0);
    setReceiveItems((prev) => {
      const next = prev.map((it) =>
        it.productId === productId ? { ...it, pricePerPurchaseUnit: numPrice } : it,
      );
      const calcTotal = next.reduce(
        (sum, it) => sum + it.qtyReceivedNow * Number(it.pricePerPurchaseUnit || 0),
        0,
      );
      setReceiveTotalInput(String(calcTotal));
      return next;
    });
  };

  const hasShortageOnReceive = React.useMemo(
    () =>
      receiveItems.some(
        (it) => it.qtyAlreadyReceived + it.qtyReceivedNow < it.qtyOrdered,
      ),
    [receiveItems],
  );

  const totalSellUnitsAdded = React.useMemo(
    () =>
      receiveItems.reduce(
        (sum, it) =>
          sum +
          Number(it.qtyReceivedNow || 0) *
            (it.conversionUnknown
              ? Number(it.unitsPerPurchase || 0)
              : Number(it.unitsPerPurchase || 1)),
        0,
      ),
    [receiveItems],
  );

  const handleConfirmReceive = async (event) => {
    event.preventDefault();
    if (!receiveTarget) return;
    setReceiveError('');

    const totalQty = receiveItems.reduce((sum, it) => sum + Number(it.qtyReceivedNow || 0), 0);
    if (totalQty <= 0) {
      setReceiveError('Masukkan minimal 1 satuan barang yang diterima.');
      return;
    }

    const missingConvItem = receiveItems.find(
      (it) =>
        Number(it.qtyReceivedNow || 0) > 0 &&
        it.conversionUnknown &&
        Number(it.unitsPerPurchase || 0) < 2,
    );
    if (missingConvItem) {
      setReceiveError(
        `Masukkan isi per ${missingConvItem.purchaseUnit} untuk ${missingConvItem.productName} (minimal 2 ${missingConvItem.sellUnit}) agar penambahan stok akurat.`,
      );
      return;
    }

    setIsReceiving(true);
    try {
      const payloadItems = receiveItems.map((it) => ({
        productId: it.productId,
        qtyReceivedNow: it.qtyReceivedNow,
        unitsPerPack: it.unitsPerPurchase,
        unitsPerPurchase: it.unitsPerPurchase,
        pricePerPurchaseUnit: it.pricePerPurchaseUnit,
        newCostPerSellUnit:
          it.pricePerPurchaseUnit > 0 && it.unitsPerPurchase > 0
            ? Math.round(it.pricePerPurchaseUnit / it.unitsPerPurchase)
            : 0,
      }));
      const updatedPo = await restockService.receiveOrder(receiveTarget.id, {
        items: payloadItems,
        actualTotal: Number(receiveTotalInput) || 0,
        partialAction: hasShortageOnReceive ? partialAction : 'close',
      });
      const code = receiveTarget.code;
      setReceiveTarget(null);
      const updatedStatus = updatedPo?.displayStatus || updatedPo?.status;
      showToast(
        updatedStatus === 'completed' || updatedStatus === 'received'
          ? `Barang masuk untuk ${code} tersimpan. Stok produk otomatis bertambah.`
          : `Penerimaan sebagian ${code} tersimpan. Menunggu sisa kiriman supplier.`,
        'success',
      );
      refreshData();
    } catch (err) {
      setReceiveError(err?.message || 'Gagal mencatat penerimaan barang.');
    } finally {
      setIsReceiving(false);
    }
  };

  const handleCancelPo = async (po) => {
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    setCancellingPoId(po.id);
    try {
      await restockService.cancelOrder(po.id);
      setCancelPoTarget(null);
      showToast(`Pesanan ${po.code} dibatalkan.`, 'success');
      refreshData();
    } catch (err) {
      showToast(err?.message || 'Gagal membatalkan pesanan.', 'danger');
    } finally {
      setCancellingPoId('');
    }
  };

  return (
    <section className="flex flex-col gap-4">
      <header className="space-y-1">
        <h1 className="text-title text-foreground">Restock & Pesanan Supplier</h1>
        <p className="text-body-sm text-muted-foreground">
          Pantau rekomendasi stok menipis, kirim draf pesanan WhatsApp dengan PIN, dan catat barang
          masuk.
        </p>
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="rounded-md border border-border">
          <TabsTrigger value="recommendations">
            <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Rekomendasi & Draf PO</span>
            {recommendations.length > 0 ? (
              <Badge variant="warning" className="ml-0.5 tabular-nums">
                {recommendations.length}
              </Badge>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="orders">
            <Truck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Pesanan Berjalan</span>
            {activePoList.length > 0 ? (
              <Badge variant="selected" className="ml-0.5 tabular-nums">
                {activePoList.length}
              </Badge>
            ) : null}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: REKOMENDASI & DRAF PO OTOMATIS */}
        <TabsContent value="recommendations" className="mt-4 flex flex-col gap-5">
          {isLoading ? (
            <div className="flex flex-col gap-3">
              {[1, 2].map((i) => (
                <Card key={i}>
                  <CardContent className="space-y-2.5 p-4">
                    <div className="h-5 w-48 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-4 w-64 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-12 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <>
              {/* Bagian 1: Rekomendasi Berdasarkan Sales Velocity */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-section text-foreground">
                    Rekomendasi Berdasarkan Sales Velocity
                  </h2>
                  <span className="text-caption font-semibold text-muted-foreground tabular-nums">
                    {recommendations.length} produk
                  </span>
                </div>

                {recommendations.length === 0 ? (
                  <Card>
                    <CardContent className="flex flex-col gap-1.5 p-5">
                      <p className="text-body font-semibold text-foreground">
                        Semua stok produk aman atau sedang dalam pesanan.
                      </p>
                      <p className="text-body-sm text-muted-foreground">
                        Periksa tab Pesanan Berjalan untuk memantau kiriman yang belum datang.
                      </p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {recommendations.map((rec) => {
                      const isOut = rec.stock === 0;
                      const estDays = Math.max(1, Number(rec.estDaysLeft || 0));

                      return (
                        <Card key={rec.productId}>
                          <CardContent className="flex flex-col gap-2.5 p-4">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-card font-semibold text-foreground">
                                  {rec.productName}
                                </p>
                                <p className="font-mono-code text-caption text-muted-foreground">
                                  {rec.sku} · {rec.category}
                                </p>
                              </div>
                              <Badge variant={isOut ? 'critical' : 'warning'}>
                                {isOut ? 'Habis' : 'Menipis'}
                              </Badge>
                            </div>

                            <p className="text-body-sm text-foreground tabular-nums">
                              {isOut
                                ? `Sisa 0 ${rec.sellUnit} · Laku ${rec.salesVelocityPerDay} ${rec.sellUnit}/hari`
                                : `Sisa ${formatNumber(rec.stock)} ${rec.sellUnit} · Laku ${rec.salesVelocityPerDay} ${rec.sellUnit}/hari · Estimasi habis ${estDays} hari`}
                            </p>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                              <div className="space-y-0.5">
                                <p className="text-caption font-semibold text-foreground tabular-nums">
                                  Saran beli: {rec.suggestedPurchaseQty} {rec.purchaseUnit} (
                                  {formatNumber(
                                    rec.suggestedPurchaseQty * (rec.unitsPerPurchase || 1),
                                  )}{' '}
                                  {rec.sellUnit})
                                </p>
                                {rec.supplier ? (
                                  <p className="text-caption text-muted-foreground">
                                    Supplier: {rec.supplier.name}
                                  </p>
                                ) : (
                                  <div className="pt-0.5">
                                    <Badge variant="neutral">Belum ada supplier cocok</Badge>
                                  </div>
                                )}
                              </div>

                              {rec.noSupplier ? (
                                <Link
                                  to="/produk"
                                  className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}
                                >
                                  Atur Supplier
                                </Link>
                              ) : rec.referencePrice ? (
                                <span className="text-caption font-semibold text-muted-foreground tabular-nums">
                                  Ref {formatRupiah(rec.referencePrice.pricePerPurchaseUnit)}/
                                  {rec.purchaseUnit}
                                </span>
                              ) : null}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}

                {alreadyOrdered.length > 0 ? (
                  <Card>
                    <CardContent className="flex flex-col gap-2 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-body-sm font-semibold text-foreground">
                          Sudah Masuk Pesanan Berjalan
                        </p>
                        <Badge variant="selected" className="tabular-nums">
                          {alreadyOrdered.length} produk
                        </Badge>
                      </div>
                      <ul className="space-y-1.5">
                        {alreadyOrdered.map((ord) => (
                          <li
                            key={`${ord.poId}-${ord.productId}`}
                            className="flex items-center justify-between gap-2 text-body-sm"
                          >
                            <span className="text-foreground">
                              {ord.productName}{' '}
                              <span className="text-caption text-muted-foreground">
                                ({ord.supplierName})
                              </span>
                            </span>
                            <span className="font-mono-code text-caption text-muted-foreground">
                              {ord.poCode}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                ) : null}
              </div>

              {/* Bagian 2: Draf PO Otomatis per Supplier */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-section text-foreground">Draf PO Otomatis per Supplier</h2>
                  <span className="text-caption font-semibold text-muted-foreground tabular-nums">
                    {supplierDrafts.length} draf
                  </span>
                </div>

                {supplierDrafts.length === 0 ? (
                  <Card>
                    <CardContent className="p-5">
                      <p className="text-body-sm text-muted-foreground">
                        Belum ada draf PO siap kirim. Tambahkan supplier pada produk yang menipis
                        untuk menyusun draf pesanan otomatis.
                      </p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="flex flex-col gap-4">
                    {supplierDrafts.map((draft) => {
                      const isEditingMsg = editingWaSupplierId === draft.supplier.id;
                      const canSend = draft.activeItems.length > 0;

                      return (
                        <Card key={draft.supplier.id}>
                          <CardContent className="flex flex-col gap-4 p-4">
                            {/* Header Draf PO */}
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono-code text-caption font-semibold text-muted-foreground">
                                    {draft.previewCode}
                                  </span>
                                  <Badge variant="high">Risiko Tinggi · Butuh PIN</Badge>
                                </div>
                                <h3 className="text-card font-semibold text-foreground">
                                  {draft.supplier.name}
                                </h3>
                                <div className="flex items-center gap-1.5 text-caption text-muted-foreground">
                                  <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span className="font-mono-code">{draft.supplier.phone}</span>
                                </div>
                              </div>

                              <div className="text-right">
                                <p className="text-caption text-muted-foreground">
                                  Estimasi Belanja
                                </p>
                                <p className="text-section font-bold text-foreground tabular-nums">
                                  {formatRupiah(draft.estimatedTotal)}
                                </p>
                              </div>
                            </div>

                            {/* Daftar Item & Stepper Qty Pesanan */}
                            <div className="space-y-2 border-t border-border pt-3">
                              <p className="text-caption font-semibold text-muted-foreground">
                                Daftar Barang Pesanan
                              </p>
                              {draft.items.map((item) => (
                                <div
                                  key={item.productId}
                                  className="flex flex-col gap-2 rounded-md border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="min-w-0">
                                    <p className="text-body-sm font-semibold text-foreground">
                                      {item.productName}
                                    </p>
                                    <p className="text-caption text-muted-foreground tabular-nums">
                                      {item.unitPriceEstimate > 0
                                        ? `${formatRupiah(item.unitPriceEstimate)}/${item.purchaseUnit}`
                                        : 'Harga menunggu konfirmasi supplier'}
                                      {shouldShowPackConversion(item)
                                        ? ` · ${formatNumber(item.qtyOrdered * item.unitsPerPurchase)} ${item.sellUnit}`
                                        : ''}
                                    </p>
                                  </div>

                                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          adjustDraftQty(item.productId, item.qtyOrdered, -1)
                                        }
                                        disabled={item.qtyOrdered <= 0}
                                        aria-label={`Kurangi pesanan ${item.productName}`}
                                        className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-border bg-secondary text-foreground hover:bg-muted disabled:opacity-40"
                                      >
                                        <Minus className="h-4 w-4" aria-hidden="true" />
                                      </button>
                                      <div className="min-w-16 text-center">
                                        <span className="text-body font-bold text-foreground tabular-nums">
                                          {item.qtyOrdered}
                                        </span>
                                        <span className="ml-1 text-caption text-muted-foreground">
                                          {item.purchaseUnit}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          adjustDraftQty(item.productId, item.qtyOrdered, 1)
                                        }
                                        aria-label={`Tambah pesanan ${item.productName}`}
                                        className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-primary bg-primary text-primary-foreground hover:bg-primary-hover"
                                      >
                                        <Plus className="h-4 w-4" aria-hidden="true" />
                                      </button>
                                    </div>
                                    <span className="min-w-24 text-right text-body-sm font-semibold text-foreground tabular-nums">
                                      {formatRupiah(item.subtotal)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* Kotak Pratinjau Draf Pesan WhatsApp */}
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-caption font-semibold text-foreground">
                                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                                  Pratinjau Pesan WhatsApp
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingWaSupplierId(
                                      isEditingMsg ? null : draft.supplier.id,
                                    )
                                  }
                                  className="inline-flex min-h-12 items-center gap-1 rounded-md px-2.5 text-caption font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{isEditingMsg ? 'Selesai Ubah' : 'Ubah Pesan'}</span>
                                </button>
                              </div>

                              {isEditingMsg ? (
                                <div className="space-y-2">
                                  <Textarea
                                    rows={4}
                                    value={draft.waMessage}
                                    onChange={(e) =>
                                      setWaMessageOverrides((prev) => ({
                                        ...prev,
                                        [draft.supplier.id]: e.target.value,
                                      }))
                                    }
                                    aria-label={`Ubah pesan WhatsApp untuk ${draft.supplier.name}`}
                                  />
                                  {waMessageOverrides[draft.supplier.id] !== undefined ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setWaMessageOverrides((prev) => {
                                          const copy = { ...prev };
                                          delete copy[draft.supplier.id];
                                          return copy;
                                        })
                                      }
                                      className="text-caption font-semibold text-muted-foreground underline hover:text-foreground"
                                    >
                                      Kembalikan ke teks otomatis
                                    </button>
                                  ) : null}
                                </div>
                              ) : (
                                <pre className="whitespace-pre-wrap rounded-md border border-border bg-muted p-3 font-sans text-body-sm text-foreground">
                                  {draft.waMessage}
                                </pre>
                              )}
                            </div>

                            {/* CTA Kirim Pesanan via WA (HITL Risiko Tinggi + PIN) */}
                            <Button
                              type="button"
                              variant="brand"
                              disabled={!isOnline || !canSend}
                              onClick={() => handleOpenSendConfirmation(draft)}
                              className="w-full"
                            >
                              <Send className="h-5 w-5" aria-hidden="true" />
                              <span>Kirim Pesanan via WA</span>
                            </Button>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </TabsContent>

        {/* TAB 2: PESANAN BERJALAN & PENERIMAAN BARANG */}
        <TabsContent value="orders" className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter status pesanan">
              {PO_STATUS_FILTERS.map((flt) => {
                const isSelected = poFilter === flt.value;
                return (
                  <button
                    key={flt.value}
                    type="button"
                    onClick={() => setPoFilter(flt.value)}
                    className={cn(
                      'inline-flex min-h-12 items-center justify-center rounded-md border px-3.5 text-body-sm font-semibold transition-all duration-150 active:scale-[0.98]',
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

            <Button
              type="button"
              variant="secondary"
              disabled={!isOnline || allProducts.length === 0}
              onClick={openDirectReceiveSheet}
              className="w-full sm:w-auto"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              <span>Barang Masuk Langsung</span>
            </Button>
          </div>

          {isLoading ? (
            <div className="flex flex-col gap-3">
              {[1, 2].map((i) => (
                <Card key={i}>
                  <CardContent className="space-y-2.5 p-4">
                    <div className="h-4 w-36 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-5 w-56 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-12 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : visiblePurchaseOrders.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-start gap-2 p-5">
                <p className="text-body font-semibold text-foreground">
                  Belum ada pesanan pada filter ini.
                </p>
                <p className="text-body-sm text-muted-foreground">
                  Kirim draf PO dari tab Rekomendasi & Draf PO untuk mulai memesan ke supplier.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {visiblePurchaseOrders.map((po) => {
                const poStatus = po.displayStatus || po.status;
                const statusBadge = getPoStatusBadge(poStatus);
                const isActivePo = poStatus === 'waiting' || poStatus === 'partial';
                const displayTotal = po.actualTotal || po.quotedTotal || po.estimatedTotal || 0;

                return (
                  <Card key={po.id}>
                    <CardContent className="flex flex-col gap-3 p-4">
                      {/* Header PO */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-code text-caption font-semibold text-muted-foreground">
                              {po.code}
                            </span>
                            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                            {po.waStatus === 'simulated' ? (
                              <Badge variant="neutral">Simulasi WA</Badge>
                            ) : po.waStatus === 'sent' ? (
                              <Badge variant="safe">WA Terkirim</Badge>
                            ) : null}
                          </div>
                          <h2 className="text-card font-semibold text-foreground">
                            {po.supplierName}
                          </h2>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-mono-code">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              Dikirim: {formatDateTimeWIB(po.createdAt)}
                            </span>
                            {po.supplierPhone ? (
                              <span className="font-mono-code">· {po.supplierPhone}</span>
                            ) : null}
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="text-caption text-muted-foreground">
                            {po.actualTotal ? 'Total Aktual' : 'Estimasi Total'}
                          </p>
                          <p className="text-card font-bold text-foreground tabular-nums">
                            {formatRupiah(displayTotal)}
                          </p>
                        </div>
                      </div>

                      {/* Daftar Barang di PO */}
                      <ul className="space-y-1.5 border-t border-border pt-2.5">
                        {(po.items || []).map((item) => (
                          <li
                            key={item.productId}
                            className="flex items-center justify-between gap-2 text-body-sm"
                          >
                            <span className="text-foreground">
                              {item.productName}{' '}
                              <span className="text-caption text-muted-foreground tabular-nums">
                                ({item.qtyOrdered} {item.purchaseUnit}
                                {shouldShowPackConversion(item)
                                  ? ` · ${formatNumber(item.qtyOrdered * (item.unitsPerPurchase || 1))} ${item.sellUnit}`
                                  : ''})
                              </span>
                            </span>
                            <span className="shrink-0 text-caption font-semibold text-muted-foreground tabular-nums">
                              Diterima {item.qtyReceived || 0}/{item.qtyOrdered}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {po.receivedAt ? (
                        <p className="font-mono-code text-caption text-muted-foreground">
                          Selesai diterima: {formatDateTimeWIB(po.receivedAt)}
                        </p>
                      ) : null}

                      {/* Aksi Terima Barang */}
                      {isActivePo ? (
                        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                          <Button
                            type="button"
                            variant="default"
                            disabled={!isOnline}
                            onClick={() => openReceiveSheet(po)}
                            className="flex-1"
                          >
                            <PackageCheck className="h-5 w-5" aria-hidden="true" />
                            <span>Terima Barang</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={!isOnline || cancellingPoId === po.id}
                            onClick={() => setCancelPoTarget(po)}
                            className="sm:w-auto"
                          >
                            {cancellingPoId === po.id ? 'Membatalkan...' : 'Batalkan'}
                          </Button>
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* SHEET: KONFIRMASI HITL RISIKO TINGGI SEBELUM KIRIM WA (HITLCard + PinModal6Digit) */}
      <Sheet open={Boolean(confirmDraft)} onOpenChange={(open) => !open && setConfirmDraft(null)}>
        <SheetContent ariaLabel="Konfirmasi kirim pesanan WhatsApp">
          <SheetHeader>
            <div className="flex items-center gap-2">
              {confirmDraft ? (
                <span className="font-mono-code text-caption text-muted-foreground">
                  {confirmDraft.previewCode}
                </span>
              ) : null}
            </div>
            <SheetTitle>Persetujuan Kirim Pesanan WA</SheetTitle>
            <SheetDescription>
              Periksa rincian item dan draf pesan WhatsApp lalu verifikasi dengan PIN 6 digit.
            </SheetDescription>
          </SheetHeader>

          <SheetBody>
            {confirmDraft ? (
              <HITLCard
                card={{
                  toolCallId: `po-draft-${confirmDraft.supplier.id}`,
                  toolName: 'draftPurchaseOrder',
                  riskLevel: 'high',
                  status: 'pending',
                  primaryLabel: 'Approve & Kirim WA ke Supplier',
                  title: `Kirim pesanan ${confirmDraft.previewCode} ke ${confirmDraft.supplier.name}`,
                  reasoning: confirmDraft.reasoning,
                  args: {
                    supplierId: confirmDraft.supplier.id,
                    supplierName: confirmDraft.supplier.name,
                    supplierPhone: confirmDraft.supplier.phone,
                    waMessage: confirmDraft.waMessage,
                    estimatedTotal: confirmDraft.estimatedTotal,
                    items: confirmDraft.activeItems,
                  },
                }}
                onApprove={handleApproveSendPoViaHitl}
                onReject={() => setConfirmDraft(null)}
                disabled={!isOnline}
              />
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>

      {/* SHEET: TERIMA BARANG FISIK */}
      <Sheet open={Boolean(receiveTarget)} onOpenChange={(open) => !open && setReceiveTarget(null)}>
        <SheetContent ariaLabel="Konfirmasi penerimaan barang">
          <SheetHeader>
            <div className="flex items-center gap-2">
              <Badge variant="safe">Penerimaan Barang</Badge>
              {receiveTarget ? (
                <span className="font-mono-code text-caption text-muted-foreground">
                  {receiveTarget.code}
                </span>
              ) : null}
            </div>
            <SheetTitle>Catat Barang Masuk</SheetTitle>
            <SheetDescription>
              Sesuaikan jumlah barang fisik yang datang dari supplier. Stok produk akan otomatis
              bertambah.
            </SheetDescription>
          </SheetHeader>

          {receiveTarget ? (
            <form onSubmit={handleConfirmReceive} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                <div className="rounded-md border border-border bg-muted/60 p-3">
                  <p className="text-caption text-muted-foreground">Supplier</p>
                  <p className="text-body font-semibold text-foreground">
                    {receiveTarget.supplierName}
                  </p>
                </div>

                <div className="space-y-3">
                  {receiveItems.map((item) => {
                    const needsConvInput =
                      item.conversionUnknown && Number(item.unitsPerPurchase || 0) < 2;
                    const addedUnits = needsConvInput
                      ? 0
                      : item.qtyReceivedNow * Number(item.unitsPerPurchase || 1);
                    return (
                      <div
                        key={item.productId}
                        className="space-y-3 rounded-md border border-border bg-card p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-body-sm font-semibold text-foreground">
                              {item.productName}
                            </p>
                            <p className="text-caption text-muted-foreground tabular-nums">
                              Dipesan {item.qtyOrdered} {item.purchaseUnit} · Sudah masuk{' '}
                              {item.qtyAlreadyReceived} {item.purchaseUnit}
                            </p>
                          </div>
                          {needsConvInput ? (
                            <Badge variant="warning">
                              Isi per {item.purchaseUnit}?
                            </Badge>
                          ) : (
                            <Badge variant="safe" className="tabular-nums">
                              +{formatNumber(addedUnits)} {item.sellUnit}
                            </Badge>
                          )}
                        </div>

                        {item.conversionUnknown ? (
                          <div className="space-y-1 rounded-sm border border-border bg-muted/60 p-2.5">
                            <Label htmlFor={`conv-${item.productId}`}>
                              Isi per {item.purchaseUnit} (berapa {item.sellUnit}?) *
                            </Label>
                            <Input
                              id={`conv-${item.productId}`}
                              type="number"
                              min="2"
                              step="1"
                              inputMode="numeric"
                              placeholder={`Contoh: 12 atau 24 ${item.sellUnit}`}
                              value={item.unitsPerPurchaseInput}
                              onChange={(e) =>
                                updateReceiveItemConversion(item.productId, e.target.value)
                              }
                              className="bg-card tabular-nums"
                            />
                            <p className="text-caption text-muted-foreground">
                              Konversi kemasan belum diatur di produk. Cukup isi sekali di sini,
                              otomatis tersimpan ke master produk.
                            </p>
                          </div>
                        ) : null}

                        <div className="flex items-center justify-between gap-3">
                          <span className="text-caption font-medium text-muted-foreground">
                            Jumlah Diterima ({item.purchaseUnit})
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateReceiveItemQty(item.productId, -1)}
                              disabled={item.qtyReceivedNow <= 0}
                              aria-label={`Kurangi jumlah terima ${item.productName}`}
                              className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-border bg-secondary text-foreground hover:bg-muted disabled:opacity-40"
                            >
                              <Minus className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <span className="w-9 text-center text-body font-bold text-foreground tabular-nums">
                              {item.qtyReceivedNow}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateReceiveItemQty(item.productId, 1)}
                              aria-label={`Tambah jumlah terima ${item.productName}`}
                              className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-primary bg-primary text-primary-foreground hover:bg-primary-hover"
                            >
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor={`price-${item.productId}`}>
                            Harga Beli Aktual per {item.purchaseUnit} (Rp)
                          </Label>
                          <Input
                            id={`price-${item.productId}`}
                            type="number"
                            min="0"
                            step="500"
                            inputMode="numeric"
                            value={item.pricePerPurchaseUnit}
                            onChange={(e) =>
                              updateReceiveItemPrice(item.productId, e.target.value)
                            }
                            className="tabular-nums"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Total Nota Aktual */}
                <div className="space-y-1.5">
                  <Label htmlFor="receive-actual-total">Total Bayar Nota Aktual (Rp)</Label>
                  <Input
                    id="receive-actual-total"
                    type="number"
                    min="0"
                    step="500"
                    inputMode="numeric"
                    value={receiveTotalInput}
                    onChange={(e) => setReceiveTotalInput(e.target.value)}
                    className="tabular-nums"
                  />
                </div>

                {/* Opsi jika diterima kurang dari pesanan */}
                {hasShortageOnReceive ? (
                  <div className="space-y-2 rounded-md border border-border bg-muted p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-caption font-semibold text-foreground">
                        Jumlah diterima kurang dari pesanan
                      </span>
                      <Badge variant="warning">Selisih Kiriman</Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPartialAction('close')}
                        className={cn(
                          'flex min-h-12 items-center justify-center rounded-md border px-2 text-center text-caption font-semibold transition-colors',
                          partialAction === 'close'
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-card text-foreground hover:bg-muted',
                        )}
                      >
                        Tandai PO Selesai
                      </button>
                      <button
                        type="button"
                        onClick={() => setPartialAction('wait_remaining')}
                        className={cn(
                          'flex min-h-12 items-center justify-center rounded-md border px-2 text-center text-caption font-semibold transition-colors',
                          partialAction === 'wait_remaining'
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-card text-foreground hover:bg-muted',
                        )}
                      >
                        Tunggu Sisa Kiriman
                      </button>
                    </div>
                  </div>
                ) : null}

                {receiveError ? (
                  <p role="alert" className="text-body-sm font-medium text-destructive">
                    {receiveError}
                  </p>
                ) : null}
              </div>

              <SheetFooter className="flex flex-col gap-3">
                <div className="flex w-full items-center justify-between text-body-sm">
                  <span className="text-muted-foreground">Total Penambahan Stok</span>
                  {receiveItems.some(
                    (it) =>
                      Number(it.qtyReceivedNow || 0) > 0 &&
                      it.conversionUnknown &&
                      Number(it.unitsPerPurchase || 0) < 2,
                  ) ? (
                    <span className="font-semibold text-status-warning-fg">
                      Lengkapi isi per kemasan dulu
                    </span>
                  ) : (
                    <span className="font-bold text-foreground tabular-nums">
                      +{formatNumber(totalSellUnitsAdded)} satuan jual
                    </span>
                  )}
                </div>
                <div className="flex w-full gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setReceiveTarget(null)}
                    disabled={isReceiving}
                    className="flex-1"
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    variant="default"
                    disabled={
                      isReceiving ||
                      receiveItems.reduce(
                        (sum, it) => sum + Number(it.qtyReceivedNow || 0),
                        0,
                      ) <= 0
                    }
                    className="flex-1"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>{isReceiving ? 'Menyimpan...' : 'Konfirmasi Barang Masuk'}</span>
                  </Button>
                </div>
              </SheetFooter>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* SHEET: BARANG MASUK LANGSUNG TANPA PO (PRD §9.1H) */}
      <Sheet open={directOpen} onOpenChange={setDirectOpen}>
        <SheetContent ariaLabel="Catat barang masuk langsung">
          <SheetHeader>
            <SheetTitle>Barang Masuk Langsung</SheetTitle>
            <SheetDescription>
              Catat stok masuk dari belanja langsung di pasar atau toko tanpa PO sebelumnya.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSubmitDirectReceive} className="flex min-h-0 flex-1 flex-col">
            <SheetBody className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="direct-supplier">Sumber / Supplier (Opsional)</Label>
                <select
                  id="direct-supplier"
                  value={directSupplierId}
                  onChange={(e) => setDirectSupplierId(e.target.value)}
                  className="flex min-h-12 w-full rounded-md border border-border bg-card px-3 py-2 text-body text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Beli di pasar / toko</option>
                  {allSuppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="direct-product">Produk</Label>
                <select
                  id="direct-product"
                  value={directProductId}
                  onChange={(e) => {
                    setDirectProductId(e.target.value);
                    setDirectError('');
                  }}
                  className="flex min-h-12 w-full rounded-md border border-border bg-card px-3 py-2 text-body text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {allProducts.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.name} (stok {prod.stock} {prod.sellUnit})
                    </option>
                  ))}
                </select>
              </div>

              {selectedDirectProduct ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDirectUsePurchaseUnit(true)}
                    className={cn(
                      'flex min-h-12 items-center justify-center rounded-md border px-2 text-body-sm font-semibold transition-colors',
                      directUsePurchaseUnit
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    Satuan {selectedDirectProduct.purchaseUnit || 'dus'} (isi{' '}
                    {selectedDirectProduct.unitsPerPurchase || 1})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirectUsePurchaseUnit(false)}
                    className={cn(
                      'flex min-h-12 items-center justify-center rounded-md border px-2 text-body-sm font-semibold transition-colors',
                      !directUsePurchaseUnit
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    Satuan {selectedDirectProduct.sellUnit || 'pcs'}
                  </button>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="direct-qty">Jumlah Masuk</Label>
                  <Input
                    id="direct-qty"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    value={directQty}
                    onChange={(e) => {
                      setDirectQty(e.target.value);
                      setDirectError('');
                    }}
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="direct-total">Total Nota (Rp)</Label>
                  <Input
                    id="direct-total"
                    type="number"
                    min="0"
                    step="500"
                    inputMode="numeric"
                    value={directTotal}
                    onChange={(e) => setDirectTotal(e.target.value)}
                    placeholder="Contoh: 126000"
                    className="tabular-nums"
                  />
                </div>
              </div>

              {selectedDirectProduct && Number(directQty) > 0 ? (
                <div className="rounded-sm bg-muted p-3 text-body-sm text-foreground tabular-nums">
                  Stok {selectedDirectProduct.name} bertambah{' '}
                  <span className="font-semibold">
                    +
                    {formatNumber(
                      Number(directQty) *
                        (directUsePurchaseUnit ? selectedDirectProduct.unitsPerPurchase || 1 : 1),
                    )}{' '}
                    {selectedDirectProduct.sellUnit}
                  </span>
                  {Number(directTotal) > 0 ? (
                    <>
                      {' · '}Modal baru{' '}
                      <span className="font-semibold">
                        {formatRupiah(
                          Math.round(
                            Number(directTotal) /
                              (Number(directQty) *
                                (directUsePurchaseUnit
                                  ? selectedDirectProduct.unitsPerPurchase || 1
                                  : 1)),
                          ),
                        )}
                        /{selectedDirectProduct.sellUnit}
                      </span>
                    </>
                  ) : null}
                </div>
              ) : null}

              {directError ? (
                <p role="alert" className="text-body-sm font-medium text-destructive">
                  {directError}
                </p>
              ) : null}
            </SheetBody>

            <SheetFooter className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={savingDirect}
                onClick={() => setDirectOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" variant="default" loading={savingDirect}>
                Konfirmasi Barang Masuk
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* DIALOG KONFIRMASI BATALKAN PO */}
      <Dialog
        open={Boolean(cancelPoTarget)}
        onOpenChange={(open) => (!open ? setCancelPoTarget(null) : undefined)}
      >
        <DialogContent ariaLabel="Konfirmasi batal PO">
          <DialogHeader>
            <DialogTitle>Batalkan Pesanan {cancelPoTarget?.code}?</DialogTitle>
            <DialogDescription>
              Status pesanan ke {cancelPoTarget?.supplierName} akan diubah menjadi dibatalkan. Tidak
              ada pesan WhatsApp otomatis yang dikirim.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={Boolean(cancellingPoId)}
              onClick={() => setCancelPoTarget(null)}
              className="w-full sm:w-auto"
            >
              Kembali
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={Boolean(cancellingPoId)}
              onClick={() => cancelPoTarget && handleCancelPo(cancelPoTarget)}
              className="w-full sm:w-auto"
            >
              Batalkan PO
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export default RestockPage;
