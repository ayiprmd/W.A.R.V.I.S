import * as React from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ClipboardList,
  Clock,
  Info,
  MessageSquare,
  Minus,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  Send,
} from 'lucide-react';
import { productService, restockService, supplierService } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { useTutorial } from '@/context/TutorialContext';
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
import {
  cn,
  formatDateTimeWIB,
  formatNumber,
  formatProductDisplayName,
  formatRupiah,
} from '@/lib/utils';

const PO_STATUS_FILTERS = [
  { value: 'active', label: 'Menunggu Barang' },
  { value: 'completed', label: 'Selesai' },
  { value: 'all', label: 'Semua' },
];

function getPoStatusBadge(status) {
  if (status === 'draft') {
    return { variant: 'neutral', label: 'Draf Tersimpan' };
  }
  if (status === 'waiting' || status === 'sent') {
    return { variant: 'selected', label: 'Menunggu Barang' };
  }
  if (status === 'partial') {
    return { variant: 'warning', label: 'Diterima Sebagian' };
  }
  if (status === 'completed' || status === 'received') {
    return { variant: 'safe', label: 'Selesai' };
  }
  return { variant: 'neutral', label: 'Dibatalkan' };
}

function normUnitLabel(v) {
  const s = String(v || '').trim().toLowerCase();
  return s === 'buah' || s === 'biji' || s === 'pc' ? 'pcs' : s;
}

function shouldShowPackConversion(item) {
  const pack = normUnitLabel(item?.purchaseUnit || item?.packUnit);
  const sell = normUnitLabel(item?.sellUnit || item?.unit);
  const conv = Number(item?.unitsPerPurchase || item?.packConversion || 1);
  return Boolean(pack && sell && pack !== sell && conv > 1 && !item?.conversionUnknown);
}

function productHasSavedPack(product) {
  if (!product) return false;
  const pack = normUnitLabel(product.packUnit || product.purchaseUnit);
  const sell = normUnitLabel(product.sellUnit || product.unit);
  const conv = Number(product.unitsPerPurchase || product.packConversion || 1);
  return Boolean(pack && sell && pack !== sell && conv > 1);
}

function buildWaDraftMessage(storeName, supplierName, items) {
  const lines = items
    .filter((it) => it.qtyOrdered > 0)
    .map((it) => {
      const label = formatProductDisplayName(it.productName, it.variant);
      if (shouldShowPackConversion(it)) {
        const totalSellUnits = it.qtyOrdered * (it.unitsPerPurchase || 1);
        return `- ${label}: ${it.qtyOrdered} ${it.purchaseUnit} (${totalSellUnits} ${it.sellUnit})`;
      }
      return `- ${label}: ${it.qtyOrdered} ${it.purchaseUnit}`;
    });
  return `Halo ${supplierName}, saya dari ${storeName} ingin memesan:\n${lines.join('\n')}\nMohon konfirmasi total harga terbaru dan jadwal pengiriman. Terima kasih.`;
}

