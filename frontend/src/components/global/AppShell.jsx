import * as React from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChartColumn,
  Check,
  ChevronRight,
  CircleAlert,
  History,
  House,
  LayoutGrid,
  Package,
  ReceiptText,
  Settings,
  Store,
  Truck,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { dashboardService } from '@/services/api';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { JarvisMicButton } from '@/components/global/JarvisMicButton';
import { JarvisVoiceDrawer } from '@/components/global/JarvisVoiceDrawer';
import { cn } from '@/lib/utils';

const ALL_NAV_ITEMS = [
  { to: '/', label: 'Beranda', icon: House, end: true },
  { to: '/transaksi', label: 'Transaksi', icon: ReceiptText, badgeKey: 'kasbon' },
  { to: '/produk', label: 'Produk', icon: Package },
  { to: '/restock', label: 'Restock & PO', icon: Truck, badgeKey: 'restock' },
  { to: '/laporan', label: 'Laporan & Analitik', icon: ChartColumn },
  { to: '/riwayat-agen', label: 'Riwayat Aktivitas Agen', icon: History },
  { to: '/pengaturan', label: 'Pengaturan Toko', icon: Store },
];

const MORE_MENU_CARDS = [
  {
    to: '/restock',
    label: 'Restock & PO',
    description: 'Pantau stok menipis dan pesanan supplier',
    icon: Truck,
    badgeKey: 'restock',
  },
  {
    to: '/laporan',
    label: 'Laporan & Analitik',
    description: 'Omzet, modal, untung, dan produk terlaris',
    icon: ChartColumn,
  },
  {
    to: '/riwayat-agen',
    label: 'Riwayat Aktivitas Agen',
    description: 'Catatan persetujuan dan tindakan Jarvis',
    icon: History,
  },
  {
    to: '/pengaturan',
    label: 'Pengaturan Toko',
    description: 'Profil warung, PIN keamanan, dan WhatsApp',
    icon: Store,
  },
];

const MORE_PATHS = new Set(['/restock', '/laporan', '/riwayat-agen', '/pengaturan']);

/**
 * AppShell Global Responsif (DESIGN.md §5.1 & §5.2):
 * - Mobile (< 768px): Sticky Top App Bar 56px + Content (px-4 pb-24) + Fixed 5-Slot Bottom Nav
 *   dengan Elevated Mic FAB 56x56px (-mt-4) + Bottom Sheet Menu Lainnya
 * - Desktop (>= 768px): Fixed Left Sidebar 256px (7 menu sejajar) + Floating Mic FAB 56x56px
 * - Memasang Global Toast, Offline Guard Banner, dan JarvisVoiceDrawer
 */
