import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Ban,
  Check,
  Clock,
  MessageSquare,
  Minus,
  Pencil,
  Phone,
  Plus,
  ReceiptText,
  Search,
  Send,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  dashboardService,
  kasbonService,
  productService,
  transactionService,
} from '@/services/api';
import { useJarvis } from '@/context/JarvisContext';
import { HITLCard } from '@/components/global/HITLCard';
import { AnimatedCounter } from '@/components/ui/AnimatedCounter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
  formatTimeWIB,
} from '@/lib/utils';

const PERIOD_FILTERS = [
  { value: 'today', label: 'Hari Ini' },
  { value: '7d', label: '7 Hari' },
  { value: 'month', label: 'Bulan Ini' },
];
const STATUS_FILTERS = ['Semua', 'Tunai', 'Kasbon', 'Pelunasan', 'Dibatalkan'];
const KASBON_FILTERS = [
  { value: 'Semua', label: 'Semua' },
  { value: 'overdue', label: 'Jatuh Tempo > 7 Hari' },
  { value: 'Lunas', label: 'Lunas' },
];

function getTransactionBadge(trx) {
  const displayType = trx.displayType || trx.type;
  const displayStatus = trx.displayStatus || trx.status;
  if (displayStatus === 'cancelled') {
    return { variant: 'neutral', label: 'Dibatalkan' };
  }
  if (displayType === 'sale_kasbon' || displayType === 'kasbon_money') {
    return { variant: 'warning', label: 'Kasbon' };
  }
  return { variant: 'safe', label: 'Lunas' };
}

function getTransactionSummaryText(trx) {
  const displayType = trx.displayType || trx.type;
  if (displayType === 'kasbon_payment') {
    return `Pelunasan kasbon ${trx.customerName || 'pelanggan'}`;
  }
  if (displayType === 'kasbon_money') {
    return trx.note || `Kasbon tunai ${trx.customerName || 'pelanggan'}`;
  }
  if (Array.isArray(trx.items) && trx.items.length > 0) {
    return trx.items
      .map((item) => `${item.productName} (${item.qty} ${item.sellUnit || 'pcs'})`)
      .join(', ');
  }
  return trx.note || 'Transaksi warung';
}

function getKasbonAgeBadge(customer) {
  if (!customer || customer.balance <= 0) {
    return { variant: 'safe', label: 'Lunas' };
  }
  const days = Number(customer.ageDays || 0);
  if (days > 7) {
    return { variant: 'critical', label: `Jatuh Tempo ${days} hari` };
  }
  if (days >= 4) {
    return { variant: 'warning', label: `${days} hari` };
  }
  return { variant: 'neutral', label: `${Math.max(1, days)} hari` };
}

