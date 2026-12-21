import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Check,
  ClipboardCheck,
  Mic,
  Minus,
  Package,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { productService, supplierService } from '@/services/api';
import {
  OPNAME_REASONS,
  PRODUCT_CATEGORIES,
  SUPPLIER_SECTORS,
} from '@/data/mockData';
import { useJarvis } from '@/context/JarvisContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
import { HITLCard } from '@/components/global/HITLCard';
import {
  cn,
  formatDateTimeWIB,
  formatNumber,
  formatRupiah,
} from '@/lib/utils';

const CATALOG_FILTERS = ['Semua', 'Sembako', 'Minuman', 'Rokok', 'Stok Menipis'];

const EMPTY_PRODUCT_FORM = {
  name: '',
  variant: '',
  category: 'Sembako',
  alias: '',
  costPrice: '',
  sellPrice: '',
  stock: '',
  minStock: '10',
  sellUnit: 'pcs',
  purchaseUnit: 'dus',
  unitsPerPurchase: '24',
  supplierId: '',
};

const EMPTY_SUPPLIER_FORM = {
  name: '',
  phone: '',
  specialtyCategories: ['Sembako'],
  notes: '',
};

function getStockBadge(product) {
  if (product.stock <= 0) {
    return { variant: 'critical', label: 'Habis' };
  }
  if (product.stock <= product.minStock) {
    return { variant: 'warning', label: 'Menipis' };
  }
  return { variant: 'safe', label: 'Aman' };
}

function matchesCategoryFilter(product, filter) {
  if (filter === 'Semua') return true;
  if (filter === 'Stok Menipis') return product.stock <= product.minStock;
  if (filter === 'Minuman') {
    return product.category === 'Air Mineral' || product.category === 'Minuman Kemasan';
  }
  return product.category === filter;
}

function formatOpnameDiff(diff) {
  if (diff === 0) return '+0';
  if (diff > 0) return `+${formatNumber(diff)}`;
  return `-${formatNumber(Math.abs(diff))}`;
}