export function AppShell({ children }) {
  const { store, isDemo } = useAuth();
  const { isOnline, toast, dismissToast, openDrawer, dataVersion } = useJarvis();
  const location = useLocation();
  const navigate = useNavigate();

  const [moreSheetOpen, setMoreSheetOpen] = React.useState(false);
  const [restockAlertCount, setRestockAlertCount] = React.useState(0);
  const [kasbonAlertCount, setKasbonAlertCount] = React.useState(0);

  const storeName = store?.name || 'Warung Berkah Jaya';
  const isMoreRouteActive = MORE_PATHS.has(location.pathname);

  // Sinkronkan jumlah peringatan restock & kasbon jatuh tempo untuk indikator navigasi
  React.useEffect(() => {
    let active = true;
    dashboardService
      .getProactiveNotifications()
      .then((res) => {
        if (!active || !res) return;
        const alerts = Array.isArray(res.alerts) ? res.alerts : [];
        setRestockAlertCount(alerts.filter((a) => a.type === 'low_stock').length);
        setKasbonAlertCount(alerts.filter((a) => a.type === 'kasbon').length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [dataVersion]);

  const handleNavigateFromMore = (targetPath) => {
    setMoreSheetOpen(false);
    navigate(targetPath);
  };

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* Desktop Sidebar Kiri (256px, >= 768px) */}
      <aside className="fixed inset-y-0 left-0 z-10 hidden w-64 flex-col border-r border-border bg-card md:flex">
        <div className="flex flex-col gap-2 border-b border-border px-4 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary font-mono-code text-body-sm font-semibold text-primary-foreground">
              W
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-card text-foreground">{storeName}</p>
              <p className="truncate text-caption text-muted-foreground">Warung Jarvis</p>
            </div>
          </div>
          {isDemo ? (
            <div>
              <Badge variant="selected">Mode Demo</Badge>
            </div>
          ) : null}
        </div>

        <nav aria-label="Navigasi utama" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {ALL_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badgeCount =
              item.badgeKey === 'restock'
                ? restockAlertCount
                : item.badgeKey === 'kasbon'
                  ? kasbonAlertCount
                  : 0;

            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-11 items-center justify-between gap-2 rounded-md px-3 py-2 text-label transition-colors duration-150',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isActive
                      ? 'bg-brand-soft text-brand-soft-foreground font-semibold'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex min-w-0 items-center gap-3">
                      <Icon
                        className={cn(
                          'h-5 w-5 shrink-0',
                          isActive ? 'text-brand' : 'text-muted-foreground',
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {badgeCount > 0 ? (
                      <Badge
                        variant={item.badgeKey === 'kasbon' ? 'critical' : 'warning'}
                        className="tabular-nums"
                      >
                        {badgeCount}
                      </Badge>
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </aside>

      {/* Wrapper Area Utama */}
      <div className="flex min-h-dvh flex-col md:pl-64">
        {/* Top App Bar Mobile (< 768px, sticky top, 56px) */}
        <header className="sticky top-0 z-10 flex min-h-14 items-center justify-between gap-2 border-b border-border bg-card px-4 pt-safe md:hidden">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate text-card font-semibold text-foreground">{storeName}</span>
            {isDemo ? (
              <Badge variant="selected" className="shrink-0">
                Mode Demo
              </Badge>
            ) : null}
          </div>

          <Link
            to="/pengaturan"
            aria-label="Buka Pengaturan Toko"
            className="-mr-2 inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Settings className="h-6 w-6" aria-hidden="true" />
          </Link>
        </header>

        {/* Offline Banner Global */}
        {!isOnline ? (
          <div
            role="status"
            className="sticky top-14 z-40 flex min-h-10 items-center gap-2 border-b border-border bg-card px-4 py-2 text-body-sm text-status-neutral-fg md:top-0 md:px-6"
          >
            <Badge variant="neutral">Offline</Badge>
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sedang offline. Data terakhir tetap bisa dilihat.</span>
          </div>
        ) : null}

        {/* Global Toast Feedback (z-70) */}
        {toast ? (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed inset-x-0 top-16 z-[70] flex justify-center px-4 md:top-4 md:pl-64"
          >
            <div className="pointer-events-auto flex w-full max-w-[358px] items-center gap-2.5 rounded-md border border-border bg-card px-3.5 py-3 shadow-[var(--shadow-fab)] animate-toast-in">
              {toast.tone === 'danger' ? (
                <CircleAlert
                  className="h-5 w-5 shrink-0 text-status-critical-fg"
                  aria-hidden="true"
                />
              ) : (
                <Check
                  className="h-5 w-5 shrink-0 text-status-safe-fg"
                  aria-hidden="true"
                />
              )}
              <p className="min-w-0 flex-1 text-body-sm text-foreground">{toast.message}</p>
              <button
                type="button"
                onClick={dismissToast}
                aria-label="Tutup notifikasi"
                className="-mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {/* Area Konten Utama */}
        <main className="w-full max-w-[1040px] flex-1 px-4 pt-4 pb-24 md:px-6 md:py-6 lg:px-8">
          {children || <Outlet />}
        </main>
      </div>

      {/* Bottom Navbar 5 Slot Mobile (< 768px) */}
      <nav
        aria-label="Navigasi bawah"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card pb-safe shadow-[var(--shadow-nav)] md:hidden"
      >
        <div className="grid h-16 grid-cols-5 items-center">
          {/* Slot 1: Beranda */}
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              cn(
                'flex h-full flex-col items-center justify-center gap-0.5 text-caption font-semibold transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                isActive ? 'text-brand' : 'text-muted-foreground',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    'inline-flex h-7 w-12 items-center justify-center rounded-full',
                    isActive && 'bg-brand-soft',
                  )}
                >
                  <House className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>Beranda</span>
              </>
            )}
          </NavLink>

          {/* Slot 2: Transaksi */}
          <NavLink
            to="/transaksi"
            className={({ isActive }) =>
              cn(
                'flex h-full flex-col items-center justify-center gap-0.5 text-caption font-semibold transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                isActive ? 'text-brand' : 'text-muted-foreground',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    'relative inline-flex h-7 w-12 items-center justify-center rounded-full',
                    isActive && 'bg-brand-soft',
                  )}
                >
                  <ReceiptText className="h-5 w-5" aria-hidden="true" />
                  {kasbonAlertCount > 0 ? (
                    <span
                      aria-label="Ada kasbon lewat jatuh tempo"
                      className="absolute top-0.5 right-2.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-card"
                    />
                  ) : null}
                </span>
                <span>Transaksi</span>
              </>
            )}
          </NavLink>

          {/* Slot 3 (Tengah): Mic Jarvis Elevated FAB 56x56px */}
          <div className="flex h-full flex-col items-center justify-end pb-1">
            <div className="-mt-4">
              <JarvisMicButton
                elevatedRing
                showPendingBadge
                onClick={() => openDrawer()}
              />
            </div>
            <span className="mt-0.5 text-caption font-semibold text-muted-foreground">Jarvis</span>
          </div>

          {/* Slot 4: Produk */}
          <NavLink
            to="/produk"
            className={({ isActive }) =>
              cn(
                'flex h-full flex-col items-center justify-center gap-0.5 text-caption font-semibold transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                isActive ? 'text-brand' : 'text-muted-foreground',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    'inline-flex h-7 w-12 items-center justify-center rounded-full',
                    isActive && 'bg-brand-soft',
                  )}
                >
                  <Package className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>Produk</span>
              </>
            )}
          </NavLink>

          {/* Slot 5: Lainnya */}
          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            aria-label="Buka menu lainnya"
            aria-expanded={moreSheetOpen}
            className={cn(
              'flex h-full flex-col items-center justify-center gap-0.5 text-caption font-semibold transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
              isMoreRouteActive || moreSheetOpen ? 'text-brand' : 'text-muted-foreground',
            )}
          >
            <span
              className={cn(
                'relative inline-flex h-7 w-12 items-center justify-center rounded-full',
                (isMoreRouteActive || moreSheetOpen) && 'bg-brand-soft',
              )}
            >
              <LayoutGrid className="h-5 w-5" aria-hidden="true" />
              {restockAlertCount > 0 ? (
                <span
                  aria-label={`${restockAlertCount} peringatan restock aktif`}
                  className="absolute top-0.5 right-2.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-card"
                />
              ) : null}
            </span>
            <span>Lainnya</span>
          </button>
        </div>
      </nav>

      {/* Bottom Sheet Menu Lainnya (Mobile) */}
      <Sheet open={moreSheetOpen} onOpenChange={setMoreSheetOpen}>
        <SheetContent side="bottom" ariaLabel="Menu lainnya">
          <SheetHeader>
            <SheetTitle>Menu lainnya</SheetTitle>
          </SheetHeader>
          <SheetBody className="pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <div className="flex flex-col gap-3">
              {MORE_MENU_CARDS.map((card) => {
                const Icon = card.icon;
                const isActive = location.pathname === card.to;
                const badgeCount = card.badgeKey === 'restock' ? restockAlertCount : 0;

                return (
                  <button
                    key={card.to}
                    type="button"
                    onClick={() => handleNavigateFromMore(card.to)}
                    className={cn(
                      'flex min-h-[68px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left',
                      'transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.98] active:bg-muted',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md',
                          isActive
                            ? 'bg-brand-soft text-brand'
                            : 'bg-muted text-foreground',
                        )}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-card text-foreground">{card.label}</span>
                          {badgeCount > 0 ? (
                            <Badge variant="warning" className="tabular-nums">
                              {badgeCount} menipis
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-caption text-muted-foreground">
                          {card.description}
                        </p>
                      </div>
                    </div>
                    <ChevronRight
                      className="h-5 w-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>

      {/* Desktop Floating Mic Button (pojok kanan bawah, >= 768px) */}
      <div className="fixed right-6 bottom-6 z-30 hidden md:block">
        <JarvisMicButton showPendingBadge onClick={() => openDrawer()} />
      </div>

      {/* Jarvis Voice Drawer Global */}
      <JarvisVoiceDrawer />
    </div>
  );
}

export default AppShell;