export function TransactionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isOnline, dataVersion, bumpDataVersion, showToast } = useJarvis();

  const activeTab = searchParams.get('tab') === 'kasbon' ? 'kasbon' : 'history';

  const handleTabChange = (nextTab) => {
    if (nextTab === 'kasbon') {
      setSearchParams({ tab: 'kasbon' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  // Data state
  const [summary, setSummary] = React.useState(null);
  const [transactions, setTransactions] = React.useState([]);
  const [kasbonData, setKasbonData] = React.useState({
    summary: { totalReceivable: 0, activeCustomerCount: 0, overdueCount: 0 },
    customers: [],
  });
  const [products, setProducts] = React.useState([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [reloadTick, setReloadTick] = React.useState(0);

  // Filter state
  const [trxSearch, setTrxSearch] = React.useState('');
  const [periodFilter, setPeriodFilter] = React.useState('month');
  const [statusFilter, setStatusFilter] = React.useState('Semua');
  const [kasbonSearch, setKasbonSearch] = React.useState('');
  const [kasbonFilter, setKasbonFilter] = React.useState('Semua');

  // Create Transaction Sheet state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [payMethod, setPayMethod] = React.useState('cash'); // 'cash' | 'kasbon'
  const [kasbonMode, setKasbonMode] = React.useState('items'); // 'items' | 'money'
  const [productPickerSearch, setProductPickerSearch] = React.useState('');
  const [cartQuantities, setCartQuantities] = React.useState({});
  const [kasbonMoneyAmount, setKasbonMoneyAmount] = React.useState('');
  const [selectedCustomerId, setSelectedCustomerId] = React.useState('');
  const [customerNameInput, setCustomerNameInput] = React.useState('');
  const [customerPhoneInput, setCustomerPhoneInput] = React.useState('');
  const [createNote, setCreateNote] = React.useState('');
  const [createError, setCreateError] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);

  // Correction Sheet state (HITL Risiko Sedang)
  const [correctTarget, setCorrectTarget] = React.useState(null);
  const [correctItems, setCorrectItems] = React.useState([]);
  const [correctAmount, setCorrectAmount] = React.useState('');
  const [correctReason, setCorrectReason] = React.useState('');
  const [correctError, setCorrectError] = React.useState('');
  const [isCorrecting, setIsCorrecting] = React.useState(false);

  // Cancel Transaction Sheet (HITL Risiko Tinggi via HITLCard + PinModal6Digit)
  const [cancelTarget, setCancelTarget] = React.useState(null);
  const [cancelReason, setCancelReason] = React.useState('');

  // Kasbon WA Reminder Sheet (HITL Risiko Tinggi via HITLCard + PinModal6Digit)
  const [reminderSheetOpen, setReminderSheetOpen] = React.useState(false);
  const [reminderLoading, setReminderLoading] = React.useState(false);
  const [reminderDrafts, setReminderDrafts] = React.useState([]);
  const [reminderSkipped, setReminderSkipped] = React.useState([]);
  const [activeReminderIndex, setActiveReminderIndex] = React.useState(0);

  // Edit Nomor WA Pelanggan Sheet (PRD §8.1I)
  const [contactTarget, setContactTarget] = React.useState(null);
  const [contactPhoneInput, setContactPhoneInput] = React.useState('');
  const [contactError, setContactError] = React.useState('');
  const [savingContact, setSavingContact] = React.useState(false);

  // Kasbon Payment Sheet state (HITL Risiko Sedang)
  const [payTarget, setPayTarget] = React.useState(null);
  const [payOption, setPayOption] = React.useState('full'); // 'full' | 'partial'
  const [partialAmount, setPartialAmount] = React.useState('');
  const [payNote, setPayNote] = React.useState('');
  const [payError, setPayError] = React.useState('');
  const [isPaying, setIsPaying] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    Promise.all([
      dashboardService.getSummary(),
      transactionService.list({ period: periodFilter, type: 'Semua' }),
      kasbonService.list({ filter: 'Semua' }),
      productService.list({}),
    ])
      .then(([dashRes, trxRes, kasbonRes, prodRes]) => {
        if (!active) return;
        setSummary(dashRes);
        setTransactions(trxRes || []);
        setKasbonData(
          kasbonRes || {
            summary: { totalReceivable: 0, activeCustomerCount: 0, overdueCount: 0 },
            customers: [],
          },
        );
        setProducts((prodRes || []).filter((p) => p.isActive));
      })
      .catch(() => {
        if (!active) return;
        showToast('Gagal memuat data transaksi dan kasbon.', 'danger');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataVersion, periodFilter, reloadTick, showToast]);

  const refreshData = () => {
    setReloadTick((t) => t + 1);
    bumpDataVersion();
  };

  // Filtered Transactions
  const filteredTransactions = React.useMemo(() => {
    const q = trxSearch.trim().toLowerCase();
    return transactions.filter((trx) => {
      const displayType = trx.displayType || trx.type;
      const displayStatus = trx.displayStatus || trx.status;
      if (statusFilter === 'Tunai') {
        if (displayStatus === 'cancelled' || displayType !== 'sale_cash') return false;
      } else if (statusFilter === 'Kasbon') {
        if (displayStatus === 'cancelled') return false;
        if (displayType !== 'sale_kasbon' && displayType !== 'kasbon_money') return false;
      } else if (statusFilter === 'Pelunasan') {
        if (displayStatus === 'cancelled' || displayType !== 'kasbon_payment') return false;
      } else if (statusFilter === 'Dibatalkan') {
        if (displayStatus !== 'cancelled') return false;
      }

      if (!q) return true;
      const itemsText = (trx.items || []).map((i) => i.productName).join(' ').toLowerCase();
      return (
        itemsText.includes(q) ||
        (trx.code || '').toLowerCase().includes(q) ||
        (trx.customerName || '').toLowerCase().includes(q) ||
        (trx.note || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, statusFilter, trxSearch]);

  // Filtered Kasbon Customers
  const filteredCustomers = React.useMemo(() => {
    const q = kasbonSearch.trim().toLowerCase();
    return (kasbonData.customers || []).filter((c) => {
      if (kasbonFilter === 'overdue') {
        if (!(c.balance > 0 && Number(c.ageDays || 0) > 7)) return false;
      } else if (kasbonFilter === 'Lunas') {
        if (c.balance !== 0) return false;
      }
      if (!q) return true;
      const entriesText = (c.entries || []).map((e) => e.summary).join(' ').toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        entriesText.includes(q)
      );
    });
  }, [kasbonData.customers, kasbonFilter, kasbonSearch]);

  // Create Transaction Handlers
  const openCreateSheet = (initialMethod = 'cash') => {
    setPayMethod(initialMethod);
    setKasbonMode('items');
    setProductPickerSearch('');
    setCartQuantities({});
    setKasbonMoneyAmount('');
    setSelectedCustomerId('');
    setCustomerNameInput('');
    setCustomerPhoneInput('');
    setCreateNote('');
    setCreateError('');
    setCreateOpen(true);
  };

  const pickerProducts = React.useMemo(() => {
    const q = productPickerSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        formatProductDisplayName(p).toLowerCase().includes(q) ||
        (p.variant || '').toLowerCase().includes(q) ||
        (p.alias || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [products, productPickerSearch]);

  const selectedCartItems = React.useMemo(() => {
    return Object.entries(cartQuantities)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([productId, qty]) => {
        const product = products.find((p) => p.id === productId);
        if (!product) return null;
        return {
          productId: product.id,
          productName: formatProductDisplayName(product),
          sellUnit: product.sellUnit,
          sellPrice: product.sellPrice,
          stock: product.stock,
          qty: Number(qty),
          subtotal: Number(qty) * product.sellPrice,
        };
      })
      .filter(Boolean);
  }, [cartQuantities, products]);

  const createTotalAmount = React.useMemo(() => {
    if (payMethod === 'kasbon' && kasbonMode === 'money') {
      return Math.max(0, Number(kasbonMoneyAmount) || 0);
    }
    return selectedCartItems.reduce((sum, item) => sum + item.subtotal, 0);
  }, [payMethod, kasbonMode, kasbonMoneyAmount, selectedCartItems]);

  const adjustCartQty = (product, delta) => {
    setCreateError('');
    setCartQuantities((prev) => {
      const current = Number(prev[product.id] || 0);
      const next = Math.max(0, Math.min(product.stock, current + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      }
      return { ...prev, [product.id]: next };
    });
  };

  const handleSelectExistingCustomer = (cust) => {
    setSelectedCustomerId(cust.id);
    setCustomerNameInput(cust.name);
    setCustomerPhoneInput(cust.phone || '');
    setCreateError('');
  };

  const handleSubmitCreate = async (event) => {
    event.preventDefault();
    setCreateError('');

    if (payMethod === 'cash') {
      if (selectedCartItems.length === 0) {
        setCreateError('Pilih minimal satu produk untuk dicatat.');
        return;
      }
      setIsCreating(true);
      try {
        const trx = await transactionService.createSale({
          items: selectedCartItems.map((i) => ({ productId: i.productId, qty: i.qty })),
          note: createNote,
        });
        setCreateOpen(false);
        showToast(
          `Penjualan ${trx.code} sebesar ${formatRupiah(trx.totalAmount)} tersimpan.`,
          'success',
        );
        refreshData();
      } catch (err) {
        setCreateError(err?.message || 'Gagal menyimpan transaksi tunai.');
      } finally {
        setIsCreating(false);
      }
      return;
    }

    // Kasbon flow
    const trimmedName = customerNameInput.trim();
    if (!trimmedName) {
      setCreateError('Isi nama pelanggan untuk mencatat kasbon.');
      return;
    }
    if (kasbonMode === 'items' && selectedCartItems.length === 0) {
      setCreateError('Pilih minimal satu produk untuk kasbon barang.');
      return;
    }
    if (kasbonMode === 'money' && Number(kasbonMoneyAmount) <= 0) {
      setCreateError('Masukkan nominal kasbon lebih dari Rp 0.');
      return;
    }

    setIsCreating(true);
    try {
      const res = await kasbonService.createKasbon({
        customerId: selectedCustomerId || null,
        customerName: trimmedName,
        customerPhone: customerPhoneInput.trim(),
        type: kasbonMode,
        items:
          kasbonMode === 'items'
            ? selectedCartItems.map((i) => ({ productId: i.productId, qty: i.qty }))
            : [],
        amount: kasbonMode === 'money' ? Number(kasbonMoneyAmount) : 0,
        note: createNote.trim(),
      });
      setCreateOpen(false);
      showToast(
        `Kasbon ${res.customer.name} sebesar ${formatRupiah(res.transaction.totalAmount)} tercatat.`,
        'success',
      );
      refreshData();
    } catch (err) {
      setCreateError(err?.message || 'Gagal menyimpan catatan kasbon.');
    } finally {
      setIsCreating(false);
    }
  };

  // Correction Handlers (HITL Risiko Sedang)
  const openCorrectionSheet = (trx) => {
    setCorrectTarget(trx);
    setCorrectItems(
      (trx.items || []).map((it) => ({
        productId: it.productId,
        productName: it.productName,
        sellUnit: it.sellUnit,
        sellPrice: it.sellPrice,
        costPrice: it.costPrice,
        beforeQty: it.qty,
        qty: it.qty,
      })),
    );
    setCorrectAmount(String(trx.totalAmount || 0));
    setCorrectReason('');
    setCorrectError('');
  };

  const correctDisplayType = correctTarget
    ? correctTarget.displayType || correctTarget.type
    : '';
  const isItemBasedCorrection =
    correctTarget &&
    (correctDisplayType === 'sale_cash' || correctDisplayType === 'sale_kasbon');

  const correctionPreviewTotal = React.useMemo(() => {
    if (!correctTarget) return 0;
    if (isItemBasedCorrection) {
      return correctItems.reduce((sum, item) => sum + Number(item.qty || 0) * item.sellPrice, 0);
    }
    return Math.max(0, Number(correctAmount) || 0);
  }, [correctTarget, isItemBasedCorrection, correctItems, correctAmount]);

  const handleAdjustCorrectItem = (productId, delta) => {
    setCorrectError('');
    setCorrectItems((prev) =>
      prev.map((item) =>
        item.productId === productId
          ? { ...item, qty: Math.max(1, Number(item.qty || 1) + delta) }
          : item,
      ),
    );
  };

  const handleConfirmCorrection = async (event) => {
    event.preventDefault();
    if (!correctTarget) return;
    setCorrectError('');

    if (!isItemBasedCorrection && Number(correctAmount) <= 0) {
      setCorrectError('Nominal koreksi harus lebih dari Rp 0.');
      return;
    }

    setIsCorrecting(true);
    try {
      await transactionService.correct(correctTarget.id, {
        items: isItemBasedCorrection
          ? correctItems.map((it) => ({
              productId: it.productId,
              qty: it.qty,
              sellPrice: it.sellPrice,
              costPrice: it.costPrice,
            }))
          : undefined,
        amount: !isItemBasedCorrection ? Number(correctAmount) : undefined,
        reason: correctReason.trim() || 'Koreksi dari halaman Transaksi',
      });
      const code = correctTarget.code;
      setCorrectTarget(null);
      showToast(`Transaksi ${code} berhasil dikoreksi.`, 'success');
      refreshData();
    } catch (err) {
      setCorrectError(err?.message || 'Gagal menyimpan koreksi transaksi.');
    } finally {
      setIsCorrecting(false);
    }
  };

  // Cancel Handlers (HITL Risiko Tinggi via HITLCard + PinModal6Digit)
  const openCancelDialog = (trx) => {
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    setCancelTarget(trx);
    setCancelReason('');
  };

  const handleApproveCancelViaHitl = async (_toolCallId, { pin }) => {
    if (!cancelTarget) return;
    await transactionService.cancel(cancelTarget.id, {
      reason: cancelReason.trim() || 'Pembatalan transaksi dari aplikasi',
      pin,
    });
    showToast(`Transaksi ${cancelTarget.code} berhasil dibatalkan.`, 'success');
    setCancelTarget(null);
    setCancelReason('');
    refreshData();
  };

  // Kasbon WA Reminder Handlers (HITL Risiko Tinggi via HITLCard + PinModal6Digit)
  const openCustomerContactSheet = (customer, notice = '') => {
    setContactTarget(customer);
    setContactPhoneInput(customer.phone || '');
    setContactError(notice);
  };

  const handleSaveCustomerContact = async (event) => {
    event.preventDefault();
    if (!contactTarget) return;
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    setContactError('');
    setSavingContact(true);
    try {
      await kasbonService.updateCustomer(contactTarget.id, {
        name: contactTarget.name,
        phone: contactPhoneInput.trim(),
      });
      showToast(`Nomor WA ${contactTarget.name} berhasil disimpan.`, 'success');
      setContactTarget(null);
      refreshData();
    } catch (err) {
      setContactError(err?.message || 'Gagal menyimpan nomor WhatsApp.');
    } finally {
      setSavingContact(false);
    }
  };

  const openWaReminderFlow = async ({ customer = null, overdueOnly = true } = {}) => {
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    if (customer && !customer.phone) {
      openCustomerContactSheet(customer, 'Isi nomor WA dulu untuk menagih.');
      return;
    }
    setReminderSheetOpen(true);
    setReminderLoading(true);
    setReminderDrafts([]);
    setReminderSkipped([]);
    setActiveReminderIndex(0);
    try {
      const res = await kasbonService.draftReminders({
        customerId: customer?.id || null,
        overdueOnly,
      });
      setReminderDrafts(Array.isArray(res?.drafts) ? res.drafts : []);
      setReminderSkipped(Array.isArray(res?.skipped) ? res.skipped : []);
    } catch (err) {
      setReminderSheetOpen(false);
      showToast(err?.message || 'Gagal menyusun draf penagihan WA.', 'danger');
    } finally {
      setReminderLoading(false);
    }
  };

  const handleApproveReminderViaHitl = async (_toolCallId, { pin, editedArgs }) => {
    const activeDraft = reminderDrafts[activeReminderIndex];
    if (!activeDraft) return;
    const messageToSend =
      typeof editedArgs?.waMessage === 'string' && editedArgs.waMessage.trim()
        ? editedArgs.waMessage.trim()
        : activeDraft.message;

    await kasbonService.sendReminders({
      drafts: [{ ...activeDraft, message: messageToSend }],
      pin,
    });
    showToast(`Pesan penagihan ke ${activeDraft.customerName} berhasil dikirim.`, 'success');

    const remainingDrafts = reminderDrafts.filter((_, i) => i !== activeReminderIndex);
    setReminderDrafts(remainingDrafts);
    setActiveReminderIndex(0);
    if (remainingDrafts.length === 0) {
      setReminderSheetOpen(false);
    }
    refreshData();
  };

  // Kasbon Payment Handlers (HITL Risiko Sedang)
  const openPaySheet = (customer) => {
    setPayTarget(customer);
    setPayOption('full');
    setPartialAmount('');
    setPayNote('');
    setPayError('');
  };

  const parsedPayAmount = React.useMemo(() => {
    if (!payTarget) return 0;
    if (payOption === 'full') return Number(payTarget.balance || 0);
    return Math.max(0, Number(partialAmount) || 0);
  }, [payTarget, payOption, partialAmount]);

  const handleConfirmKasbonPay = async (event) => {
    event.preventDefault();
    if (!payTarget) return;
    setPayError('');

    if (parsedPayAmount <= 0) {
      setPayError('Masukkan nominal pembayaran lebih dari Rp 0.');
      return;
    }
    if (parsedPayAmount > payTarget.balance) {
      setPayError(
        `Nominal melebihi sisa kasbon (${formatRupiah(payTarget.balance)}). Pilih Lunas Penuh jika dibayar seluruhnya.`,
      );
      return;
    }

    setIsPaying(true);
    try {
      await kasbonService.pay(payTarget.id, {
        amount: parsedPayAmount,
        note:
          payNote.trim() ||
          (parsedPayAmount === payTarget.balance ? 'Lunas penuh' : 'Bayar sebagian'),
      });
      const name = payTarget.name;
      const paidText = formatRupiah(parsedPayAmount);
      setPayTarget(null);
      showToast(`Pelunasan ${name} sebesar ${paidText} berhasil dicatat.`, 'success');
      refreshData();
    } catch (err) {
      setPayError(err?.message || 'Gagal mencatat pelunasan kasbon.');
    } finally {
      setIsPaying(false);
    }
  };

  const totalToday = summary?.omzetToday ?? 0;
  const cashInToday = summary?.cashInToday ?? 0;
  const trxCountToday = summary?.transactionCountToday ?? 0;

  return (
    <section className="flex flex-col gap-4">
      <header className="space-y-1">
        <h1 className="text-title text-foreground">Transaksi & Buku Kasbon</h1>
        <p className="text-body-sm text-muted-foreground">
          Catat penjualan tunai, kelola koreksi transaksi, dan pantau pelunasan kasbon pelanggan.
        </p>
      </header>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList data-tour="transactions-tabs" className="rounded-md border border-border">
          <TabsTrigger value="history">
            <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Riwayat Transaksi</span>
          </TabsTrigger>
          <TabsTrigger value="kasbon">
            <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Buku Kasbon</span>
            {kasbonData.summary.overdueCount > 0 ? (
              <Badge variant="critical" className="ml-0.5 tabular-nums">
                {kasbonData.summary.overdueCount}
              </Badge>
            ) : null}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: RIWAYAT TRANSAKSI */}
        <TabsContent value="history" className="mt-4 flex flex-col gap-4">
          {/* Ringkasan Hari Ini */}
          <div data-tour="transactions-summary" className="grid grid-cols-2 gap-3">
            <Card>
              <CardContent className="flex min-w-0 flex-col gap-1 p-4">
                <span className="truncate text-caption font-medium text-muted-foreground">
                  Omzet Hari Ini
                </span>
                <span className="whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-metric">
                  <AnimatedCounter value={totalToday} formatCurrency />
                </span>
                <span className="truncate text-caption text-muted-foreground tabular-nums">
                  Kas masuk <AnimatedCounter value={cashInToday} formatCurrency />
                </span>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex min-w-0 flex-col gap-1 p-4">
                <span className="truncate text-caption font-medium text-muted-foreground">
                  Transaksi Hari Ini
                </span>
                <span className="whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-metric">
                  <AnimatedCounter value={trxCountToday} />
                </span>
                <span className="truncate text-caption text-muted-foreground">
                  Total nota aktif hari ini
                </span>
              </CardContent>
            </Card>
          </div>

          {/* Toolbar Pencarian, Filter & CTA Catat Transaksi */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={trxSearch}
                  onChange={(e) => setTrxSearch(e.target.value)}
                  placeholder="Cari barang, pelanggan, atau kode TRX"
                  className="pl-11"
                  aria-label="Cari riwayat transaksi"
                />
              </div>
              <Button
                type="button"
                variant="brand"
                data-tour="transactions-create-btn"
                disabled={!isOnline}
                onClick={() => openCreateSheet('cash')}
                className="w-full shrink-0 sm:w-auto"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
                <span>Catat Transaksi</span>
              </Button>
            </div>

            <div data-tour="transactions-filters" className="flex flex-col gap-3">
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap" role="group" aria-label="Filter periode transaksi">
              {PERIOD_FILTERS.map((prd) => {
                const isSelected = periodFilter === prd.value;
                return (
                  <button
                    key={prd.value}
                    type="button"
                    onClick={() => setPeriodFilter(prd.value)}
                    className={cn(
                      'inline-flex min-h-12 shrink-0 items-center justify-center rounded-full px-3.5 text-body-sm font-semibold transition-all duration-150 active:scale-[0.98]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                      isSelected
                        ? 'bg-brand-soft text-brand-soft-foreground'
                        : 'border border-border bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    {prd.label}
                  </button>
                );
              })}
            </div>

            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap" role="group" aria-label="Filter status transaksi">
              {STATUS_FILTERS.map((status) => {
                const isSelected = statusFilter === status;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={cn(
                      'inline-flex min-h-12 shrink-0 items-center justify-center rounded-md border px-3.5 text-body-sm font-semibold transition-all duration-150 active:scale-[0.98]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                      isSelected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    {status}
                  </button>
                );
              })}
              </div>
            </div>
          </div>

          {/* Daftar Riwayat Transaksi */}
          <div data-tour="transactions-list-area">
            {isLoading ? (
            <div className="flex flex-col gap-3">
              {[1, 2, 3].map((item) => (
                <Card key={item}>
                  <CardContent className="space-y-2.5 p-4">
                    <div className="h-4 w-36 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-5 w-3/4 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-4 w-28 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredTransactions.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-start gap-3 p-5">
                <p className="text-body font-semibold text-foreground">
                  Belum ada transaksi yang sesuai filter.
                </p>
                <p className="text-body-sm text-muted-foreground">
                  Ubah kata kunci pencarian atau catat penjualan baru secara manual.
                </p>
                <Button type="button" variant="brand" onClick={() => openCreateSheet('cash')}>
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  <span>Catat Transaksi</span>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {filteredTransactions.map((trx, index) => {
                const badge = getTransactionBadge(trx);
                const displayType = trx.displayType || trx.type;
                const displayStatus = trx.displayStatus || trx.status;
                const isCancelled = displayStatus === 'cancelled';

                return (
                  <Card
                    key={trx.id}
                    data-tour={index === 0 ? 'transactions-first-card' : undefined}
                  >
                    <CardContent className="flex flex-col gap-3 p-4">
                      {/* Header Baris: Kode, Waktu & Badge + Nominal */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                          {displayStatus === 'corrected' || trx.isCorrected ? (
                            <Badge variant="neutral">Dikoreksi</Badge>
                          ) : null}
                          <span className="font-mono-code text-caption text-muted-foreground">
                            {trx.code}
                          </span>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 text-card font-bold tabular-nums',
                            isCancelled
                              ? 'text-muted-foreground line-through'
                              : 'text-foreground',
                          )}
                        >
                          {formatRupiah(trx.totalAmount)}
                        </span>
                      </div>

                      {/* Rincian Barang & Pelanggan */}
                      <div className="space-y-1">
                        <p className="text-body font-medium text-foreground">
                          {getTransactionSummaryText(trx)}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-muted-foreground">
                          <span className="inline-flex items-center gap-1 font-mono-code">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatDateTimeWIB(trx.createdAt)}
                          </span>
                          {trx.customerName && displayType === 'sale_kasbon' ? (
                            <span>· Pelanggan: {trx.customerName}</span>
                          ) : null}
                          {trx.source === 'agent' || trx.source === 'voice' ? (
                            <span>· Via Notara</span>
                          ) : (
                            <span>· Manual</span>
                          )}
                        </div>
                        {trx.note && displayType !== 'kasbon_money' ? (
                          <p className="text-caption text-muted-foreground">Catatan: {trx.note}</p>
                        ) : null}
                      </div>

                      {/* Aksi Koreksi & Batalkan */}
                      {!isCancelled ? (
                        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={!isOnline}
                            onClick={() => openCorrectionSheet(trx)}
                            className="flex-1 sm:flex-none"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                            <span>Koreksi</span>
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            disabled={!isOnline}
                            onClick={() => openCancelDialog(trx)}
                            className="flex-1 sm:flex-none"
                          >
                            <Ban className="h-4 w-4" aria-hidden="true" />
                            <span>Batalkan</span>
                          </Button>
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
          </div>
        </TabsContent>

        {/* TAB 2: BUKU KASBON & PELUNASAN */}
        <TabsContent value="kasbon" className="mt-4 flex flex-col gap-4">
          {/* Ringkasan Piutang Aktif */}
          <div className="grid grid-cols-2 gap-3">
            <Card>
              <CardContent className="flex min-w-0 flex-col gap-1 p-4">
                <span className="truncate text-caption font-medium text-muted-foreground">
                  Total Piutang Aktif
                </span>
                <span className="whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-metric">
                  <AnimatedCounter value={kasbonData.summary.totalReceivable} formatCurrency />
                </span>
                <span className="truncate text-caption text-muted-foreground tabular-nums">
                  <AnimatedCounter value={kasbonData.summary.overdueCount} /> lewat 7 hari
                </span>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex min-w-0 flex-col gap-1 p-4">
                <span className="truncate text-caption font-medium text-muted-foreground">
                  Pelanggan Berkasbon
                </span>
                <span className="whitespace-nowrap text-[16px] leading-6 font-bold text-foreground sm:text-metric">
                  <AnimatedCounter value={kasbonData.summary.activeCustomerCount} />
                </span>
                <span className="truncate text-caption text-muted-foreground">
                  Memiliki saldo belum lunas
                </span>
              </CardContent>
            </Card>
          </div>

          {kasbonData.summary.overdueCount > 0 ? (
            <Button
              type="button"
              variant="secondary"
              disabled={!isOnline}
              onClick={() => openWaReminderFlow({ overdueOnly: true })}
              className="w-full"
            >
              <Send className="h-5 w-5" aria-hidden="true" />
              <span>Tagih Semua Lewat Jatuh Tempo (WA)</span>
            </Button>
          ) : null}

          {/* Pencarian, Filter Umur & Tambah Kasbon */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={kasbonSearch}
                  onChange={(e) => setKasbonSearch(e.target.value)}
                  placeholder="Cari nama pelanggan atau item utang"
                  className="pl-11"
                  aria-label="Cari pelanggan kasbon"
                />
              </div>
              <Button
                type="button"
                variant="brand"
                disabled={!isOnline}
                onClick={() => openCreateSheet('kasbon')}
                className="w-full shrink-0 sm:w-auto"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
                <span>Catat Kasbon</span>
              </Button>
            </div>

            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap" role="group" aria-label="Filter status kasbon">
              {KASBON_FILTERS.map((flt) => {
                const isSelected = kasbonFilter === flt.value;
                return (
                  <button
                    key={flt.value}
                    type="button"
                    onClick={() => setKasbonFilter(flt.value)}
                    className={cn(
                      'inline-flex min-h-12 shrink-0 items-center justify-center rounded-md border px-3.5 text-body-sm font-semibold transition-all duration-150 active:scale-[0.98]',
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

          {/* Daftar Kartu Pelanggan Kasbon */}
          {isLoading ? (
            <div className="flex flex-col gap-3">
              {[1, 2].map((item) => (
                <Card key={item}>
                  <CardContent className="space-y-2.5 p-4">
                    <div className="h-5 w-40 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-6 w-32 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-4 w-3/4 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredCustomers.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-start gap-2 p-5">
                <p className="text-body font-semibold text-foreground">
                  Tidak ada catatan kasbon pada filter ini.
                </p>
                <p className="text-body-sm text-muted-foreground">
                  Semua kasbon pada kategori ini sudah lunas atau belum ada data.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {filteredCustomers.map((customer) => {
                const ageBadge = getKasbonAgeBadge(customer);
                const latestEntries = (customer.entries || []).slice(0, 3);
                const latestPayment = (customer.payments || [])[0];

                return (
                  <Card key={customer.id}>
                    <CardContent className="flex flex-col gap-3 p-4">
                      {/* Header Nama & Umur Jatuh Tempo */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <h2 className="text-card font-semibold text-foreground">
                            {customer.name}
                          </h2>
                          <div className="flex items-center gap-1.5 text-caption text-muted-foreground">
                            <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {customer.phone ? (
                              <span className="font-mono-code">{customer.phone}</span>
                            ) : (
                              <span>Nomor WA belum ada</span>
                            )}
                          </div>
                        </div>
                        <Badge variant={ageBadge.variant}>{ageBadge.label}</Badge>
                      </div>

                      {/* Sisa Kasbon */}
                      <div className="flex items-baseline justify-between gap-2 rounded-md bg-muted px-3 py-2.5">
                        <span className="text-body-sm text-muted-foreground">Sisa Kasbon</span>
                        <span className="text-section font-bold text-foreground tabular-nums">
                          {formatRupiah(customer.balance)}
                        </span>
                      </div>

                      {/* Rincian Utang Terbaru */}
                      {latestEntries.length > 0 ? (
                        <div className="space-y-1.5">
                          <p className="text-caption font-semibold text-muted-foreground">
                            Rincian Catatan Utang
                          </p>
                          <ul className="space-y-1.5">
                            {latestEntries.map((entry) => (
                              <li
                                key={entry.id}
                                className="flex items-start justify-between gap-2 text-body-sm"
                              >
                                <div className="min-w-0">
                                  <p className="text-foreground">{entry.summary}</p>
                                  <p className="font-mono-code text-caption text-muted-foreground">
                                    {formatDateTimeWIB(entry.date)}
                                  </p>
                                </div>
                                <span className="shrink-0 font-semibold text-foreground tabular-nums">
                                  {formatRupiah(entry.amount)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {/* Pembayaran Terakhir */}
                      {latestPayment ? (
                        <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-caption text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Bayar terakhir ({formatTimeWIB(latestPayment.date)}):{' '}
                            {latestPayment.note || 'Pelunasan'}
                          </span>
                          <span className="font-semibold text-foreground tabular-nums">
                            {formatRupiah(latestPayment.amount)}
                          </span>
                        </div>
                      ) : null}

                      {/* Tombol Catat Pelunasan & Tagih WA */}
                      {customer.balance > 0 ? (
                        <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
                          <Button
                            type="button"
                            variant="default"
                            disabled={!isOnline}
                            onClick={() => openPaySheet(customer)}
                            className="w-full"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                            <span>Catat Bayar</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={!isOnline}
                            onClick={() => openWaReminderFlow({ customer, overdueOnly: false })}
                            className="w-full"
                          >
                            <MessageSquare className="h-4 w-4" aria-hidden="true" />
                            <span>{customer.phone ? 'Tagih WA' : 'Isi Nomor WA'}</span>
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

      {/* SHEET: CATAT TRANSAKSI MANUAL (TUNAI / KASBON) */}
      <Sheet open={createOpen} onOpenChange={setCreateOpen}>
        <SheetContent ariaLabel="Catat transaksi baru">
          <SheetHeader>
            <SheetTitle>Catat Transaksi</SheetTitle>
            <SheetDescription>
              Pilih barang dan metode pembayaran untuk langsung memperbarui stok warung.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSubmitCreate} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
              {/* Pilihan Metode Bayar */}
              <div className="space-y-1.5">
                <Label>Metode Pembayaran</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPayMethod('cash');
                      setCreateError('');
                    }}
                    className={cn(
                      'flex min-h-12 items-center justify-center rounded-md border text-label font-semibold transition-all duration-150 active:scale-[0.98]',
                      payMethod === 'cash'
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    Tunai (Lunas)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPayMethod('kasbon');
                      setCreateError('');
                    }}
                    className={cn(
                      'flex min-h-12 items-center justify-center rounded-md border text-label font-semibold transition-all duration-150 active:scale-[0.98]',
                      payMethod === 'kasbon'
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    Kasbon
                  </button>
                </div>
              </div>

              {/* Detail Pelanggan jika Kasbon */}
              {payMethod === 'kasbon' ? (
                <div className="space-y-3 rounded-md border border-border bg-muted/50 p-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="trx-cust-name">Nama Pelanggan</Label>
                    <Input
                      id="trx-cust-name"
                      value={customerNameInput}
                      onChange={(e) => {
                        setCustomerNameInput(e.target.value);
                        setSelectedCustomerId('');
                        setCreateError('');
                      }}
                      placeholder="Contoh: Bu Siti"
                    />
                    {kasbonData.customers.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {kasbonData.customers.slice(0, 5).map((cust) => (
                          <button
                            key={cust.id}
                            type="button"
                            onClick={() => handleSelectExistingCustomer(cust)}
                            className={cn(
                              'inline-flex min-h-12 items-center rounded-md border px-3 text-caption font-semibold transition-colors',
                              selectedCustomerId === cust.id
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-card text-foreground hover:bg-muted',
                            )}
                          >
                            {cust.name}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="trx-cust-phone">Nomor WhatsApp (Opsional)</Label>
                    <Input
                      id="trx-cust-phone"
                      type="tel"
                      value={customerPhoneInput}
                      onChange={(e) => setCustomerPhoneInput(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="font-mono-code"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>Jenis Kasbon</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setKasbonMode('items')}
                        className={cn(
                          'flex min-h-12 items-center justify-center rounded-md border text-body-sm font-semibold transition-colors',
                          kasbonMode === 'items'
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-card text-foreground hover:bg-muted',
                        )}
                      >
                        Ambil Barang
                      </button>
                      <button
                        type="button"
                        onClick={() => setKasbonMode('money')}
                        className={cn(
                          'flex min-h-12 items-center justify-center rounded-md border text-body-sm font-semibold transition-colors',
                          kasbonMode === 'money'
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-card text-foreground hover:bg-muted',
                        )}
                      >
                        Uang Tunai
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Nominal Uang Tunai jika Kasbon Uang */}
              {payMethod === 'kasbon' && kasbonMode === 'money' ? (
                <div className="space-y-1.5">
                  <Label htmlFor="trx-kasbon-money">Nominal Kasbon (Rp)</Label>
                  <Input
                    id="trx-kasbon-money"
                    type="number"
                    min="100"
                    step="100"
                    inputMode="numeric"
                    value={kasbonMoneyAmount}
                    onChange={(e) => {
                      setKasbonMoneyAmount(e.target.value);
                      setCreateError('');
                    }}
                    placeholder="Contoh: 25000"
                    className="tabular-nums"
                  />
                </div>
              ) : (
                /* Pemilih Produk & Qty */
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="trx-prod-search">Pilih Produk</Label>
                    {selectedCartItems.length > 0 ? (
                      <Badge variant="selected" className="tabular-nums">
                        {selectedCartItems.length} barang dipilih
                      </Badge>
                    ) : null}
                  </div>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      id="trx-prod-search"
                      type="search"
                      value={productPickerSearch}
                      onChange={(e) => setProductPickerSearch(e.target.value)}
                      placeholder="Cari nama produk..."
                      className="pl-10"
                    />
                  </div>

                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {pickerProducts.map((product) => {
                      const qty = Number(cartQuantities[product.id] || 0);
                      const isOut = product.stock <= 0;
                      const displayName = formatProductDisplayName(product);
                      return (
                        <div
                          key={product.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-border bg-card p-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-body-sm font-semibold text-foreground">
                              {displayName}
                            </p>
                            <p className="text-caption text-muted-foreground tabular-nums">
                              {formatRupiah(product.sellPrice)}/{product.sellUnit} · Sisa{' '}
                              {formatNumber(product.stock)}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => adjustCartQty(product, -1)}
                              disabled={qty === 0}
                              aria-label={`Kurangi ${displayName}`}
                              className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-border bg-secondary text-foreground transition-colors hover:bg-muted disabled:opacity-40"
                            >
                              <Minus className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <span className="w-7 text-center text-body font-bold text-foreground tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustCartQty(product, 1)}
                              disabled={isOut || qty >= product.stock}
                              aria-label={`Tambah ${displayName}`}
                              className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-primary bg-primary text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-40"
                            >
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Catatan Opsional */}
              <div className="space-y-1.5">
                <Label htmlFor="trx-note">Catatan (Opsional)</Label>
                <Input
                  id="trx-note"
                  value={createNote}
                  onChange={(e) => setCreateNote(e.target.value)}
                  placeholder="Contoh: Bayar akhir minggu"
                />
              </div>

              {createError ? (
                <p role="alert" className="text-body-sm font-medium text-destructive">
                  {createError}
                </p>
              ) : null}
            </div>

            <SheetFooter className="flex flex-col gap-3">
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-body-sm font-medium text-muted-foreground">Total</span>
                <span className="text-section font-bold text-foreground tabular-nums">
                  {formatRupiah(createTotalAmount)}
                </span>
              </div>
              <div className="flex w-full gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setCreateOpen(false)}
                  disabled={isCreating}
                  className="flex-1"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="brand"
                  disabled={isCreating || createTotalAmount <= 0}
                  className="flex-1"
                >
                  {isCreating ? 'Menyimpan...' : 'Simpan Transaksi'}
                </Button>
              </div>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* SHEET: KOREKSI TRANSAKSI (HITL RISIKO SEDANG) */}
      <Sheet open={Boolean(correctTarget)} onOpenChange={(open) => !open && setCorrectTarget(null)}>
        <SheetContent ariaLabel="Koreksi transaksi">
          <SheetHeader>
            <div className="flex items-center gap-2">
              <Badge variant="medium">Risiko Sedang</Badge>
              {correctTarget ? (
                <span className="font-mono-code text-caption text-muted-foreground">
                  {correctTarget.code}
                </span>
              ) : null}
            </div>
            <SheetTitle>Koreksi Transaksi</SheetTitle>
            <SheetDescription>
              Periksa perubahan jumlah dan dampaknya pada stok atau omzet sebelum menyetujui.
            </SheetDescription>
          </SheetHeader>

          {correctTarget ? (
            <form onSubmit={handleConfirmCorrection} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                {isItemBasedCorrection ? (
                  <div className="space-y-2.5">
                    <Label>Sesuaikan Jumlah Barang</Label>
                    {correctItems.map((item) => (
                      <div
                        key={item.productId}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-card p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-body-sm font-semibold text-foreground">
                            {item.productName}
                          </p>
                          <p className="text-caption text-muted-foreground tabular-nums">
                            Awal: {item.beforeQty} {item.sellUnit} ·{' '}
                            {formatRupiah(item.sellPrice)}/{item.sellUnit}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAdjustCorrectItem(item.productId, -1)}
                            disabled={item.qty <= 1}
                            aria-label={`Kurangi ${item.productName}`}
                            className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-border bg-secondary text-foreground hover:bg-muted disabled:opacity-40"
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <span className="w-8 text-center text-body font-bold text-foreground tabular-nums">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdjustCorrectItem(item.productId, 1)}
                            aria-label={`Tambah ${item.productName}`}
                            className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-primary bg-primary text-primary-foreground hover:bg-primary-hover"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="correct-amount">Nominal Baru (Rp)</Label>
                    <Input
                      id="correct-amount"
                      type="number"
                      min="100"
                      step="100"
                      inputMode="numeric"
                      value={correctAmount}
                      onChange={(e) => {
                        setCorrectAmount(e.target.value);
                        setCorrectError('');
                      }}
                      className="tabular-nums"
                    />
                  </div>
                )}

                {/* Pratinjau Sebelum -> Sesudah */}
                <div className="space-y-2 rounded-md border border-border bg-muted p-3">
                  <p className="text-caption font-semibold text-foreground">
                    Ringkasan Perubahan (HITL Risiko Sedang)
                  </p>
                  <div className="flex items-center justify-between text-body-sm">
                    <span className="text-muted-foreground">Total Sebelum</span>
                    <span className="font-medium text-foreground tabular-nums">
                      {formatRupiah(correctTarget.totalAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-body-sm">
                    <span className="text-muted-foreground">Total Sesudah</span>
                    <span className="font-bold text-foreground tabular-nums">
                      {formatRupiah(correctionPreviewTotal)}
                    </span>
                  </div>
                  <p className="border-t border-border pt-2 text-caption text-muted-foreground">
                    Stok produk dan catatan keuangan akan disesuaikan otomatis saat Anda menekan
                    Setujui Koreksi.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="correct-reason">Alasan Koreksi (Opsional)</Label>
                  <Textarea
                    id="correct-reason"
                    rows={2}
                    value={correctReason}
                    onChange={(e) => setCorrectReason(e.target.value)}
                    placeholder="Contoh: Pembeli mengubah jumlah barang"
                  />
                </div>

                {correctError ? (
                  <p role="alert" className="text-body-sm font-medium text-destructive">
                    {correctError}
                  </p>
                ) : null}
              </div>

              <SheetFooter className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setCorrectTarget(null)}
                  disabled={isCorrecting}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  disabled={isCorrecting}
                >
                  {isCorrecting ? 'Menyimpan...' : 'Setujui Koreksi'}
                </Button>
              </SheetFooter>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* SHEET: BATALKAN TRANSAKSI (HITL RISIKO TINGGI VIA HITLCard + PIN 6 DIGIT) */}
      <Sheet open={Boolean(cancelTarget)} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <SheetContent ariaLabel="Konfirmasi pembatalan transaksi">
          <SheetHeader>
            <div className="flex items-center gap-2">
              {cancelTarget ? (
                <span className="font-mono-code text-caption text-muted-foreground">
                  {cancelTarget.code}
                </span>
              ) : null}
            </div>
            <SheetTitle>Persetujuan Pembatalan Transaksi</SheetTitle>
            <SheetDescription>
              Pembatalan akan mengembalikan stok barang serta menyesuaikan omzet atau saldo kasbon
              terkait setelah verifikasi PIN.
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cancel-reason">Alasan Pembatalan (Opsional)</Label>
              <Input
                id="cancel-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Contoh: Pembeli batal membeli"
              />
            </div>

            {cancelTarget ? (
              <HITLCard
                card={{
                  toolCallId: `cancel-trx-${cancelTarget.id}`,
                  toolName: 'cancelTransaction',
                  riskLevel: 'high',
                  status: 'pending',
                  destructive: true,
                  allowEdit: false,
                  primaryLabel: 'Batalkan Transaksi',
                  title: `Batalkan transaksi ${cancelTarget.code}`,
                  description: getTransactionSummaryText(cancelTarget),
                  reasoning:
                    'Stok produk yang terjual akan dikembalikan ke katalog dan pencatatan keuangan atau kasbon diperbarui secara atomik.',
                  args: {
                    transactionId: cancelTarget.id,
                    items: cancelTarget.items || [],
                    totalAmount: cancelTarget.totalAmount,
                    impacts: [
                      `Nominal dibalikkan: ${formatRupiah(cancelTarget.totalAmount)}`,
                      cancelTarget.customerName
                        ? `Saldo kasbon ${cancelTarget.customerName} disesuaikan`
                        : 'Omzet dan kas hari ini disesuaikan',
                    ],
                  },
                }}
                onApprove={handleApproveCancelViaHitl}
                onReject={() => setCancelTarget(null)}
                disabled={!isOnline}
              />
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>

      {/* SHEET: CATAT PELUNASAN KASBON (HITL RISIKO SEDANG) */}
      <Sheet open={Boolean(payTarget)} onOpenChange={(open) => !open && setPayTarget(null)}>
        <SheetContent ariaLabel="Catat pelunasan kasbon">
          <SheetHeader>
            <div className="flex items-center gap-2">
              <Badge variant="medium">Risiko Sedang</Badge>
              {payTarget ? (
                <Badge variant={getKasbonAgeBadge(payTarget).variant}>
                  {getKasbonAgeBadge(payTarget).label}
                </Badge>
              ) : null}
            </div>
            <SheetTitle>Catat Pelunasan Kasbon</SheetTitle>
            <SheetDescription>
              Pilih pelunasan penuh atau sebagian lalu setujui pembaruan saldo kasbon.
            </SheetDescription>
          </SheetHeader>

          {payTarget ? (
            <form onSubmit={handleConfirmKasbonPay} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                <div className="rounded-md border border-border bg-card p-3">
                  <p className="text-body-sm text-muted-foreground">Pelanggan</p>
                  <p className="text-card font-semibold text-foreground">{payTarget.name}</p>
                  <p className="mt-1 text-body-sm text-muted-foreground">
                    Sisa kasbon saat ini:{' '}
                    <span className="font-bold text-foreground tabular-nums">
                      {formatRupiah(payTarget.balance)}
                    </span>
                  </p>
                </div>

                {/* Pilihan Lunas Penuh vs Bayar Sebagian */}
                <div className="space-y-1.5">
                  <Label>Pilihan Pembayaran</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPayOption('full');
                        setPayError('');
                      }}
                      className={cn(
                        'flex min-h-12 items-center justify-center rounded-md border text-label font-semibold transition-all duration-150 active:scale-[0.98]',
                        payOption === 'full'
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-foreground hover:bg-muted',
                      )}
                    >
                      Lunas Penuh
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPayOption('partial');
                        setPayError('');
                      }}
                      className={cn(
                        'flex min-h-12 items-center justify-center rounded-md border text-label font-semibold transition-all duration-150 active:scale-[0.98]',
                        payOption === 'partial'
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-foreground hover:bg-muted',
                      )}
                    >
                      Bayar Sebagian
                    </button>
                  </div>
                </div>

                {payOption === 'partial' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="kasbon-partial-amount">Nominal Dibayar (Rp)</Label>
                    <Input
                      id="kasbon-partial-amount"
                      type="number"
                      min="500"
                      max={payTarget.balance}
                      step="500"
                      inputMode="numeric"
                      value={partialAmount}
                      onChange={(e) => {
                        setPartialAmount(e.target.value);
                        setPayError('');
                      }}
                      placeholder={`Maksimal ${formatNumber(payTarget.balance)}`}
                      className="tabular-nums"
                    />
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="kasbon-pay-note">Catatan (Opsional)</Label>
                  <Input
                    id="kasbon-pay-note"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="Contoh: Bayar tunai di warung"
                  />
                </div>

                {/* Ringkasan HITL Risiko Sedang */}
                <div className="space-y-2 rounded-md border border-border bg-muted p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-caption font-semibold text-foreground">
                      Pratinjau Pembaruan Saldo
                    </span>
                    <Badge variant="medium">Perlu Persetujuan</Badge>
                  </div>
                  <div className="flex items-center justify-between text-body-sm">
                    <span className="text-muted-foreground">Saldo Sebelum</span>
                    <span className="font-medium text-foreground tabular-nums">
                      {formatRupiah(payTarget.balance)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-body-sm">
                    <span className="text-muted-foreground">Nominal Dibayar</span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {formatRupiah(parsedPayAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-border pt-2 text-body-sm">
                    <span className="font-medium text-foreground">Sisa Kasbon Sesudah</span>
                    <span className="font-bold text-foreground tabular-nums">
                      {formatRupiah(Math.max(0, payTarget.balance - parsedPayAmount))}
                    </span>
                  </div>
                </div>

                {payError ? (
                  <p role="alert" className="text-body-sm font-medium text-destructive">
                    {payError}
                  </p>
                ) : null}
              </div>

              <SheetFooter className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setPayTarget(null)}
                  disabled={isPaying}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  disabled={isPaying || parsedPayAmount <= 0}
                >
                  {isPaying ? 'Menyimpan...' : 'Setujui Pelunasan'}
                </Button>
              </SheetFooter>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* SHEET: DRAF PENAGIHAN KASBON WA (HITL RISIKO TINGGI VIA HITLCard + PIN) */}
      <Sheet open={reminderSheetOpen} onOpenChange={setReminderSheetOpen}>
        <SheetContent ariaLabel="Draf penagihan kasbon WhatsApp">
          <SheetHeader>
            <SheetTitle>Draf Penagihan Kasbon WA</SheetTitle>
            <SheetDescription>
              Tinjau atau ubah teks pesan penagihan lalu verifikasi dengan PIN 6 digit.
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="space-y-4">
            {reminderLoading ? (
              <div className="space-y-3">
                <div className="h-40 animate-skeleton rounded-xl bg-muted" />
              </div>
            ) : reminderDrafts.length > 0 ? (
              <div className="space-y-3">
                {reminderDrafts.length > 1 ? (
                  <div className="flex items-center justify-between text-caption font-semibold text-muted-foreground tabular-nums">
                    <span>
                      Penerima {activeReminderIndex + 1}/{reminderDrafts.length}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={activeReminderIndex <= 0}
                        onClick={() => setActiveReminderIndex((i) => Math.max(0, i - 1))}
                      >
                        Sebelumnya
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={activeReminderIndex >= reminderDrafts.length - 1}
                        onClick={() =>
                          setActiveReminderIndex((i) => Math.min(reminderDrafts.length - 1, i + 1))
                        }
                      >
                        Berikutnya
                      </Button>
                    </div>
                  </div>
                ) : null}

                {reminderDrafts[activeReminderIndex] ? (
                  <HITLCard
                    key={reminderDrafts[activeReminderIndex].customerId}
                    card={{
                      toolCallId: `wa-kasbon-${reminderDrafts[activeReminderIndex].customerId}`,
                      toolName: 'sendKasbonReminders',
                      riskLevel: 'high',
                      status: 'pending',
                      primaryLabel: 'Approve & Kirim WA',
                      title: `Tagih kasbon WA ke ${reminderDrafts[activeReminderIndex].customerName}`,
                      reasoning: reminderDrafts[activeReminderIndex].reasoning,
                      args: {
                        customerId: reminderDrafts[activeReminderIndex].customerId,
                        customerName: reminderDrafts[activeReminderIndex].customerName,
                        customerPhone: reminderDrafts[activeReminderIndex].phone,
                        amount: reminderDrafts[activeReminderIndex].balance,
                        waMessage: reminderDrafts[activeReminderIndex].message,
                      },
                    }}
                    onApprove={handleApproveReminderViaHitl}
                    onReject={() => setReminderSheetOpen(false)}
                    disabled={!isOnline}
                  />
                ) : null}
              </div>
            ) : (
              <p className="rounded-md bg-muted p-4 text-body-sm text-muted-foreground">
                Tidak ada pelanggan dengan nomor WhatsApp yang siap ditagih.
              </p>
            )}

            {reminderSkipped.length > 0 ? (
              <div className="space-y-2 rounded-xl border border-border bg-card p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-label text-foreground">Dilewati (tanpa nomor WA)</p>
                  <Badge variant="neutral" className="tabular-nums">
                    {reminderSkipped.length}
                  </Badge>
                </div>
                <ul className="divide-y divide-border">
                  {reminderSkipped.map((item) => (
                    <li
                      key={item.customerId}
                      className="flex items-center justify-between gap-2 py-2 text-body-sm first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{item.customerName}</p>
                        <p className="text-caption text-muted-foreground tabular-nums">
                          {formatRupiah(item.balance)} · lewat {item.ageDays} hari
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const found = kasbonData.customers.find((c) => c.id === item.customerId);
                          setReminderSheetOpen(false);
                          if (found) openCustomerContactSheet(found, 'Isi nomor WA dulu untuk menagih.');
                        }}
                      >
                        Isi WA
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>

      {/* SHEET: LENGKAPI NOMOR WA PELANGGAN (PRD §8.1I) */}
      <Sheet open={Boolean(contactTarget)} onOpenChange={(open) => !open && setContactTarget(null)}>
        <SheetContent ariaLabel="Lengkapi nomor WhatsApp pelanggan">
          <SheetHeader>
            <SheetTitle>Nomor WhatsApp Pelanggan</SheetTitle>
            <SheetDescription>
              Simpan nomor WhatsApp untuk {contactTarget?.name || 'pelanggan'} agar bisa mengirim
              pengingat kasbon.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSaveCustomerContact} className="flex min-h-0 flex-1 flex-col">
            <SheetBody className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-cust-phone">Nomor WhatsApp</Label>
                <Input
                  id="edit-cust-phone"
                  type="tel"
                  inputMode="numeric"
                  value={contactPhoneInput}
                  onChange={(e) => {
                    setContactPhoneInput(e.target.value);
                    setContactError('');
                  }}
                  placeholder="0812... atau 62812..."
                  className="font-mono-code"
                />
              </div>
              {contactError ? (
                <p role="alert" className="text-body-sm font-medium text-destructive">
                  {contactError}
                </p>
              ) : null}
            </SheetBody>
            <SheetFooter className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={savingContact}
                onClick={() => setContactTarget(null)}
              >
                Batal
              </Button>
              <Button type="submit" variant="default" loading={savingContact}>
                Simpan Nomor
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    </section>
  );
}

export default TransactionsPage;