export function RestockPage() {
  const { store } = useAuth();
  const { isOnline, dataVersion, bumpDataVersion, showToast } = useJarvis();
  const { activeStep: tutorialActiveStep } = useTutorial();
  const storeName = store?.name || 'Warung Berkah Jaya';

  const [activeTab, setActiveTab] = React.useState('recommendations');
  const effectiveTab =
    tutorialActiveStep?.id === 'restock-drafts' ? 'recommendations' : activeTab;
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
  const [editingWaKey, setEditingWaKey] = React.useState(null);

  // Inline quick-assign supplier state (for unassigned low-stock items)
  const [assignSupplierMap, setAssignSupplierMap] = React.useState({});
  const [assigningProductId, setAssigningProductId] = React.useState('');

  // HITL Risiko Tinggi Confirmation Sheet (mendukung draf otomatis maupun draf tersimpan)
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
  const [directMode, setDirectMode] = React.useState('retail'); // 'retail' | 'pack'
  const [directPackUnit, setDirectPackUnit] = React.useState('dus');
  const [directUnitsPerPack, setDirectUnitsPerPack] = React.useState('');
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

  // Saved PO drafts (status === 'draft', mis. dibuat lewat perintah suara)
  const savedDraftPos = React.useMemo(
    () =>
      purchaseOrders.filter((po) => (po.displayStatus || po.status) === 'draft'),
    [purchaseOrders],
  );

  // Unassigned low-stock items (belum ada supplier cocok)
  const unassignedRecs = React.useMemo(
    () => recommendations.filter((rec) => rec.noSupplier || !rec.supplier),
    [recommendations],
  );

  // Group matched recommendations into unified automatic PO drafts per supplier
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
        productName: formatProductDisplayName(rec.productName, rec.variant),
        variant: rec.variant || '',
        sku: rec.sku,
        category: rec.category,
        purchaseUnit: rec.purchaseUnit,
        sellUnit: rec.sellUnit,
        unitsPerPurchase: rec.unitsPerPurchase || 1,
        qtyOrdered,
        unitPriceEstimate,
        subtotal: qtyOrdered * unitPriceEstimate,
        salesVelocityPerDay: rec.salesVelocityPerDay,
        stock: rec.stock,
        estDaysLeft: rec.estDaysLeft,
        daysUntilOut: rec.daysUntilOut,
      });
    }

    const basePoSeq = 143 + purchaseOrders.length;
    return Array.from(groups.values()).map((group, idx) => {
      const activeItems = group.items.filter((i) => i.qtyOrdered > 0);
      const estimatedTotal = activeItems.reduce((sum, i) => sum + i.subtotal, 0);
      const autoMessage = buildWaDraftMessage(storeName, group.supplier.name, activeItems);
      const waKey = `auto-${group.supplier.id}`;
      const waMessage =
        waMessageOverrides[waKey] !== undefined ? waMessageOverrides[waKey] : autoMessage;
      const previewCode = `PO-${currentYear}-${String(basePoSeq + idx).padStart(4, '0')}`;
      const reasoning = activeItems
        .map(
          (it) =>
            `${it.productName} sisa ${it.stock} ${it.sellUnit}, laku ${it.salesVelocityPerDay}/hari`,
        )
        .join('; ');

      return {
        kind: 'auto',
        waKey,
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

  // Tab 2 orders: exclude unsent 'draft' POs because those live cleanly on Tab 1
  const nonDraftOrders = React.useMemo(
    () =>
      purchaseOrders.filter((po) => (po.displayStatus || po.status) !== 'draft'),
    [purchaseOrders],
  );

  const waitingPoList = React.useMemo(
    () =>
      nonDraftOrders.filter((po) => {
        const s = po.displayStatus || po.status;
        return s === 'waiting' || s === 'partial';
      }),
    [nonDraftOrders],
  );

  const visiblePurchaseOrders = React.useMemo(() => {
    const isPoWaiting = (po) => {
      const s = po.displayStatus || po.status;
      return s === 'waiting' || s === 'partial';
    };
    const isPoDone = (po) => {
      const s = po.displayStatus || po.status;
      return s === 'completed' || s === 'cancelled';
    };

    const sorted = [...nonDraftOrders].sort((a, b) => {
      const aActive = isPoWaiting(a) ? 0 : 1;
      const bActive = isPoWaiting(b) ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    if (poFilter === 'active') return sorted.filter(isPoWaiting);
    if (poFilter === 'completed') return sorted.filter(isPoDone);
    return sorted;
  }, [nonDraftOrders, poFilter]);

  const outOfStockCount = React.useMemo(
    () => recommendations.filter((r) => Number(r.stock || 0) <= 0).length,
    [recommendations],
  );
  const lowStockOnlyCount = Math.max(0, recommendations.length - outOfStockCount);
  const totalDraftCount = savedDraftPos.length + supplierDrafts.length;
  const hasSideColumn = unassignedRecs.length > 0 || alreadyOrdered.length > 0;

  const adjustDraftQty = (productId, fallbackQty, delta) => {
    setDraftQtyMap((prev) => {
      const current = prev[productId] !== undefined ? prev[productId] : fallbackQty;
      const next = Math.max(0, Number(current) + delta);
      return { ...prev, [productId]: next };
    });
  };

  // Inline quick-assign supplier from side column
  const handleQuickAssignSupplier = async (rec) => {
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    const chosenSupplierId = assignSupplierMap[rec.productId];
    if (!chosenSupplierId) {
      showToast('Pilih supplier terlebih dahulu.', 'danger');
      return;
    }
    setAssigningProductId(rec.productId);
    try {
      await productService.update(rec.productId, { supplierId: chosenSupplierId });
      const supName = allSuppliers.find((s) => s.id === chosenSupplierId)?.name || 'supplier';
      showToast(
        `${formatProductDisplayName(rec.productName, rec.variant)} dihubungkan ke ${supName}.`,
        'success',
      );
      setAssignSupplierMap((prev) => {
        const copy = { ...prev };
        delete copy[rec.productId];
        return copy;
      });
      refreshData();
    } catch (err) {
      showToast(err?.message || 'Gagal mengatur supplier produk.', 'danger');
    } finally {
      setAssigningProductId('');
    }
  };

  // HITL Risiko Tinggi: Open Confirmation Sheet (auto draft or saved draft PO)
  const handleOpenSendConfirmation = (draft) => {
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    if (draft.kind === 'auto' && draft.activeItems.length === 0) {
      showToast('Tambahkan minimal satu item pesanan terlebih dahulu.', 'danger');
      return;
    }
    setConfirmDraft(draft);
  };

  const handleOpenSendSavedDraft = (po) => {
    const waKey = `saved-${po.id}`;
    const waMessage =
      waMessageOverrides[waKey] !== undefined
        ? waMessageOverrides[waKey]
        : po.waMessage || po.waMessageDraft || '';
    handleOpenSendConfirmation({
      kind: 'saved',
      waKey,
      poId: po.id,
      previewCode: po.code,
      supplier: {
        id: po.supplierId,
        name: po.supplierName,
        phone: po.supplierPhone,
      },
      activeItems: po.items || [],
      estimatedTotal: Number(po.estimatedTotal || 0),
      waMessage,
      reasoning: `Mengirim draf pesanan tersimpan ${po.code} ke WhatsApp ${po.supplierName}.`,
    });
  };

  const handleApproveSendPoViaHitl = async (_toolCallId, { pin, editedArgs }) => {
    if (!confirmDraft) return;
    const finalMessage =
      typeof editedArgs?.waMessage === 'string' && editedArgs.waMessage.trim()
        ? editedArgs.waMessage.trim()
        : confirmDraft.waMessage;

    if (confirmDraft.kind === 'saved') {
      if (finalMessage && finalMessage !== confirmDraft.waMessage) {
        await restockService.updateDraft(confirmDraft.poId, {
          waMessageDraft: finalMessage,
        });
      }
      const sentPo = await restockService.sendDraft(confirmDraft.poId, { pin });
      showToast(
        `Pesanan ${sentPo?.code || confirmDraft.previewCode} terkirim ke ${confirmDraft.supplier.name}. Status kini Menunggu Barang.`,
        'success',
      );
      setWaMessageOverrides((prev) => {
        const next = { ...prev };
        delete next[confirmDraft.waKey];
        return next;
      });
      setConfirmDraft(null);
      setActiveTab('orders');
      setPoFilter('active');
      refreshData();
      return;
    }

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
      `Pesanan ${createdPo?.code || orderPayload.previewCode} terkirim ke ${orderPayload.supplierName}. Status kini Menunggu Barang.`,
      'success',
    );
    setWaMessageOverrides((prev) => {
      const next = { ...prev };
      delete next[confirmDraft.waKey];
      return next;
    });
    setConfirmDraft(null);
    setActiveTab('orders');
    setPoFilter('active');
    refreshData();
  };

  // Direct Receive Sheet Handlers
  const syncDirectProductDefaults = (prod) => {
    if (!prod) {
      setDirectMode('retail');
      setDirectPackUnit('dus');
      setDirectUnitsPerPack('');
      return;
    }
    if (productHasSavedPack(prod)) {
      setDirectMode('pack');
      setDirectPackUnit(prod.packUnit || prod.purchaseUnit || 'dus');
      setDirectUnitsPerPack(String(prod.unitsPerPurchase || prod.packConversion || ''));
    } else {
      setDirectMode('retail');
      setDirectPackUnit('dus');
      setDirectUnitsPerPack('');
    }
  };

  const openDirectReceiveSheet = () => {
    const firstProd = allProducts[0] || null;
    setDirectSupplierId('');
    setDirectProductId(firstProd?.id || '');
    setDirectQty('1');
    syncDirectProductDefaults(firstProd);
    setDirectTotal('');
    setDirectError('');
    setDirectOpen(true);
  };

  const selectedDirectProduct = React.useMemo(
    () => allProducts.find((p) => p.id === directProductId) || null,
    [allProducts, directProductId],
  );

  const directEffectiveConv =
    directMode === 'pack' ? Math.max(0, Math.floor(Number(directUnitsPerPack) || 0)) : 1;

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
    const qtyNum = Math.max(0, Math.floor(Number(directQty) || 0));
    if (qtyNum <= 0) {
      setDirectError('Jumlah barang masuk harus lebih dari 0.');
      return;
    }

    const usePack = directMode === 'pack';
    const cleanPackUnit = directPackUnit.trim() || 'dus';
    if (usePack && directEffectiveConv < 2) {
      setDirectError(
        `Masukkan isi per ${cleanPackUnit} minimal 2 ${selectedDirectProduct.sellUnit || 'pcs'} agar penambahan stok akurat.`,
      );
      return;
    }

    const totalNum = Math.max(0, Number(directTotal) || 0);
    const addedSellUnits = qtyNum * (usePack ? directEffectiveConv : 1);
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
            usePurchaseUnit: usePack,
            ...(usePack
              ? {
                  packUnit: cleanPackUnit,
                  unitsPerPack: directEffectiveConv,
                }
              : {}),
            pricePerUnit,
            newCostPerSellUnit,
          },
        ],
      });
      setDirectOpen(false);
      showToast(
        `Stok ${formatProductDisplayName(selectedDirectProduct)} bertambah +${formatNumber(addedSellUnits)} ${selectedDirectProduct.sellUnit || 'pcs'}.`,
        'success',
      );
      refreshData();
    } catch (err) {
      setDirectError(err?.message || 'Gagal mencatat barang masuk langsung.');
    } finally {
      setSavingDirect(false);
    }
  };

  // Receive Goods Handlers (untuk PO berstatus Menunggu Barang / Diterima Sebagian)
  const openReceiveSheet = (po) => {
    const initialItems = (po.items || []).map((item) => {
      const remaining = Math.max(0, Number(item.qtyOrdered || 0) - Number(item.qtyReceived || 0));
      const pricePerPurchase = Number(item.unitPriceActual || item.unitPriceEstimate || 0);
      const isDifferentUnit =
        Boolean(item.purchaseUnit) &&
        Boolean(item.sellUnit) &&
        normUnitLabel(item.purchaseUnit) !== normUnitLabel(item.sellUnit);
      const conversionUnknown =
        Boolean(item.conversionUnknown) ||
        (isDifferentUnit && Number(item.unitsPerPurchase || 1) <= 1);
      const initialConv = conversionUnknown ? 0 : item.unitsPerPurchase || 1;
      return {
        productId: item.productId,
        productName: formatProductDisplayName(item.productName, item.variant),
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
      receiveItems.some((it) => it.qtyAlreadyReceived + it.qtyReceivedNow < it.qtyOrdered),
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
    <section className="flex flex-col gap-5">
      {/* Header Halaman + Aksi Barang Masuk Langsung selalu mudah diakses */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-title text-foreground">Restock &amp; Pesanan</h1>
          <p className="text-body-sm text-muted-foreground">
            Susun pesanan ke supplier dan catat barang masuk saat kiriman tiba.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          data-tour="restock-direct-btn"
          disabled={!isOnline || allProducts.length === 0}
          onClick={openDirectReceiveSheet}
          className="w-full shrink-0 sm:w-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Barang Masuk Langsung</span>
        </Button>
      </header>

      {/* Ringkasan 3 Metrik Kompak (2+1 lega di mobile 360px, 3 kolom sejajar di sm+/desktop) */}
      <div
        data-tour="restock-metrics"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3"
      >
        <button
          type="button"
          onClick={() => setActiveTab('recommendations')}
          className="flex flex-col justify-between rounded-xl border border-border bg-card p-3.5 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="text-caption font-semibold text-muted-foreground">Perlu Restock</span>
          <span className="mt-1 text-metric font-bold text-foreground tabular-nums">
            {formatNumber(recommendations.length)} produk
          </span>
          <span className="mt-0.5 text-caption text-muted-foreground tabular-nums">
            {recommendations.length > 0
              ? `${outOfStockCount} habis · ${lowStockOnlyCount} menipis`
              : 'Semua stok aman'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('recommendations')}
          className="flex flex-col justify-between rounded-xl border border-border bg-card p-3.5 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="text-caption font-semibold text-muted-foreground">Draf Siap Kirim</span>
          <span className="mt-1 text-metric font-bold text-foreground tabular-nums">
            {formatNumber(totalDraftCount)} draf PO
          </span>
          <span className="mt-0.5 text-caption text-muted-foreground">Siap kirim via WA</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('orders');
            setPoFilter(waitingPoList.length > 0 ? 'active' : 'all');
          }}
          className="col-span-2 flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-1 sm:flex-col sm:items-start sm:justify-between sm:gap-0"
        >
          <div className="flex flex-col">
            <span className="text-caption font-semibold text-muted-foreground">
              Menunggu Barang
            </span>
            <span className="mt-1 text-metric font-bold text-foreground tabular-nums">
              {formatNumber(waitingPoList.length)} pesanan
            </span>
          </div>
          <span className="text-caption text-muted-foreground sm:mt-0.5">
            Konfirmasi saat tiba
          </span>
        </button>
      </div>

      {/* 2 Tab Utama yang Lugas */}
      <Tabs value={effectiveTab} onValueChange={setActiveTab}>
        <TabsList
          data-tour="restock-tabs"
          className="no-scrollbar justify-start gap-6 overflow-x-auto bg-transparent"
        >
          <TabsTrigger value="recommendations" className="flex-none px-1">
            <span>Siap Dipesan</span>
            {recommendations.length + savedDraftPos.length > 0 ? (
              <Badge variant="warning" className="tabular-nums">
                {recommendations.length + savedDraftPos.length}
              </Badge>
            ) : null}
          </TabsTrigger>
          <TabsTrigger
            value="orders"
            data-tour="restock-tab-orders"
            className="flex-none px-1"
          >
            <span>Daftar Pesanan</span>
            {waitingPoList.length > 0 ? (
              <Badge variant="selected" className="tabular-nums">
                {waitingPoList.length}
              </Badge>
            ) : null}
          </TabsTrigger>
        </TabsList>

        {/* ================= TAB 1: SIAP DIPESAN (TERPADU TANPA DUPLIKASI) ================= */}
        <TabsContent value="recommendations" className="mt-5">
          {isLoading ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-8">
                <Card>
                  <CardContent className="space-y-3 p-4">
                    <div className="h-5 w-48 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-14 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-14 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-12 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
                  </CardContent>
                </Card>
              </div>
              <div className="space-y-3 lg:col-span-4">
                <Card>
                  <CardContent className="space-y-3 p-4">
                    <div className="h-5 w-36 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-16 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              {/* KOLOM UTAMA: DRAF PESANAN PER SUPPLIER + DRAF TERSIMPAN */}
              <div
                data-tour="restock-drafts-area"
                className={cn(
                  'flex flex-col gap-4',
                  hasSideColumn ? 'lg:col-span-8' : 'lg:col-span-12',
                )}
              >
                <div className="flex items-center gap-2">
                  <h2 className="text-section text-foreground">Draf Pesanan per Supplier</h2>
                  <Badge variant="neutral" className="tabular-nums">
                    {totalDraftCount}
                  </Badge>
                </div>

                {/* A. Draf PO Tersimpan (misal hasil perintah suara "buat draf pesan aqua sedang 3 dus") */}
                {savedDraftPos.map((po) => {
                  const waKey = `saved-${po.id}`;
                  const isEditingMsg = editingWaKey === waKey;
                  const currentWaMsg =
                    waMessageOverrides[waKey] !== undefined
                      ? waMessageOverrides[waKey]
                      : po.waMessage || po.waMessageDraft || '';

                  return (
                    <Card key={po.id}>
                      <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-code text-caption font-semibold text-muted-foreground">
                                {po.code}
                              </span>
                              <Badge variant="neutral">Draf Tersimpan</Badge>
                              <Badge variant="high">Butuh PIN</Badge>
                            </div>
                            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                              <h3 className="text-card font-semibold text-foreground">
                                {po.supplierName}
                              </h3>
                              {po.supplierPhone ? (
                                <span className="inline-flex items-center gap-1 font-mono-code text-caption text-muted-foreground">
                                  <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  {po.supplierPhone}
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <div className="text-right">
                            <p className="text-caption text-muted-foreground">Estimasi Belanja</p>
                            <p className="text-body-sm font-semibold text-foreground tabular-nums">
                              {Number(po.estimatedTotal || 0) > 0
                                ? formatRupiah(po.estimatedTotal)
                                : 'Menunggu konfirmasi'}
                            </p>
                          </div>
                        </div>

                        <div className="divide-y divide-border border-y border-border">
                          {(po.items || []).map((item) => (
                            <div
                              key={item.productId}
                              className="flex items-center justify-between gap-3 py-3"
                            >
                              <div className="min-w-0">
                                <p className="text-body-sm font-semibold text-foreground">
                                  {formatProductDisplayName(item.productName, item.variant)}
                                </p>
                                <p className="text-caption text-muted-foreground tabular-nums">
                                  {item.unitPriceEstimate > 0
                                    ? `Ref ${formatRupiah(item.unitPriceEstimate)}/${item.purchaseUnit}`
                                    : 'Harga menunggu konfirmasi supplier'}
                                  {shouldShowPackConversion(item)
                                    ? ` · ${formatNumber(item.qtyOrdered * item.unitsPerPurchase)} ${item.sellUnit}`
                                    : ''}
                                </p>
                              </div>
                              <span className="shrink-0 rounded-sm border border-border bg-muted px-3 py-1.5 text-body-sm font-bold text-foreground tabular-nums">
                                {item.qtyOrdered} {item.purchaseUnit}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="space-y-2 rounded-md border border-border bg-muted/60 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-caption font-semibold text-foreground">
                              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                              Pratinjau Pesan WhatsApp
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingWaKey(isEditingMsg ? null : waKey)}
                              className="inline-flex min-h-9 items-center gap-1 rounded-sm border border-border bg-card px-2.5 text-caption font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>{isEditingMsg ? 'Selesai' : 'Ubah Pesan'}</span>
                            </button>
                          </div>

                          {isEditingMsg ? (
                            <Textarea
                              rows={4}
                              value={currentWaMsg}
                              onChange={(e) =>
                                setWaMessageOverrides((prev) => ({
                                  ...prev,
                                  [waKey]: e.target.value,
                                }))
                              }
                              aria-label={`Ubah pesan WhatsApp untuk ${po.supplierName}`}
                            />
                          ) : (
                            <pre className="whitespace-pre-wrap font-sans text-body-sm leading-relaxed text-muted-foreground">
                              {currentWaMsg}
                            </pre>
                          )}
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Button
                            type="button"
                            variant="brand"
                            disabled={!isOnline}
                            onClick={() => handleOpenSendSavedDraft(po)}
                            className="flex-1"
                          >
                            <Send className="h-4 w-4" aria-hidden="true" />
                            <span>Kirim Pesanan via WA</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={!isOnline || cancellingPoId === po.id}
                            onClick={() => setCancelPoTarget(po)}
                            className="sm:w-auto"
                          >
                            {cancellingPoId === po.id ? 'Membatalkan...' : 'Hapus Draf'}
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}

                {/* B. Draf PO Otomatis per Supplier (Info Stok & Stepper dalam satu baris ringkas) */}
                {supplierDrafts.map((draft) => {
                  const isEditingMsg = editingWaKey === draft.waKey;
                  const canSend = draft.activeItems.length > 0;

                  return (
                    <Card key={draft.supplier.id}>
                      <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
                        {/* Header Draf PO */}
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-code text-caption font-semibold text-muted-foreground">
                                {draft.previewCode}
                              </span>
                              <Badge variant="high">Butuh PIN</Badge>
                            </div>
                            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                              <h3 className="text-card font-semibold text-foreground">
                                {draft.supplier.name}
                              </h3>
                              <span className="inline-flex items-center gap-1 font-mono-code text-caption text-muted-foreground">
                                <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                                {draft.supplier.phone}
                              </span>
                            </div>
                          </div>

                          <div className="text-right">
                            <p className="text-caption text-muted-foreground">Estimasi Belanja</p>
                            {draft.estimatedTotal > 0 ? (
                              <p className="text-section font-bold text-foreground tabular-nums">
                                {formatRupiah(draft.estimatedTotal)}
                              </p>
                            ) : (
                              <p className="text-body-sm font-medium text-muted-foreground">
                                Menunggu konfirmasi
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Daftar Item Terpadu: Info Stok + Velocity + Stepper dalam 1 tempat */}
                        <div className="divide-y divide-border border-y border-border">
                          {draft.items.map((item) => {
                            const isOut = Number(item.stock || 0) <= 0;
                            const estDays = Number(item.daysUntilOut ?? item.estDaysLeft ?? 0);
                            return (
                              <div
                                key={item.productId}
                                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-body-sm font-semibold text-foreground">
                                      {item.productName}
                                    </p>
                                    <Badge variant={isOut ? 'critical' : 'warning'}>
                                      {isOut ? 'Habis' : 'Menipis'}
                                    </Badge>
                                  </div>
                                  <p className="text-caption text-muted-foreground tabular-nums">
                                    Sisa {formatNumber(item.stock)} {item.sellUnit} · Laku{' '}
                                    {item.salesVelocityPerDay}/hari
                                    {!isOut && estDays > 0 ? ` · Habis ±${estDays} hari` : ''}
                                    {shouldShowPackConversion(item)
                                      ? ` · ${formatNumber(item.qtyOrdered * item.unitsPerPurchase)} ${item.sellUnit}`
                                      : ''}
                                  </p>
                                  {item.unitPriceEstimate > 0 ? (
                                    <p className="text-caption font-medium text-muted-foreground tabular-nums">
                                      Ref {formatRupiah(item.unitPriceEstimate)}/{item.purchaseUnit}
                                      {item.subtotal > 0
                                        ? ` · Subtotal ${formatRupiah(item.subtotal)}`
                                        : ''}
                                    </p>
                                  ) : null}
                                </div>

                                {/* Segmented Stepper Kompak (48x48px touch target) */}
                                <div className="inline-flex shrink-0 items-center self-start overflow-hidden rounded-sm border border-border bg-card sm:self-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      adjustDraftQty(item.productId, item.qtyOrdered, -1)
                                    }
                                    disabled={item.qtyOrdered <= 0}
                                    aria-label={`Kurangi pesanan ${item.productName}`}
                                    className="inline-flex h-12 w-12 items-center justify-center bg-secondary text-foreground transition-colors hover:bg-secondary-hover disabled:opacity-40"
                                  >
                                    <Minus className="h-4 w-4" aria-hidden="true" />
                                  </button>
                                  <div className="min-w-24 border-x border-border px-2.5 text-center">
                                    <span className="text-body-sm font-bold text-foreground tabular-nums">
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
                                    className="inline-flex h-12 w-12 items-center justify-center bg-secondary text-foreground transition-colors hover:bg-secondary-hover"
                                  >
                                    <Plus className="h-4 w-4" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Kotak Pratinjau Draf Pesan WhatsApp */}
                        <div className="space-y-2 rounded-md border border-border bg-muted/60 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-caption font-semibold text-foreground">
                              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                              Pratinjau Pesan WhatsApp
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingWaKey(isEditingMsg ? null : draft.waKey)
                              }
                              className="inline-flex min-h-9 items-center gap-1 rounded-sm border border-border bg-card px-2.5 text-caption font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>{isEditingMsg ? 'Selesai' : 'Ubah Pesan'}</span>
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
                                    [draft.waKey]: e.target.value,
                                  }))
                                }
                                aria-label={`Ubah pesan WhatsApp untuk ${draft.supplier.name}`}
                              />
                              {waMessageOverrides[draft.waKey] !== undefined ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setWaMessageOverrides((prev) => {
                                      const copy = { ...prev };
                                      delete copy[draft.waKey];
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
                            <pre className="whitespace-pre-wrap font-sans text-body-sm leading-relaxed text-muted-foreground">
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
                          <Send className="h-4 w-4" aria-hidden="true" />
                          <span>Kirim Pesanan via WA</span>
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}

                {totalDraftCount === 0 ? (
                  <Card>
                    <CardContent className="flex flex-col items-start gap-2.5 p-5">
                      <p className="text-body font-semibold text-foreground">
                        {unassignedRecs.length > 0
                          ? 'Belum ada draf PO siap kirim.'
                          : 'Semua stok aman dan belum ada draf pesanan.'}
                      </p>
                      <p className="text-body-sm text-muted-foreground">
                        {unassignedRecs.length > 0
                          ? 'Pilih supplier pada produk di panel Perlu Atur Supplier agar draf pesanan otomatis tersusun.'
                          : 'Anda bisa membuat draf pesanan lewat suara (mis. "buat draf pesan aqua sedang 3 dus") atau catat barang masuk langsung.'}
                      </p>
                      {waitingPoList.length > 0 ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setActiveTab('orders');
                            setPoFilter('active');
                          }}
                        >
                          Lihat {waitingPoList.length} Pesanan Menunggu Barang
                        </Button>
                      ) : null}
                    </CardContent>
                  </Card>
                ) : null}
              </div>

              {/* KOLOM SAMPING: PERLU ATUR SUPPLIER & SUDAH DIPESAN */}
              {hasSideColumn ? (
                <aside className="flex flex-col gap-4 lg:col-span-4">
                  {unassignedRecs.length > 0 ? (
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-section text-foreground">Perlu Atur Supplier</h2>
                        <span className="text-caption font-semibold text-muted-foreground tabular-nums">
                          {unassignedRecs.length} produk
                        </span>
                      </div>

                      <Card>
                        <CardContent className="divide-y divide-border p-4">
                          <div className="flex items-center justify-between gap-2 pb-3">
                            <span className="text-body-sm font-semibold text-foreground">
                              Belum Ada Supplier
                            </span>
                            <Badge variant="neutral" className="tabular-nums">
                              {unassignedRecs.length}
                            </Badge>
                          </div>

                          {unassignedRecs.map((rec) => {
                            const isOut = Number(rec.stock || 0) <= 0;
                            const displayName = formatProductDisplayName(
                              rec.productName,
                              rec.variant,
                            );
                            const selectedSupId = assignSupplierMap[rec.productId] || '';
                            const isSavingThis = assigningProductId === rec.productId;

                            return (
                              <div
                                key={rec.productId}
                                className="space-y-2.5 py-3.5 first:pt-3 last:pb-0"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-body-sm font-semibold text-foreground">
                                    {displayName}
                                  </p>
                                  <Badge variant={isOut ? 'critical' : 'warning'}>
                                    {isOut ? 'Habis' : 'Menipis'}
                                  </Badge>
                                </div>

                                <p className="text-caption text-muted-foreground tabular-nums">
                                  Sisa {formatNumber(rec.stock)} {rec.sellUnit} · Laku{' '}
                                  {rec.salesVelocityPerDay}/hari · Saran{' '}
                                  {rec.suggestedPurchaseQty} {rec.purchaseUnit}
                                </p>

                                {allSuppliers.length > 0 ? (
                                  <div className="flex items-center gap-2">
                                    <select
                                      aria-label={`Pilih supplier untuk ${displayName}`}
                                      value={selectedSupId}
                                      onChange={(e) =>
                                        setAssignSupplierMap((prev) => ({
                                          ...prev,
                                          [rec.productId]: e.target.value,
                                        }))
                                      }
                                      className="h-12 min-w-0 flex-1 rounded-sm border border-border bg-card px-2.5 text-body-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                      <option value="">Pilih supplier...</option>
                                      {allSuppliers.map((sup) => (
                                        <option key={sup.id} value={sup.id}>
                                          {sup.name}
                                        </option>
                                      ))}
                                    </select>
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="sm"
                                      disabled={!isOnline || !selectedSupId || isSavingThis}
                                      onClick={() => handleQuickAssignSupplier(rec)}
                                      className="h-12 shrink-0 px-3.5"
                                    >
                                      {isSavingThis ? '...' : 'Simpan'}
                                    </Button>
                                  </div>
                                ) : (
                                  <Link
                                    to="/produk?tab=suppliers"
                                    className={cn(
                                      buttonVariants({ variant: 'secondary', size: 'sm' }),
                                      'w-full',
                                    )}
                                  >
                                    Tambah Supplier
                                  </Link>
                                )}
                              </div>
                            );
                          })}
                        </CardContent>
                      </Card>
                    </div>
                  ) : null}

                  {alreadyOrdered.length > 0 ? (
                    <Card>
                      <CardContent className="flex flex-col gap-2.5 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-body-sm font-semibold text-foreground">
                            Sudah Dipesan
                          </p>
                          <Badge variant="selected" className="tabular-nums">
                            {alreadyOrdered.length} produk
                          </Badge>
                        </div>
                        <ul className="divide-y divide-border">
                          {alreadyOrdered.map((ord) => (
                            <li
                              key={`${ord.poId}-${ord.productId}`}
                              className="flex items-center justify-between gap-2 py-2 text-body-sm first:pt-0 last:pb-0"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium text-foreground">
                                  {formatProductDisplayName(ord.productName, ord.variant)}
                                </p>
                                <p className="truncate text-caption text-muted-foreground">
                                  {ord.supplierName}
                                </p>
                              </div>
                              <span className="font-mono-code shrink-0 text-caption text-muted-foreground">
                                {ord.poCode}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setActiveTab('orders');
                            setPoFilter('active');
                          }}
                          className="w-full"
                        >
                          Buka Daftar Pesanan
                        </Button>
                      </CardContent>
                    </Card>
                  ) : null}
                </aside>
              ) : null}
            </div>
          )}
        </TabsContent>

        {/* ================= TAB 2: DAFTAR PESANAN & PENERIMAAN BARANG ================= */}
        <TabsContent value="orders" className="mt-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Filter status pesanan"
            >
              {PO_STATUS_FILTERS.map((flt) => {
                const isSelected = poFilter === flt.value;
                return (
                  <button
                    key={flt.value}
                    type="button"
                    onClick={() => setPoFilter(flt.value)}
                    className={cn(
                      'inline-flex min-h-11 items-center justify-center rounded-md border px-3.5 text-body-sm font-semibold transition-all duration-150 active:scale-[0.98]',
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

          {/* Keterangan jujur alur pencatatan barang datang */}
          <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-body-sm text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-foreground" aria-hidden="true" />
            <p>
              Pesanan berstatus <span className="font-semibold text-foreground">Menunggu Barang</span>{' '}
              berarti pesan WhatsApp sudah dikirim ke supplier. Saat barang fisik tiba di warung,
              tekan <span className="font-semibold text-foreground">Catat Barang Datang</span> (atau
              beri tahu Notara lewat suara) untuk menambah stok otomatis.
            </p>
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
              <CardContent className="flex flex-col items-start gap-2.5 p-5">
                <div className="flex items-center gap-2 text-foreground">
                  <ClipboardList className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  <p className="text-body font-semibold">Belum ada pesanan pada filter ini.</p>
                </div>
                <p className="text-body-sm text-muted-foreground">
                  Kirim draf PO dari tab Siap Dipesan untuk memesan ke supplier, atau catat belanja
                  pasar lewat tombol Barang Masuk Langsung di atas.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {visiblePurchaseOrders.map((po) => {
                const poStatus = po.displayStatus || po.status;
                const statusBadge = getPoStatusBadge(poStatus);
                const isWaitingPo = poStatus === 'waiting' || poStatus === 'partial';
                const isDirect = po.source === 'direct';
                const displayTotal = po.actualTotal || po.quotedTotal || po.estimatedTotal || 0;

                return (
                  <Card key={po.id} className="flex flex-col justify-between">
                    <CardContent className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div className="space-y-3">
                        {/* Header PO */}
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono-code text-caption font-semibold text-muted-foreground">
                                {po.code}
                              </span>
                              <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                              {isDirect ? (
                                <Badge variant="neutral">Belanja Langsung</Badge>
                              ) : po.waStatus === 'simulated' ? (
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
                                {isDirect ? 'Dicatat:' : 'Pesan dikirim:'}{' '}
                                {formatDateTimeWIB(po.sentAt || po.createdAt)}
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
                              {displayTotal > 0 ? formatRupiah(displayTotal) : 'Belum tercatat'}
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
                                {formatProductDisplayName(item.productName, item.variant)}{' '}
                                <span className="text-caption text-muted-foreground tabular-nums">
                                  ({item.qtyOrdered} {item.purchaseUnit}
                                  {shouldShowPackConversion(item)
                                    ? ` · ${formatNumber(item.qtyOrdered * (item.unitsPerPurchase || 1))} ${item.sellUnit}`
                                    : ''}
                                  )
                                </span>
                              </span>
                              <span className="shrink-0 text-caption font-semibold text-muted-foreground tabular-nums">
                                Masuk {item.qtyReceived || 0}/{item.qtyOrdered}
                              </span>
                            </li>
                          ))}
                        </ul>

                        {po.receivedAt ? (
                          <p className="font-mono-code text-caption text-muted-foreground">
                            Barang diterima: {formatDateTimeWIB(po.receivedAt)}
                          </p>
                        ) : null}
                      </div>

                      {/* Aksi Catat Barang Datang */}
                      {isWaitingPo ? (
                        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                          <Button
                            type="button"
                            variant="default"
                            disabled={!isOnline}
                            onClick={() => openReceiveSheet(po)}
                            className="flex-1"
                          >
                            <PackageCheck className="h-4 w-4" aria-hidden="true" />
                            <span>Catat Barang Datang</span>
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
                  toolCallId: `po-draft-${confirmDraft.waKey}`,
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

      {/* SHEET: CATAT BARANG DATANG (TERIMA BARANG FISIK) */}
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
            <SheetTitle>Catat Barang Datang</SheetTitle>
            <SheetDescription>
              Sesuaikan jumlah barang fisik yang tiba dari supplier. Stok produk akan otomatis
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
                            <Badge variant="warning">Isi per {item.purchaseUnit}?</Badge>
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
                              Cukup isi sekali di sini, otomatis tersimpan untuk penerimaan
                              berikutnya.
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
                    const nextId = e.target.value;
                    setDirectProductId(nextId);
                    syncDirectProductDefaults(allProducts.find((p) => p.id === nextId) || null);
                    setDirectError('');
                  }}
                  className="flex min-h-12 w-full rounded-md border border-border bg-card px-3 py-2 text-body text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {allProducts.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {formatProductDisplayName(prod)} (stok {prod.stock} {prod.sellUnit || 'pcs'})
                    </option>
                  ))}
                </select>
              </div>

              {selectedDirectProduct ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDirectMode('retail');
                        setDirectError('');
                      }}
                      className={cn(
                        'flex min-h-12 items-center justify-center rounded-md border px-2 text-body-sm font-semibold transition-colors',
                        directMode === 'retail'
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-foreground hover:bg-muted',
                      )}
                    >
                      Satuan Eceran ({selectedDirectProduct.sellUnit || 'pcs'})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDirectMode('pack');
                        if (!directPackUnit.trim()) {
                          setDirectPackUnit(selectedDirectProduct.packUnit || 'dus');
                        }
                        if (
                          !directUnitsPerPack &&
                          Number(selectedDirectProduct.unitsPerPurchase || 1) > 1
                        ) {
                          setDirectUnitsPerPack(String(selectedDirectProduct.unitsPerPurchase));
                        }
                        setDirectError('');
                      }}
                      className={cn(
                        'flex min-h-12 items-center justify-center rounded-md border px-2 text-body-sm font-semibold transition-colors',
                        directMode === 'pack'
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-foreground hover:bg-muted',
                      )}
                    >
                      Per Kemasan ({directPackUnit.trim() || 'dus'})
                    </button>
                  </div>

                  {directMode === 'pack' ? (
                    <div className="grid grid-cols-2 gap-3 rounded-md border border-border bg-muted/50 p-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="direct-pack-unit">Nama Kemasan</Label>
                        <Input
                          id="direct-pack-unit"
                          value={directPackUnit}
                          onChange={(e) => {
                            setDirectPackUnit(e.target.value);
                            setDirectError('');
                          }}
                          placeholder="dus / pak / slop"
                          className="bg-card"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="direct-pack-conv">
                          Isi per {directPackUnit.trim() || 'kemasan'}
                        </Label>
                        <Input
                          id="direct-pack-conv"
                          type="number"
                          min="2"
                          inputMode="numeric"
                          value={directUnitsPerPack}
                          onChange={(e) => {
                            setDirectUnitsPerPack(e.target.value);
                            setDirectError('');
                          }}
                          placeholder="Contoh: 24"
                          className="bg-card tabular-nums"
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="direct-qty">
                    Jumlah Masuk (
                    {directMode === 'pack'
                      ? directPackUnit.trim() || 'dus'
                      : selectedDirectProduct?.sellUnit || 'pcs'}
                    )
                  </Label>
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

              {selectedDirectProduct &&
              Number(directQty) > 0 &&
              (directMode === 'retail' || directEffectiveConv >= 2) ? (
                <div className="rounded-sm bg-muted p-3 text-body-sm text-foreground tabular-nums">
                  Stok {formatProductDisplayName(selectedDirectProduct)} bertambah{' '}
                  <span className="font-semibold">
                    +
                    {formatNumber(
                      Number(directQty) * (directMode === 'pack' ? directEffectiveConv : 1),
                    )}{' '}
                    {selectedDirectProduct.sellUnit || 'pcs'}
                  </span>
                  {Number(directTotal) > 0 ? (
                    <>
                      {' · '}Modal baru{' '}
                      <span className="font-semibold">
                        {formatRupiah(
                          Math.round(
                            Number(directTotal) /
                              (Number(directQty) *
                                (directMode === 'pack' ? directEffectiveConv : 1)),
                          ),
                        )}
                        /{selectedDirectProduct.sellUnit || 'pcs'}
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

      {/* DIALOG KONFIRMASI BATALKAN PESANAN */}
      <Dialog
        open={Boolean(cancelPoTarget)}
        onOpenChange={(open) => !open && setCancelPoTarget(null)}
      >
        <DialogContent ariaLabel="Konfirmasi batalkan pesanan">
          <DialogHeader>
            <DialogTitle>
              {cancelPoTarget && (cancelPoTarget.displayStatus || cancelPoTarget.status) === 'draft'
                ? 'Hapus draf pesanan ini?'
                : 'Batalkan pesanan ini?'}
            </DialogTitle>
            <DialogDescription>
              {cancelPoTarget
                ? `Pesanan ${cancelPoTarget.code} untuk ${cancelPoTarget.supplierName} akan dibatalkan dan tidak lagi menunggu barang masuk.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={Boolean(cancellingPoId)}
              onClick={() => setCancelPoTarget(null)}
            >
              Kembali
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={Boolean(cancellingPoId)}
              onClick={() => cancelPoTarget && handleCancelPo(cancelPoTarget)}
            >
              Ya, Batalkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export default RestockPage;