export function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isOnline, showToast, bumpDataVersion, dataVersion, startListening } = useJarvis();

  const tabParam = searchParams.get('tab');
  const activeTab =
    tabParam === 'supplier' || tabParam === 'suppliers'
      ? 'suppliers'
      : tabParam === 'opname'
        ? 'opname'
        : 'catalog';

  const handleTabChange = (nextTab) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'catalog') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', nextTab);
    }
    setSearchParams(nextParams, { replace: true });
  };

  const [products, setProducts] = React.useState([]);
  const [suppliers, setSuppliers] = React.useState([]);
  const [opnameHistory, setOpnameHistory] = React.useState([]);
  const [isLoading, setIsLoading] = React.useState(true);

  // Tab 1: Filter & Pencarian Katalog
  const searchParamValue = searchParams.get('search') || '';
  const [searchState, setSearchState] = React.useState({
    paramKey: searchParamValue,
    value: searchParamValue,
  });
  const searchQuery =
    searchState.paramKey === searchParamValue ? searchState.value : searchParamValue;
  const setSearchQuery = React.useCallback(
    (nextValue) => {
      setSearchState({ paramKey: searchParamValue, value: nextValue });
    },
    [searchParamValue],
  );
  const [catalogFilter, setCatalogFilter] = React.useState('Semua');

  // Form Tambah / Edit Produk + Deteksi Produk Mirip
  const [productSheetOpen, setProductSheetOpen] = React.useState(false);
  const [editingProduct, setEditingProduct] = React.useState(null);
  const [productForm, setProductForm] = React.useState(EMPTY_PRODUCT_FORM);
  const [productErrors, setProductErrors] = React.useState({});
  const [savingProduct, setSavingProduct] = React.useState(false);
  const [similarMatches, setSimilarMatches] = React.useState([]);
  const [ignoredSimilarName, setIgnoredSimilarName] = React.useState('');

  // Hapus Produk & Supplier (HITL Risiko Tinggi via HITLCard + PinModal6Digit)
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [deleteSupplierTarget, setDeleteSupplierTarget] = React.useState(null);

  // Tab 2: Supplier
  const [sectorFilter, setSectorFilter] = React.useState('Semua');
  const [supplierSheetOpen, setSupplierSheetOpen] = React.useState(false);
  const [editingSupplier, setEditingSupplier] = React.useState(null);
  const [supplierForm, setSupplierForm] = React.useState(EMPTY_SUPPLIER_FORM);
  const [supplierErrors, setSupplierErrors] = React.useState({});
  const [savingSupplier, setSavingSupplier] = React.useState(false);

  // Tab 3: Stok Opname Terpandu
  const [physicalCounts, setPhysicalCounts] = React.useState({});
  const [opnameConfirmOpen, setOpnameConfirmOpen] = React.useState(false);
  const [opnameReason, setOpnameReason] = React.useState('forgot_sale');
  const [recordAsSale, setRecordAsSale] = React.useState(true);
  const [submittingOpname, setSubmittingOpname] = React.useState(false);

  const [reloadTick, setReloadTick] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    Promise.all([
      productService.list(),
      supplierService.list(),
      productService.listOpnameSessions(),
    ])
      .then(([prodList, supList, opnList]) => {
        if (!active) return;
        const safeProds = Array.isArray(prodList) ? prodList : [];
        const safeSups = Array.isArray(supList) ? supList : [];
        setProducts(safeProds);
        setSuppliers(safeSups);
        setOpnameHistory(Array.isArray(opnList) ? opnList : []);
        setPhysicalCounts((prev) => {
          const next = {};
          for (const p of safeProds) {
            next[p.id] = prev[p.id] !== undefined ? prev[p.id] : p.stock;
          }
          return next;
        });
      })
      .catch(() => {
        if (active) showToast('Gagal memuat daftar produk dan supplier.', 'danger');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataVersion, reloadTick, showToast]);

  // Deteksi produk mirip saat mengetik nama produk baru
  React.useEffect(() => {
    if (!productSheetOpen || editingProduct) {
      return undefined;
    }
    const query = productForm.name.trim();
    if (query.length < 3 || query.toLowerCase() === ignoredSimilarName.toLowerCase()) {
      return undefined;
    }

    let active = true;
    const timer = setTimeout(() => {
      productService
        .checkSimilar(query)
        .then((matches) => {
          if (active) {
            setSimilarMatches(Array.isArray(matches) ? matches : []);
          }
        })
        .catch(() => {
          if (active) setSimilarMatches([]);
        });
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [editingProduct, ignoredSimilarName, productForm.name, productSheetOpen]);

  const supplierById = React.useMemo(() => {
    const map = new Map();
    for (const s of suppliers) map.set(s.id, s);
    return map;
  }, [suppliers]);

  const filteredProducts = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (!matchesCategoryFilter(p, catalogFilter)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.variant || '').toLowerCase().includes(q) ||
        (p.alias || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [catalogFilter, products, searchQuery]);

  const filteredSuppliers = React.useMemo(() => {
    if (sectorFilter === 'Semua') return suppliers;
    return suppliers.filter((s) =>
      (s.specialtyCategories || []).some(
        (cat) => cat.toLowerCase() === sectorFilter.toLowerCase(),
      ),
    );
  }, [sectorFilter, suppliers]);

  // Daftar item opname dengan selisih != 0
  const opnameDiscrepancies = React.useMemo(() => {
    return products
      .map((p) => {
        const physical =
          physicalCounts[p.id] !== undefined ? Number(physicalCounts[p.id]) : p.stock;
        return {
          product: p,
          systemStock: p.stock,
          physicalStock: physical,
          diff: physical - p.stock,
        };
      })
      .filter((row) => row.diff !== 0);
  }, [physicalCounts, products]);

  // Handlers Tab 1: Produk
  const openAddProduct = () => {
    setEditingProduct(null);
    setProductForm(EMPTY_PRODUCT_FORM);
    setProductErrors({});
    setSimilarMatches([]);
    setIgnoredSimilarName('');
    setProductSheetOpen(true);
  };

  const openEditProduct = (product) => {
    setEditingProduct(product);
    setProductForm({
      name: product.name || '',
      variant: product.variant || '',
      category: product.category || 'Sembako',
      alias: product.alias || '',
      costPrice: String(product.costPrice ?? ''),
      sellPrice: String(product.sellPrice ?? ''),
      stock: String(product.stock ?? 0),
      minStock: String(product.minStock ?? 5),
      sellUnit: product.sellUnit || 'pcs',
      purchaseUnit: product.purchaseUnit || 'dus',
      unitsPerPurchase: String(product.unitsPerPurchase ?? 1),
      supplierId: product.supplierId || '',
    });
    setProductErrors({});
    setSimilarMatches([]);
    setIgnoredSimilarName('');
    setProductSheetOpen(true);
  };

  const handleProductField = (key) => (event) => {
    const val = event.target.value;
    setProductForm((prev) => ({ ...prev, [key]: val }));
    setProductErrors((prev) => ({ ...prev, [key]: '' }));
    if (key === 'name' && val.trim().length < 3) {
      setSimilarMatches([]);
    }
  };

  const handleSaveProduct = async (event) => {
    event.preventDefault();
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }

    const nextErrors = {};
    if (!productForm.name.trim()) nextErrors.name = 'Nama produk wajib diisi.';
    if (!productForm.sellPrice || Number(productForm.sellPrice) <= 0) {
      nextErrors.sellPrice = 'Harga jual harus lebih dari Rp 0.';
    }
    if (productForm.costPrice !== '' && Number(productForm.costPrice) < 0) {
      nextErrors.costPrice = 'Harga modal tidak valid.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setProductErrors(nextErrors);
      return;
    }

    setSavingProduct(true);
    try {
      const payload = {
        name: productForm.name.trim(),
        variant: productForm.variant.trim(),
        category: productForm.category,
        alias: productForm.alias.trim(),
        costPrice: Number(productForm.costPrice) || 0,
        sellPrice: Number(productForm.sellPrice) || 0,
        minStock: Math.max(0, Number(productForm.minStock) || 5),
        sellUnit: productForm.sellUnit.trim() || 'pcs',
        purchaseUnit: productForm.purchaseUnit.trim() || 'dus',
        unitsPerPurchase: Math.max(1, Number(productForm.unitsPerPurchase) || 1),
        supplierId: productForm.supplierId || null,
      };

      if (editingProduct) {
        await productService.update(editingProduct.id, payload);
        showToast('Perubahan produk tersimpan.', 'success');
      } else {
        await productService.create({
          ...payload,
          stock: Math.max(0, Number(productForm.stock) || 0),
        });
        showToast('Produk baru berhasil ditambahkan.', 'success');
      }

      setProductSheetOpen(false);
      setReloadTick((t) => t + 1);
      bumpDataVersion();
    } catch (err) {
      showToast(err?.message || 'Gagal menyimpan produk.', 'danger');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleApproveDeleteProduct = async (_toolCallId, { pin }) => {
    if (!deleteTarget) return;
    await productService.remove(deleteTarget.id, { pin });
    showToast(`Produk ${deleteTarget.name} dihapus.`, 'success');
    setDeleteTarget(null);
    setReloadTick((t) => t + 1);
    bumpDataVersion();
  };

  const handleApproveDeleteSupplier = async (_toolCallId, { pin }) => {
    if (!deleteSupplierTarget) return;
    await supplierService.remove(deleteSupplierTarget.id, { pin });
    showToast(`Supplier ${deleteSupplierTarget.name} dihapus.`, 'success');
    setDeleteSupplierTarget(null);
    setReloadTick((t) => t + 1);
    bumpDataVersion();
  };

  // Handlers Tab 2: Supplier
  const openAddSupplier = () => {
    setEditingSupplier(null);
    setSupplierForm(EMPTY_SUPPLIER_FORM);
    setSupplierErrors({});
    setSupplierSheetOpen(true);
  };

  const openEditSupplier = (sup) => {
    setEditingSupplier(sup);
    setSupplierForm({
      name: sup.name || '',
      phone: sup.phone || '',
      specialtyCategories: Array.isArray(sup.specialtyCategories) ? sup.specialtyCategories : [],
      notes: sup.notes || '',
    });
    setSupplierErrors({});
    setSupplierSheetOpen(true);
  };

  const toggleSupplierSector = (sector) => {
    setSupplierForm((prev) => {
      const exists = prev.specialtyCategories.includes(sector);
      const next = exists
        ? prev.specialtyCategories.filter((s) => s !== sector)
        : [...prev.specialtyCategories, sector];
      return { ...prev, specialtyCategories: next };
    });
    setSupplierErrors((prev) => ({ ...prev, specialtyCategories: '' }));
  };

  const handleSaveSupplier = async (event) => {
    event.preventDefault();
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }

    const nextErrors = {};
    if (!supplierForm.name.trim()) nextErrors.name = 'Nama supplier wajib diisi.';
    if (!supplierForm.phone.trim()) nextErrors.phone = 'Nomor WhatsApp wajib diisi.';
    if (supplierForm.specialtyCategories.length === 0) {
      nextErrors.specialtyCategories = 'Pilih minimal satu sektor khusus.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setSupplierErrors(nextErrors);
      return;
    }

    setSavingSupplier(true);
    try {
      const payload = {
        name: supplierForm.name.trim(),
        phone: supplierForm.phone.trim(),
        specialtyCategories: supplierForm.specialtyCategories,
        notes: supplierForm.notes.trim(),
      };
      if (editingSupplier) {
        await supplierService.update(editingSupplier.id, payload);
        showToast('Perubahan supplier berhasil disimpan.', 'success');
      } else {
        await supplierService.create(payload);
        showToast('Supplier baru berhasil disimpan.', 'success');
      }
      setSupplierSheetOpen(false);
      setEditingSupplier(null);
      setSupplierForm(EMPTY_SUPPLIER_FORM);
      setReloadTick((t) => t + 1);
      bumpDataVersion();
    } catch (err) {
      setSupplierErrors({ submit: err?.message || 'Gagal menyimpan supplier.' });
    } finally {
      setSavingSupplier(false);
    }
  };

  // Handlers Tab 3: Stok Opname
  const adjustPhysicalCount = (productId, delta, fallbackStock) => {
    setPhysicalCounts((prev) => {
      const current = prev[productId] !== undefined ? Number(prev[productId]) : fallbackStock;
      return { ...prev, [productId]: Math.max(0, current + delta) };
    });
  };

  const setExactPhysicalCount = (productId, rawValue) => {
    const cleaned = rawValue.replace(/\D/g, '');
    setPhysicalCounts((prev) => ({
      ...prev,
      [productId]: cleaned === '' ? 0 : Number(cleaned),
    }));
  };

  const handleConfirmOpname = async () => {
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    if (opnameDiscrepancies.length === 0) {
      setOpnameConfirmOpen(false);
      return;
    }

    setSubmittingOpname(true);
    try {
      const reasonMeta = OPNAME_REASONS.find((r) => r.value === opnameReason);
      const reasonLabel = reasonMeta?.label || opnameReason;
      const reasonText =
        opnameReason === 'forgot_sale' && recordAsSale
          ? `${reasonLabel} (catat selisih jual)`
          : reasonLabel;

      const payloadItems = opnameDiscrepancies.map((row) => ({
        productId: row.product.id,
        physicalStock: row.physicalStock,
        reason: reasonText,
      }));

      await productService.submitStockOpname({ items: payloadItems, source: 'manual' });
      showToast(
        `Stok opname selesai. ${opnameDiscrepancies.length} produk diperbarui.`,
        'success',
      );
      setOpnameConfirmOpen(false);
      setPhysicalCounts({});
      setReloadTick((t) => t + 1);
      bumpDataVersion();
    } catch (err) {
      showToast(err?.message || 'Gagal menyimpan hasil stok opname.', 'danger');
    } finally {
      setSubmittingOpname(false);
    }
  };

  const activeSimilarMatches =
    !editingProduct &&
    productForm.name.trim().length >= 3 &&
    productForm.name.trim().toLowerCase() !== ignoredSimilarName.toLowerCase()
      ? similarMatches
      : [];

  return (
    <section className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-title text-foreground">Produk, Supplier &amp; Stok Opname</h1>
        <p className="text-body-sm text-muted-foreground">
          Kelola katalog barang, daftar supplier sektor khusus, dan cek stok fisik rak warung.
        </p>
      </header>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="rounded-md border border-border">
          <TabsTrigger value="catalog">Katalog Produk</TabsTrigger>
          <TabsTrigger value="suppliers">Supplier</TabsTrigger>
          <TabsTrigger value="opname">Stok Opname</TabsTrigger>
        </TabsList>

        {/* ================= TAB 1: KATALOG PRODUK ================= */}
        <TabsContent value="catalog" className="mt-4 space-y-4">
          {/* Pencarian + Tambah Manual / Via Suara */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, panggilan, atau varian"
                aria-label="Cari produk"
                className="pl-11"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
              <Button
                type="button"
                variant="default"
                disabled={!isOnline}
                onClick={openAddProduct}
                className="w-full sm:w-auto"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
                <span>Tambah Manual</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={!isOnline}
                onClick={() =>
                  startListening({
                    hint: 'Sebutkan nama produk, harga modal, harga jual, dan stok awal',
                  })
                }
                className="w-full sm:w-auto"
              >
                <Mic className="h-5 w-5" aria-hidden="true" />
                <span>Via Suara</span>
              </Button>
            </div>
          </div>

          {/* Filter Chip Kategori */}
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {CATALOG_FILTERS.map((chip) => {
              const selected = catalogFilter === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setCatalogFilter(chip)}
                  className={cn(
                    'inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-label transition-all duration-150 ease-out active:scale-[0.98]',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'bg-brand-soft text-brand-soft-foreground font-semibold'
                      : 'border border-border bg-card text-foreground hover:bg-muted',
                  )}
                >
                  {selected ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                  <span>{chip}</span>
                </button>
              );
            })}
          </div>

          {/* Daftar Produk */}
          {isLoading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:gap-4 xl:grid-cols-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Card key={i} className="space-y-3 p-4">
                  <div className="h-4 w-40 rounded-xs bg-muted animate-skeleton" />
                  <div className="h-3 w-56 rounded-xs bg-muted animate-skeleton" />
                  <div className="h-10 w-full rounded-md bg-muted animate-skeleton" />
                </Card>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Package className="h-7 w-7" aria-hidden="true" />
              </span>
              <p className="max-w-sm text-body text-foreground">
                Tidak ada produk yang cocok dengan pencarian atau filter ini.
              </p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setSearchQuery('');
                  setCatalogFilter('Semua');
                }}
              >
                Tampilkan Semua Produk
              </Button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:gap-4 xl:grid-cols-3">
              {filteredProducts.map((product) => {
                const stockBadge = getStockBadge(product);
                const supplier = supplierById.get(product.supplierId);
                const profitPerUnit = Math.max(0, product.sellPrice - product.costPrice);

                return (
                  <Card key={product.id} className="flex flex-col justify-between gap-3 p-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-card text-foreground">{product.name}</h2>
                            {product.variant ? (
                              <Badge variant="neutral">{product.variant}</Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-caption text-muted-foreground">
                            {product.category}
                            {product.sku ? (
                              <>
                                {' · '}
                                <span className="font-mono-code">{product.sku}</span>
                              </>
                            ) : null}
                          </p>
                        </div>
                        <Badge variant={stockBadge.variant}>{stockBadge.label}</Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-sm bg-muted p-3 text-body-sm">
                        <div>
                          <p className="text-caption text-muted-foreground">Harga jual</p>
                          <p className="font-bold text-foreground tabular-nums">
                            {formatRupiah(product.sellPrice)}/{product.sellUnit}
                          </p>
                          <p className="text-caption text-muted-foreground tabular-nums">
                            Modal {formatRupiah(product.costPrice)} · Laba{' '}
                            {formatRupiah(profitPerUnit)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-caption text-muted-foreground">Sisa stok</p>
                          <p className="font-bold text-foreground tabular-nums">
                            {formatNumber(product.stock)} {product.sellUnit}
                          </p>
                          <p className="text-caption text-muted-foreground tabular-nums">
                            Batas aman {formatNumber(product.minStock)} {product.sellUnit}
                          </p>
                        </div>
                      </div>

                      {supplier ? (
                        <p className="text-caption text-muted-foreground">
                          Supplier: <span className="font-semibold text-foreground">{supplier.name}</span>
                        </p>
                      ) : (
                        <p className="text-caption text-muted-foreground">
                          Supplier belum ditentukan
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={!isOnline}
                        onClick={() => openEditProduct(product)}
                        className="w-full"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={!isOnline}
                        onClick={() => setDeleteTarget(product)}
                        className="w-full"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Hapus
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* ================= TAB 2: SUPPLIER SEKTOR KHUSUS ================= */}
        <TabsContent value="suppliers" className="mt-4 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {['Semua', ...SUPPLIER_SECTORS.slice(0, 5)].map((sector) => {
                const selected = sectorFilter === sector;
                return (
                  <button
                    key={sector}
                    type="button"
                    onClick={() => setSectorFilter(sector)}
                    className={cn(
                      'inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-label transition-all duration-150 ease-out active:scale-[0.98]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'bg-brand-soft text-brand-soft-foreground font-semibold'
                        : 'border border-border bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    {selected ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                    <span>{sector}</span>
                  </button>
                );
              })}
            </div>

            <Button
              type="button"
              variant="default"
              disabled={!isOnline}
              onClick={openAddSupplier}
              className="w-full shrink-0 sm:w-auto"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              Tambah Supplier
            </Button>
          </div>

          {filteredSuppliers.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Truck className="h-7 w-7" aria-hidden="true" />
              </span>
              <p className="text-body text-foreground">Belum ada supplier pada sektor ini.</p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSectorFilter('Semua')}
              >
                Tampilkan Semua Supplier
              </Button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:gap-4 xl:grid-cols-3">
              {filteredSuppliers.map((sup) => (
                <Card key={sup.id} className="flex flex-col gap-3 p-4">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-card text-foreground">{sup.name}</h2>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(sup.specialtyCategories || []).map((cat) => (
                        <span
                          key={cat}
                          className="inline-flex min-h-[22px] items-center rounded-full bg-muted px-2.5 py-0.5 text-caption font-semibold text-foreground"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>

                    <p className="flex items-center gap-1.5 text-body-sm text-muted-foreground">
                      <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="font-mono-code text-foreground">{sup.phone}</span>
                    </p>

                    {sup.notes ? (
                      <p className="text-body-sm text-muted-foreground">{sup.notes}</p>
                    ) : null}
                  </div>

                  {/* Daftar Harga Referensi Dinamis */}
                  <div className="space-y-2 border-t border-border pt-3">
                    <p className="text-caption font-semibold text-muted-foreground">
                      Harga Referensi Kulakan Terakhir
                    </p>
                    {Array.isArray(sup.lastKnownPrices) && sup.lastKnownPrices.length > 0 ? (
                      <div className="divide-y divide-border rounded-sm border border-border">
                        {sup.lastKnownPrices.map((lp) => (
                          <div
                            key={`${sup.id}-${lp.productId}`}
                            className="flex flex-col gap-0.5 bg-card px-3 py-2 text-body-sm sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">
                                {lp.productName}
                              </p>
                              <p className="font-mono-code text-caption text-muted-foreground">
                                Diperbarui {formatDateTimeWIB(lp.updatedAt)}
                              </p>
                            </div>
                            <div className="sm:text-right">
                              <p className="font-semibold text-foreground tabular-nums">
                                {formatRupiah(lp.pricePerPurchaseUnit)}/{lp.purchaseUnit}
                              </p>
                              <p className="text-caption text-muted-foreground tabular-nums">
                                {formatRupiah(lp.pricePerSellUnit)}/{lp.sellUnit}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-sm bg-muted p-3 text-body-sm text-muted-foreground">
                        Belum ada riwayat harga kulakan dari supplier ini.
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={!isOnline}
                      onClick={() => openEditSupplier(sup)}
                      className="w-full"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={!isOnline}
                      onClick={() => setDeleteSupplierTarget(sup)}
                      className="w-full"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Hapus
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ================= TAB 3: STOK OPNAME TERPANDU ================= */}
        <TabsContent value="opname" className="mt-4 space-y-4">
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-foreground" aria-hidden="true" />
                <h2 className="text-card text-foreground">Hitung Stok Fisik Rak Warung</h2>
              </div>
              <p className="text-body-sm text-muted-foreground tabular-nums">
                {opnameDiscrepancies.length > 0
                  ? `${opnameDiscrepancies.length} produk memiliki selisih dari catatan sistem.`
                  : 'Sesuaikan jumlah fisik dengan tombol minus atau plus di bawah.'}
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:shrink-0">
              <Button
                type="button"
                variant="secondary"
                disabled={!isOnline}
                onClick={() =>
                  startListening({
                    hint: 'Sebutkan kategori atau nama barang dan jumlah fisik rak',
                  })
                }
                className="w-full sm:w-auto"
              >
                <Mic className="h-5 w-5" aria-hidden="true" />
                <span>Pandu Suara</span>
              </Button>
              <Button
                type="button"
                variant="brand"
                disabled={!isOnline || opnameDiscrepancies.length === 0}
                onClick={() => setOpnameConfirmOpen(true)}
                className="w-full tabular-nums sm:w-auto"
              >
                Simpan Opname ({opnameDiscrepancies.length})
              </Button>
            </div>
          </Card>

          <Card className="divide-y divide-border overflow-hidden">
            {products.map((product) => {
              const physical =
                physicalCounts[product.id] !== undefined
                  ? Number(physicalCounts[product.id])
                  : product.stock;
              const diff = physical - product.stock;

              return (
                <div
                  key={product.id}
                  className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-foreground">{product.name}</p>
                      <Badge
                        variant={
                          diff < 0 ? 'critical' : diff > 0 ? 'safe' : 'neutral'
                        }
                        className="tabular-nums"
                      >
                        Selisih {formatOpnameDiff(diff)}
                      </Badge>
                    </div>
                    <p className="text-body-sm text-muted-foreground tabular-nums">
                      Sistem: {formatNumber(product.stock)} {product.sellUnit}
                    </p>
                  </div>

                  {/* Stepper 48x48px ramah jempol */}
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <span className="text-caption font-semibold text-muted-foreground sm:hidden">
                      Stok fisik ({product.sellUnit})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => adjustPhysicalCount(product.id, -1, product.stock)}
                        aria-label={`Kurangi stok fisik ${product.name}`}
                        className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-border bg-secondary text-foreground transition-all duration-150 ease-out hover:bg-secondary-hover active:scale-[0.98]"
                      >
                        <Minus className="h-5 w-5" aria-hidden="true" />
                      </button>

                      <input
                        type="text"
                        inputMode="numeric"
                        value={String(physical)}
                        onChange={(e) => setExactPhysicalCount(product.id, e.target.value)}
                        aria-label={`Jumlah fisik ${product.name}`}
                        className="h-12 w-16 rounded-md border border-border bg-card px-2 text-center text-body font-semibold text-foreground tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />

                      <button
                        type="button"
                        onClick={() => adjustPhysicalCount(product.id, 1, product.stock)}
                        aria-label={`Tambah stok fisik ${product.name}`}
                        className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-border bg-secondary text-foreground transition-all duration-150 ease-out hover:bg-secondary-hover active:scale-[0.98]"
                      >
                        <Plus className="h-5 w-5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </Card>

          {opnameDiscrepancies.length > 0 ? (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="brand"
                disabled={!isOnline}
                onClick={() => setOpnameConfirmOpen(true)}
                className="w-full tabular-nums sm:w-auto"
              >
                Simpan Hasil Opname ({opnameDiscrepancies.length})
              </Button>
            </div>
          ) : null}

          {opnameHistory.length > 0 ? (
            <Card className="space-y-2.5 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-card text-foreground">Riwayat Stok Opname</h3>
                <Badge variant="neutral" className="tabular-nums">
                  {opnameHistory.length} sesi
                </Badge>
              </div>
              <div className="divide-y divide-border">
                {opnameHistory.slice(0, 5).map((sess) => (
                  <div
                    key={sess.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-body-sm first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">{sess.category || 'Semua'}</p>
                      <p className="font-mono-code text-caption text-muted-foreground">
                        {formatDateTimeWIB(sess.submittedAt || sess.startedAt)}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <Badge variant={sess.discrepancyCount > 0 ? 'warning' : 'safe'}>
                        {sess.discrepancyCount || 0} selisih ({formatOpnameDiff(sess.totalDiff || 0)})
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </TabsContent>
      </Tabs>

      {/* ================= SHEET FORM TAMBAH / EDIT PRODUK ================= */}
      <Sheet open={productSheetOpen} onOpenChange={setProductSheetOpen}>
        <SheetContent
          side="responsive"
          desktopWidth="md:w-[480px]"
          ariaLabel={editingProduct ? 'Edit produk' : 'Tambah produk baru'}
        >
          <SheetHeader>
            <SheetTitle>{editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}</SheetTitle>
            <SheetDescription>
              {editingProduct
                ? 'Perbarui harga, varian, atau supplier produk.'
                : 'Masukkan detail barang yang dijual di warung.'}
            </SheetDescription>
          </SheetHeader>

          <form
            id="product-form"
            onSubmit={handleSaveProduct}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <SheetBody className="space-y-4">
              {/* Nama Produk */}
              <div className="space-y-2">
                <Label htmlFor="prod-name">Nama Produk</Label>
                <Input
                  id="prod-name"
                  value={productForm.name}
                  onChange={handleProductField('name')}
                  placeholder="Contoh: Aqua 600ml"
                  error={Boolean(productErrors.name)}
                />
                {productErrors.name ? (
                  <p role="alert" className="text-body-sm text-destructive">
                    {productErrors.name}
                  </p>
                ) : null}
              </div>

              {/* Banner Deteksi Produk Mirip */}
              {activeSimilarMatches.length > 0 ? (
                <div className="space-y-2.5 rounded-xl border border-border bg-card p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="warning">Produk Mirip Ditemukan</Badge>
                  </div>
                  <p className="text-body-sm text-foreground tabular-nums">
                    Sudah ada <span className="font-semibold">{activeSimilarMatches[0].name}</span>{' '}
                    (sisa {formatNumber(activeSimilarMatches[0].stock)}{' '}
                    {activeSimilarMatches[0].sellUnit}, jual{' '}
                    {formatRupiah(activeSimilarMatches[0].sellPrice)}). Mau pakai produk yang sudah
                    ada?
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      onClick={() => openEditProduct(activeSimilarMatches[0])}
                    >
                      Pakai Produk Eksisting
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setIgnoredSimilarName(productForm.name.trim());
                        setSimilarMatches([]);
                      }}
                    >
                      Tetap Buat Baru
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* Varian & Kategori */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="prod-variant">Varian / Ukuran</Label>
                  <Input
                    id="prod-variant"
                    value={productForm.variant}
                    onChange={handleProductField('variant')}
                    placeholder="Contoh: 600ml, 500g"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prod-category">Kategori</Label>
                  <select
                    id="prod-category"
                    value={productForm.category}
                    onChange={handleProductField('category')}
                    className="flex min-h-12 w-full rounded-md border border-border bg-card px-3 py-2 text-body text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Alias */}
              <div className="space-y-2">
                <Label htmlFor="prod-alias">Nama Panggilan Sehari-hari (opsional)</Label>
                <Input
                  id="prod-alias"
                  value={productForm.alias}
                  onChange={handleProductField('alias')}
                  placeholder="Contoh: aqua tanggung, air mineral"
                />
              </div>

              {/* Harga Modal & Jual */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="prod-cost">Harga Modal (Rp)</Label>
                  <Input
                    id="prod-cost"
                    type="number"
                    inputMode="numeric"
                    value={productForm.costPrice}
                    onChange={handleProductField('costPrice')}
                    placeholder="2000"
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prod-sell">Harga Jual (Rp)</Label>
                  <Input
                    id="prod-sell"
                    type="number"
                    inputMode="numeric"
                    value={productForm.sellPrice}
                    onChange={handleProductField('sellPrice')}
                    placeholder="3000"
                    error={Boolean(productErrors.sellPrice)}
                    className="tabular-nums"
                  />
                  {productErrors.sellPrice ? (
                    <p role="alert" className="text-caption text-destructive">
                      {productErrors.sellPrice}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Stok & Batas Aman */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="prod-stock">
                    {editingProduct ? 'Stok Saat Ini' : 'Stok Awal'}
                  </Label>
                  <Input
                    id="prod-stock"
                    type="number"
                    inputMode="numeric"
                    value={productForm.stock}
                    onChange={handleProductField('stock')}
                    disabled={Boolean(editingProduct)}
                    className={cn('tabular-nums', editingProduct && 'bg-muted')}
                  />
                  {editingProduct ? (
                    <p className="text-caption text-muted-foreground">
                      Ubah stok fisik lewat tab Stok Opname.
                    </p>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prod-min-stock">Batas Stok Menipis</Label>
                  <Input
                    id="prod-min-stock"
                    type="number"
                    inputMode="numeric"
                    value={productForm.minStock}
                    onChange={handleProductField('minStock')}
                    className="tabular-nums"
                  />
                </div>
              </div>

              {/* Satuan Jual & Kulakan */}
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-2">
                  <Label htmlFor="prod-sell-unit">Satuan Jual</Label>
                  <Input
                    id="prod-sell-unit"
                    value={productForm.sellUnit}
                    onChange={handleProductField('sellUnit')}
                    placeholder="botol"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prod-buy-unit">Satuan Beli</Label>
                  <Input
                    id="prod-buy-unit"
                    value={productForm.purchaseUnit}
                    onChange={handleProductField('purchaseUnit')}
                    placeholder="dus"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prod-units-per">Isi / Beli</Label>
                  <Input
                    id="prod-units-per"
                    type="number"
                    inputMode="numeric"
                    value={productForm.unitsPerPurchase}
                    onChange={handleProductField('unitsPerPurchase')}
                    className="tabular-nums"
                  />
                </div>
              </div>

              {/* Supplier */}
              <div className="space-y-2">
                <Label htmlFor="prod-supplier">Supplier Utama</Label>
                <select
                  id="prod-supplier"
                  value={productForm.supplierId}
                  onChange={handleProductField('supplierId')}
                  className="flex min-h-12 w-full rounded-md border border-border bg-card px-3 py-2 text-body text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Belum dipilih</option>
                  {suppliers.map((sup) => {
                    const matchesSector = (sup.specialtyCategories || []).includes(
                      productForm.category,
                    );
                    return (
                      <option key={sup.id} value={sup.id}>
                        {sup.name}
                        {matchesSector ? ' (Sesuai Sektor)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </SheetBody>

            <SheetFooter className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={savingProduct}
                onClick={() => setProductSheetOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" form="product-form" variant="default" loading={savingProduct}>
                Simpan Produk
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* ================= HITL KONFIRMASI HAPUS PRODUK (RISIKO TINGGI + PIN) ================= */}
      <Sheet
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => (!open ? setDeleteTarget(null) : undefined)}
      >
        <SheetContent side="responsive" desktopWidth="md:w-[440px]" ariaLabel="Konfirmasi hapus produk">
          <SheetHeader>
            <SheetTitle>Persetujuan Hapus Produk</SheetTitle>
            <SheetDescription>
              Tindakan ini berisiko tinggi dan memerlukan verifikasi PIN 6 digit.
            </SheetDescription>
          </SheetHeader>
          <SheetBody>
            {deleteTarget ? (
              <HITLCard
                card={{
                  toolCallId: `delete-product-${deleteTarget.id}`,
                  toolName: 'deleteProduct',
                  riskLevel: 'high',
                  status: 'pending',
                  destructive: true,
                  allowEdit: false,
                  primaryLabel: 'Hapus Permanen',
                  title: `Hapus produk ${deleteTarget.name}`,
                  description:
                    'Produk akan dinonaktifkan dari katalog aktif dan tidak muncul di pencatatan baru.',
                  reasoning: `Riwayat transaksi lama tetap tersimpan aman. Sisa stok tercatat saat ini ${formatNumber(deleteTarget.stock)} ${deleteTarget.sellUnit}.`,
                  args: {
                    productId: deleteTarget.id,
                    productName: deleteTarget.name,
                    impacts: [
                      `SKU ${deleteTarget.sku || '-'} disembunyikan dari katalog`,
                      'Ditolak otomatis jika produk masih ada di PO menunggu barang',
                    ],
                  },
                }}
                onApprove={handleApproveDeleteProduct}
                onReject={() => setDeleteTarget(null)}
                disabled={!isOnline}
              />
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>

      {/* ================= HITL KONFIRMASI HAPUS SUPPLIER (RISIKO TINGGI + PIN) ================= */}
      <Sheet
        open={Boolean(deleteSupplierTarget)}
        onOpenChange={(open) => (!open ? setDeleteSupplierTarget(null) : undefined)}
      >
        <SheetContent
          side="responsive"
          desktopWidth="md:w-[440px]"
          ariaLabel="Konfirmasi hapus supplier"
        >
          <SheetHeader>
            <SheetTitle>Persetujuan Hapus Supplier</SheetTitle>
            <SheetDescription>
              Tindakan ini berisiko tinggi dan memerlukan verifikasi PIN 6 digit.
            </SheetDescription>
          </SheetHeader>
          <SheetBody>
            {deleteSupplierTarget ? (
              <HITLCard
                card={{
                  toolCallId: `delete-supplier-${deleteSupplierTarget.id}`,
                  toolName: 'deleteSupplier',
                  riskLevel: 'high',
                  status: 'pending',
                  destructive: true,
                  allowEdit: false,
                  primaryLabel: 'Hapus Permanen',
                  title: `Hapus supplier ${deleteSupplierTarget.name}`,
                  description:
                    'Supplier dinonaktifkan dari daftar rekomendasi restock. Riwayat PO lama tetap terjaga.',
                  reasoning: `Sektor khusus: ${(deleteSupplierTarget.specialtyCategories || []).join(', ') || '-'}.`,
                  args: {
                    supplierId: deleteSupplierTarget.id,
                    supplierName: deleteSupplierTarget.name,
                    supplierPhone: deleteSupplierTarget.phone,
                  },
                }}
                onApprove={handleApproveDeleteSupplier}
                onReject={() => setDeleteSupplierTarget(null)}
                disabled={!isOnline}
              />
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>

      {/* ================= SHEET FORM TAMBAH / EDIT SUPPLIER ================= */}
      <Sheet
        open={supplierSheetOpen}
        onOpenChange={(open) => {
          setSupplierSheetOpen(open);
          if (!open) setEditingSupplier(null);
        }}
      >
        <SheetContent
          side="responsive"
          desktopWidth="md:w-[460px]"
          ariaLabel={editingSupplier ? 'Edit supplier' : 'Tambah supplier'}
        >
          <SheetHeader>
            <SheetTitle>{editingSupplier ? 'Edit Supplier' : 'Tambah Supplier Baru'}</SheetTitle>
            <SheetDescription>
              Tentukan sektor khusus agar Notara dapat mencocokkan pesanan restock otomatis.
            </SheetDescription>
          </SheetHeader>

          <form
            id="supplier-form"
            onSubmit={handleSaveSupplier}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <SheetBody className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="sup-name">Nama Supplier / Agen</Label>
                <Input
                  id="sup-name"
                  value={supplierForm.name}
                  onChange={(e) => {
                    setSupplierForm((prev) => ({ ...prev, name: e.target.value }));
                    setSupplierErrors((prev) => ({ ...prev, name: '' }));
                  }}
                  placeholder="Contoh: Agen Tirta Jaya"
                  error={Boolean(supplierErrors.name)}
                />
                {supplierErrors.name ? (
                  <p role="alert" className="text-body-sm text-destructive">
                    {supplierErrors.name}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="sup-phone">Nomor WhatsApp</Label>
                <Input
                  id="sup-phone"
                  type="tel"
                  inputMode="numeric"
                  value={supplierForm.phone}
                  onChange={(e) => {
                    setSupplierForm((prev) => ({ ...prev, phone: e.target.value }));
                    setSupplierErrors((prev) => ({ ...prev, phone: '' }));
                  }}
                  placeholder="0812... atau 62812..."
                  error={Boolean(supplierErrors.phone)}
                  className="font-mono-code"
                />
                {supplierErrors.phone ? (
                  <p role="alert" className="text-body-sm text-destructive">
                    {supplierErrors.phone}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label>Tag Sektor Khusus</Label>
                <div className="flex flex-wrap gap-2">
                  {SUPPLIER_SECTORS.map((sector) => {
                    const selected = supplierForm.specialtyCategories.includes(sector);
                    return (
                      <button
                        key={sector}
                        type="button"
                        onClick={() => toggleSupplierSector(sector)}
                        className={cn(
                          'inline-flex min-h-12 items-center gap-1.5 rounded-full px-3.5 py-2 text-label transition-all duration-150 ease-out active:scale-[0.98]',
                          selected
                            ? 'bg-brand-soft text-brand-soft-foreground font-semibold'
                            : 'border border-border bg-card text-foreground hover:bg-muted',
                        )}
                      >
                        {selected ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                        <span>{sector}</span>
                      </button>
                    );
                  })}
                </div>
                {supplierErrors.specialtyCategories ? (
                  <p role="alert" className="text-body-sm text-destructive">
                    {supplierErrors.specialtyCategories}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="sup-notes">Catatan (opsional)</Label>
                <Textarea
                  id="sup-notes"
                  value={supplierForm.notes}
                  onChange={(e) =>
                    setSupplierForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Jadwal kirim, minimal order, atau metode bayar"
                />
              </div>

              {supplierErrors.submit ? (
                <p role="alert" className="text-body-sm font-medium text-destructive">
                  {supplierErrors.submit}
                </p>
              ) : null}
            </SheetBody>

            <SheetFooter className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={savingSupplier}
                onClick={() => setSupplierSheetOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" form="supplier-form" variant="default" loading={savingSupplier}>
                Simpan Supplier
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* ================= SHEET KONFIRMASI OPNAME (HITL RISIKO SEDANG) ================= */}
      <Sheet open={opnameConfirmOpen} onOpenChange={setOpnameConfirmOpen}>
        <SheetContent
          side="responsive"
          desktopWidth="md:w-[480px]"
          ariaLabel="Konfirmasi hasil stok opname"
        >
          <SheetHeader>
            <div className="mb-1">
              <Badge variant="medium">Risiko Sedang</Badge>
            </div>
            <SheetTitle>Konfirmasi Penyesuaian Stok</SheetTitle>
            <SheetDescription>
              Periksa perbandingan stok sistem dan hasil hitung fisik sebelum menyimpan.
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="space-y-4">
            <div className="overflow-x-auto rounded-sm border border-border">
              <table className="w-full min-w-[280px] border-collapse text-body-sm">
                <thead>
                  <tr className="bg-muted text-left text-caption font-semibold text-muted-foreground">
                    <th className="px-3 py-2">Produk</th>
                    <th className="px-3 py-2 text-right">Sistem</th>
                    <th className="px-3 py-2 text-right">Fisik</th>
                    <th className="px-3 py-2 text-right">Selisih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-card">
                  {opnameDiscrepancies.map((row) => (
                    <tr key={row.product.id}>
                      <td className="px-3 py-2 font-medium text-foreground">{row.product.name}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">
                        {formatNumber(row.systemStock)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-foreground tabular-nums">
                        {formatNumber(row.physicalStock)}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2 text-right font-semibold tabular-nums',
                          row.diff < 0 ? 'text-status-critical-fg' : 'text-status-safe-fg',
                        )}
                      >
                        {formatOpnameDiff(row.diff)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2">
              <Label htmlFor="opname-reason">Penyebab Selisih</Label>
              <select
                id="opname-reason"
                value={opnameReason}
                onChange={(e) => setOpnameReason(e.target.value)}
                className="flex min-h-12 w-full rounded-md border border-border bg-card px-3 py-2 text-body text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {OPNAME_REASONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {opnameReason === 'forgot_sale' ? (
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-body-sm text-foreground">
                <input
                  type="checkbox"
                  checked={recordAsSale}
                  onChange={(e) => setRecordAsSale(e.target.checked)}
                  className="h-5 w-5 rounded-xs accent-primary"
                />
                <span>Catat selisih berkurang sebagai penjualan tunai hari ini</span>
              </label>
            ) : null}
          </SheetBody>

          <SheetFooter className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={submittingOpname}
              onClick={() => setOpnameConfirmOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="default"
              loading={submittingOpname}
              onClick={handleConfirmOpname}
            >
              Setujui
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </section>
  );
}

export default ProductsPage;
