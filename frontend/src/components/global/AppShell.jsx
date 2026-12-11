import * as React from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChartColumn,
  CheckCircle2,
  ChevronRight,
  Clock,
  History,
  House,
  LayoutGrid,
  Package,
  ReceiptText,
  Settings,
  Store,
  Truck,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { dashboardService } from '@/services/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { JarvisMicButton } from '@/components/global/JarvisMicButton';
import { JarvisVoiceDrawer } from '@/components/global/JarvisVoiceDrawer';
import { cn, formatRupiah } from '@/lib/utils';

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

const DEFAULT_NAV_WIDTH = 358;
const NAV_HEIGHT = 64;
const INDICATOR_INSET_X = 2;

function getActiveMobileSlot(pathname, moreSheetOpen) {
  if (moreSheetOpen || MORE_PATHS.has(pathname)) return 'more';
  if (pathname.startsWith('/transaksi')) return 'transactions';
  if (pathname.startsWith('/produk')) return 'products';
  return 'home';
}

/**
 * Bangun SVG path kapsul penuh dengan cekungan kurva halus (C1-continuous S-curve notch)
 * secara matematis dari lebar aktual wadah agar tidak pernah terdistorsi di layar mana pun.
 * - Pusat busur notch di (cx, 12) konsentris tepat dengan Mic 56x56 (-translate-y-5)
 * - Radius cekungan 35px memberi celah udara simetris 7px di kiri, bawah, dan kanan tombol Mic
 * - Offset inset=1.5 menghasilkan path clip internal tepat 1px di dalam stroke 1px (#E5E2DC)
 */
function buildNotchPillPath(width, inset = 0.5) {
  const safeWidth = Math.max(width, 280);
  const cx = safeWidth / 2;
  const top = inset;
  const bottom = NAV_HEIGHT - inset;
  const left = inset;
  const right = safeWidth - inset;
  const pillRadius = (bottom - top) / 2;

  const delta = inset - 0.5;
  const cradleCenterY = 12;
  const notchRadius = 35 + delta;
  const shoulderRadius = 15 - delta;
  const shoulderCenterY = top + shoulderRadius;
  const dy = cradleCenterY - shoulderCenterY;
  const dx = Math.sqrt((notchRadius + shoulderRadius) ** 2 - dy ** 2);

  const leftShoulderX = cx - dx;
  const rightShoulderX = cx + dx;
  const t = shoulderRadius / (notchRadius + shoulderRadius);
  const tangentLeftX = leftShoulderX + (cx - leftShoulderX) * t;
  const tangentY = shoulderCenterY + (cradleCenterY - shoulderCenterY) * t;
  const tangentRightX = cx + (cx - tangentLeftX);

  const fmt = (val) => Number(val.toFixed(2));

  return [
    `M ${fmt(left + pillRadius)} ${fmt(top)}`,
    `L ${fmt(leftShoulderX)} ${fmt(top)}`,
    `A ${fmt(shoulderRadius)} ${fmt(shoulderRadius)} 0 0 1 ${fmt(tangentLeftX)} ${fmt(tangentY)}`,
    `A ${fmt(notchRadius)} ${fmt(notchRadius)} 0 0 0 ${fmt(tangentRightX)} ${fmt(tangentY)}`,
    `A ${fmt(shoulderRadius)} ${fmt(shoulderRadius)} 0 0 1 ${fmt(rightShoulderX)} ${fmt(top)}`,
    `L ${fmt(right - pillRadius)} ${fmt(top)}`,
    `A ${fmt(pillRadius)} ${fmt(pillRadius)} 0 0 1 ${fmt(right - pillRadius)} ${fmt(bottom)}`,
    `L ${fmt(left + pillRadius)} ${fmt(bottom)}`,
    `A ${fmt(pillRadius)} ${fmt(pillRadius)} 0 0 1 ${fmt(left + pillRadius)} ${fmt(top)}`,
    'Z',
  ].join(' ');
}

/**
 * Floating Pill Bottom Navbar berlekuk tengah (Curved Notch) khusus mobile (< 768px):
 * - Wadah kapsul SVG dinamis anti-distorsi dengan lengkungan bahu halus memeluk Mic Jarvis
 * - Indikator aktif oranye muda transparan (~75%) dengan motion Fluid Glide 2 tahap
 * - Clipping presisi mengikuti kurva notch sehingga bebas visual bleed saat melintasi tengah
 */
function MobileFloatingPillNav({
  activeSlot,
  moreSheetOpen,
  kasbonAlertCount,
  restockAlertCount,
  onOpenMore,
  onOpenJarvis,
}) {
  const navRef = React.useRef(null);
  const indicatorRef = React.useRef(null);
  const slotRefs = React.useRef({
    home: null,
    transactions: null,
    products: null,
    more: null,
  });
  const activeSlotRef = React.useRef(activeSlot);
  const prevSlotRef = React.useRef(activeSlot);
  const posRef = React.useRef(null);
  const hasMeasuredRef = React.useRef(false);
  const glideTimerRef = React.useRef(null);

  const [navWidth, setNavWidth] = React.useState(DEFAULT_NAV_WIDTH);

  React.useLayoutEffect(() => {
    activeSlotRef.current = activeSlot;
  }, [activeSlot]);

  const snapIndicator = React.useCallback((slotKey) => {
    const indicatorEl = indicatorRef.current;
    const targetEl = slotRefs.current[slotKey];
    if (!indicatorEl || !targetEl) return;

    const rawWidth = targetEl.offsetWidth;
    if (rawWidth === 0) return;

    const nextLeft = targetEl.offsetLeft + INDICATOR_INSET_X;
    const nextWidth = Math.max(rawWidth - INDICATOR_INSET_X * 2, 40);

    indicatorEl.style.transition = 'none';
    indicatorEl.style.width = `${nextWidth}px`;
    indicatorEl.style.transform = `translate3d(${nextLeft}px, 0, 0)`;
    indicatorEl.style.opacity = '1';
    void indicatorEl.offsetWidth;

    hasMeasuredRef.current = true;
    prevSlotRef.current = slotKey;
    posRef.current = { left: nextLeft, width: nextWidth };
  }, []);

  // Ukur lebar aktual wadah pill via ResizeObserver & window.resize untuk SVG path anti-distorsi
  React.useLayoutEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return undefined;

    const syncWidth = () => {
      const rectWidth = navEl.getBoundingClientRect().width || navEl.offsetWidth;
      const measured = Number(rectWidth.toFixed(2));
      if (measured > 0) {
        setNavWidth((prev) => (prev === measured ? prev : measured));
        if (!hasMeasuredRef.current) {
          snapIndicator(activeSlotRef.current);
        }
      }
    };

    window.addEventListener('resize', syncWidth);

    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncWidth);
      observer.observe(navEl);
    }

    return () => {
      window.removeEventListener('resize', syncWidth);
      if (observer) observer.disconnect();
    };
  }, [snapIndicator]);

  // Posisikan & luncurkan Fluid Sliding Pill Indicator (2 tahap Leading-Trailing Edge)
  React.useLayoutEffect(() => {
    if (glideTimerRef.current) {
      clearTimeout(glideTimerRef.current);
      glideTimerRef.current = null;
    }

    const indicatorEl = indicatorRef.current;
    const targetEl = slotRefs.current[activeSlot];
    if (!indicatorEl || !targetEl) return undefined;

    const rawWidth = targetEl.offsetWidth;
    if (rawWidth === 0) return undefined;

    const nextLeft = targetEl.offsetLeft + INDICATOR_INSET_X;
    const nextWidth = Math.max(rawWidth - INDICATOR_INSET_X * 2, 40);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isTabSwitch =
      hasMeasuredRef.current && prevSlotRef.current !== activeSlot && posRef.current !== null;

    if (!isTabSwitch || prefersReducedMotion) {
      snapIndicator(activeSlot);
      return undefined;
    }

    const prev = posRef.current;
    const movingRight = nextLeft > prev.left;
    const dist = Math.abs(nextLeft - prev.left);
    const extraStretch = Math.min(dist * 0.55, nextWidth * 0.72);

    let stage1Left;
    let stage1Width;
    if (movingRight) {
      stage1Left = prev.left + dist * 0.22;
      stage1Width = Math.min(nextLeft + nextWidth - stage1Left, nextWidth + extraStretch);
    } else {
      const prevRight = prev.left + prev.width;
      const stage1Right = prevRight - dist * 0.22;
      stage1Width = Math.min(stage1Right - nextLeft, nextWidth + extraStretch);
      stage1Left = stage1Right - stage1Width;
    }

    // Tahap 1 (~110ms, ease-out): sisi depan meluncur memanjang menuju tab tujuan
    indicatorEl.style.transition = 'transform 110ms ease-out, width 110ms ease-out';
    indicatorEl.style.width = `${stage1Width}px`;
    indicatorEl.style.transform = `translate3d(${stage1Left}px, 0, 0)`;
    indicatorEl.style.opacity = '1';

    // Tahap 2 (~240ms, cubic-bezier(0.22, 1, 0.36, 1)): sisi belakang menyusul presisi
    glideTimerRef.current = setTimeout(() => {
      glideTimerRef.current = null;
      indicatorEl.style.transition =
        'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1)';
      indicatorEl.style.width = `${nextWidth}px`;
      indicatorEl.style.transform = `translate3d(${nextLeft}px, 0, 0)`;
      posRef.current = { left: nextLeft, width: nextWidth };
    }, 110);

    prevSlotRef.current = activeSlot;
    posRef.current = { left: stage1Left, width: stage1Width };

    return () => {
      if (glideTimerRef.current) {
        clearTimeout(glideTimerRef.current);
        glideTimerRef.current = null;
      }
    };
  }, [activeSlot, navWidth, snapIndicator]);

  const outerNotchPath = React.useMemo(() => buildNotchPillPath(navWidth, 0.5), [navWidth]);
  const innerClipPath = React.useMemo(() => buildNotchPillPath(navWidth, 1.5), [navWidth]);

  const setSlotRef = (slotKey) => (node) => {
    slotRefs.current[slotKey] = node;
  };

  const renderSlotClass = (isActive) =>
    cn(
      'relative z-10 flex h-[50px] min-h-12 w-full touch-manipulation flex-col items-center justify-center gap-0.5 rounded-full px-1',
      'transition-colors duration-200 active:bg-[#FFF1EB]/75',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      isActive ? 'text-brand-hover' : 'text-muted-foreground hover:text-foreground',
    );

  return (
    <nav
      ref={navRef}
      aria-label="Navigasi bawah"
      className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] left-1/2 z-40 h-16 w-[calc(100%-2rem)] max-w-[392px] -translate-x-1/2 md:hidden"
    >
      {/* Lapisan Belakang: Wadah Kapsul SVG Dinamis dengan Curved Notch */}
      <svg
        aria-hidden="true"
        width={navWidth}
        height={NAV_HEIGHT}
        viewBox={`0 0 ${navWidth} ${NAV_HEIGHT}`}
        className="nav-notch-surface pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
      >
        <path
          d={outerNotchPath}
          fill="rgba(255, 255, 255, 0.96)"
          stroke="#E5E2DC"
          strokeWidth="1"
        />
      </svg>

      {/* Lapisan Indikator Fluid Glide Terpotong Presisi Mengikuti Kurva Notch (Bebas Bleed) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          clipPath: `path('${innerClipPath}')`,
          WebkitClipPath: `path('${innerClipPath}')`,
        }}
      >
        <div
          ref={indicatorRef}
          className="nav-fluid-indicator absolute top-[7px] bottom-[7px] left-0 rounded-full border border-[#F55814]/15 bg-[#FFE2D2]/75 opacity-0"
        />
      </div>

      {/* Grid 5 Slot Seimbang */}
      <div className="grid h-full grid-cols-5 items-center px-2">
        {/* Slot 1: Beranda */}
        <NavLink
          ref={setSlotRef('home')}
          to="/"
          end
          className={renderSlotClass(activeSlot === 'home')}
        >
          <House
            className={cn(
              'h-[22px] w-[22px] shrink-0 transition-colors duration-200',
              activeSlot === 'home' && 'text-brand',
            )}
            aria-hidden="true"
          />
          <span
            className={cn(
              'max-w-full truncate font-sans text-[10px] leading-3 transition-colors duration-200',
              activeSlot === 'home' ? 'font-semibold text-brand-hover' : 'font-medium',
            )}
          >
            Beranda
          </span>
        </NavLink>

        {/* Slot 2: Transaksi */}
        <NavLink
          ref={setSlotRef('transactions')}
          to="/transaksi"
          className={renderSlotClass(activeSlot === 'transactions')}
        >
          <span className="relative inline-flex items-center justify-center">
            <ReceiptText
              className={cn(
                'h-[22px] w-[22px] shrink-0 transition-colors duration-200',
                activeSlot === 'transactions' && 'text-brand',
              )}
              aria-hidden="true"
            />
            {kasbonAlertCount > 0 ? (
              <span
                aria-label="Ada kasbon lewat jatuh tempo"
                className={cn(
                  'absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-destructive ring-2',
                  activeSlot === 'transactions' ? 'ring-[#FFE9DD]' : 'ring-card',
                )}
              />
            ) : null}
          </span>
          <span
            className={cn(
              'max-w-full truncate font-sans text-[10px] leading-3 transition-colors duration-200',
              activeSlot === 'transactions' ? 'font-semibold text-brand-hover' : 'font-medium',
            )}
          >
            Transaksi
          </span>
        </NavLink>

        {/* Slot 3 (Tengah): Center Action Button Mic Jarvis di Pusat Cekungan Notch */}
        <div className="relative z-20 flex h-full items-center justify-center">
          <div className="-translate-y-5">
            <JarvisMicButton
              floatingPill
              showPendingBadge
              onClick={onOpenJarvis}
            />
          </div>
        </div>

        {/* Slot 4: Produk */}
        <NavLink
          ref={setSlotRef('products')}
          to="/produk"
          className={renderSlotClass(activeSlot === 'products')}
        >
          <Package
            className={cn(
              'h-[22px] w-[22px] shrink-0 transition-colors duration-200',
              activeSlot === 'products' && 'text-brand',
            )}
            aria-hidden="true"
          />
          <span
            className={cn(
              'max-w-full truncate font-sans text-[10px] leading-3 transition-colors duration-200',
              activeSlot === 'products' ? 'font-semibold text-brand-hover' : 'font-medium',
            )}
          >
            Produk
          </span>
        </NavLink>

        {/* Slot 5: Lainnya */}
        <button
          ref={setSlotRef('more')}
          type="button"
          onClick={onOpenMore}
          aria-label="Buka menu lainnya"
          aria-expanded={moreSheetOpen}
          className={renderSlotClass(activeSlot === 'more')}
        >
          <span className="relative inline-flex items-center justify-center">
            <LayoutGrid
              className={cn(
                'h-[22px] w-[22px] shrink-0 transition-colors duration-200',
                activeSlot === 'more' && 'text-brand',
              )}
              aria-hidden="true"
            />
            {restockAlertCount > 0 ? (
              <span
                aria-label={`${restockAlertCount} peringatan restock aktif`}
                className={cn(
                  'absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-destructive ring-2',
                  activeSlot === 'more' ? 'ring-[#FFE9DD]' : 'ring-card',
                )}
              />
            ) : null}
          </span>
          <span
            className={cn(
              'max-w-full truncate font-sans text-[10px] leading-3 transition-colors duration-200',
              activeSlot === 'more' ? 'font-semibold text-brand-hover' : 'font-medium',
            )}
          >
            Lainnya
          </span>
        </button>
      </div>
    </nav>
  );
}

/**
 * AppShell Global Responsif (DESIGN.md §5.1 & §5.2):
 * - Mobile (< 768px): Sticky Top App Bar 56px + Content (px-4 pb-28) + Floating Pill Bottom Nav
 *   dengan Center Action Button Mic Jarvis 56x56px + Bottom Sheet Menu Lainnya + Drawer Notifikasi
 * - Desktop (>= 768px): Fixed Left Sidebar 256px (7 menu sejajar) + Floating Mic FAB 56x56px
 * - Transisi rute halus animate-fade-in (150ms) dan banner offline non-intrusif
 */
export function AppShell({ children }) {
  const { store, isDemo } = useAuth();
  const { isOnline, openDrawer, triggerProactiveCommand, showToast, bumpDataVersion, dataVersion } =
    useJarvis();
  const location = useLocation();
  const navigate = useNavigate();

  const [moreSheetOpen, setMoreSheetOpen] = React.useState(false);
  const [notifSheetOpen, setNotifSheetOpen] = React.useState(false);
  const [alerts, setAlerts] = React.useState([]);
  const [infoCards, setInfoCards] = React.useState([]);
  const [snoozingId, setSnoozingId] = React.useState('');

  const storeName = store?.name || 'Warung Berkah Jaya';
  const activeMobileSlot = getActiveMobileSlot(location.pathname, moreSheetOpen);

  const restockAlertCount = React.useMemo(
    () => alerts.filter((a) => a.type === 'low_stock').length,
    [alerts],
  );
  const kasbonAlertCount = React.useMemo(
    () => alerts.filter((a) => a.type === 'kasbon').length,
    [alerts],
  );
  const totalAlertCount = alerts.length;

  // Sinkronkan peringatan proaktif restock & kasbon jatuh tempo
  React.useEffect(() => {
    let active = true;
    dashboardService
      .getProactiveNotifications()
      .then((res) => {
        if (!active || !res) return;
        setAlerts(Array.isArray(res.alerts) ? res.alerts : []);
        setInfoCards(Array.isArray(res.infoCards) ? res.infoCards : []);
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

  const handleAlertAction = (alert) => {
    setNotifSheetOpen(false);
    if (alert.type === 'kasbon' && !alert.hasPhone) {
      navigate('/transaksi?tab=kasbon');
      return;
    }
    if (alert.promptText && isOnline) {
      triggerProactiveCommand(alert.promptText);
      return;
    }
    navigate(alert.type === 'low_stock' ? '/restock' : '/transaksi?tab=kasbon');
  };

  const handleSnoozeAlert = async (alert) => {
    if (!isOnline) {
      showToast('Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.', 'neutral');
      return;
    }
    setSnoozingId(alert.id);
    try {
      await dashboardService.snoozeNotification({
        type: alert.type,
        entityId: alert.entityId,
      });
      setAlerts((prev) => prev.filter((item) => item.id !== alert.id));
      bumpDataVersion();
      showToast('Peringatan ditunda 24 jam.', 'neutral');
    } catch {
      showToast('Gagal menunda peringatan.', 'danger');
    } finally {
      setSnoozingId('');
    }
  };

  return (
    <div className="min-h-dvh overflow-x-clip bg-background text-foreground">
      {/* Desktop Sidebar Kiri (256px, >= 768px) */}
      <aside className="fixed inset-y-0 left-0 z-10 hidden w-64 flex-col border-r border-border bg-card md:flex">
        <div className="flex flex-col gap-2 border-b border-border px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand font-mono-code text-body-sm font-semibold text-white">
                W
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-card text-foreground">{storeName}</p>
                <p className="truncate text-caption text-muted-foreground">Warung Jarvis</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setNotifSheetOpen(true)}
              aria-label={
                totalAlertCount > 0
                  ? `Buka ${totalAlertCount} notifikasi proaktif`
                  : 'Buka notifikasi proaktif'
              }
              className="relative -mr-2 inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Bell className="h-5 w-5" aria-hidden="true" />
              {totalAlertCount > 0 ? (
                <span className="absolute top-2 right-2 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-caption font-semibold text-white tabular-nums">
                  {totalAlertCount > 9 ? '9+' : totalAlertCount}
                </span>
              ) : null}
            </button>
          </div>
          {isDemo ? (
            <div>
              <Link
                to="/pengaturan"
                className="inline-flex items-center gap-1.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Badge variant="demo">DEMO</Badge>
                <span className="text-caption text-muted-foreground">Reset di Pengaturan</span>
              </Link>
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
                    'flex min-h-12 items-center justify-between gap-2 rounded-md px-3 py-2 text-label transition-colors duration-150',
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
      <div className="flex min-h-dvh min-w-0 flex-col md:pl-64">
        {/* Top App Bar Mobile (< 768px, sticky top, 56px) */}
        <header className="sticky top-0 z-10 flex min-h-14 items-center justify-between gap-2 border-b border-border bg-card px-4 pt-safe md:hidden">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate text-card font-semibold text-foreground">{storeName}</span>
            {isDemo ? (
              <Link to="/pengaturan" aria-label="Mode demo aktif, buka pengaturan">
                <Badge variant="demo" className="shrink-0">
                  DEMO
                </Badge>
              </Link>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => setNotifSheetOpen(true)}
              aria-label={
                totalAlertCount > 0
                  ? `Buka ${totalAlertCount} notifikasi proaktif`
                  : 'Buka notifikasi proaktif'
              }
              className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Bell className="h-5 w-5" aria-hidden="true" />
              {totalAlertCount > 0 ? (
                <span className="absolute top-2 right-2 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-caption font-semibold text-white tabular-nums">
                  {totalAlertCount > 9 ? '9+' : totalAlertCount}
                </span>
              ) : null}
            </button>

            <Link
              to="/pengaturan"
              aria-label="Buka Pengaturan Toko"
              className="-mr-2 inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Settings className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        </header>

        {/* Banner Status Jaringan Offline (Tipis & Non-Intrusif) */}
        {!isOnline ? (
          <div
            role="status"
            aria-live="polite"
            className="sticky top-14 z-30 flex min-h-10 items-center gap-2 border-b border-border bg-card px-4 py-2 text-body-sm text-status-neutral-fg md:top-0 md:px-6"
          >
            <Badge variant="neutral" className="shrink-0">
              Offline
            </Badge>
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              Koneksi terputus. Perubahan disimpan sementara di perangkat.
            </span>
          </div>
        ) : null}

        {/* Area Konten Utama dengan Transisi Masuk Ringan 150ms & Padding Bawah Aman */}
        <main className="w-full max-w-[1040px] flex-1 px-4 pt-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:px-6 md:pt-6 md:pb-8 lg:px-8">
          <div key={location.pathname} className="animate-fade-in">
            {children || <Outlet />}
          </div>
        </main>
      </div>

      {/* Floating Pill Bottom Navbar 5 Slot Mobile (< 768px) */}
      <MobileFloatingPillNav
        activeSlot={activeMobileSlot}
        moreSheetOpen={moreSheetOpen}
        kasbonAlertCount={kasbonAlertCount}
        restockAlertCount={restockAlertCount}
        onOpenMore={() => setMoreSheetOpen(true)}
        onOpenJarvis={() => openDrawer()}
      />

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

      {/* Drawer Notifikasi Proaktif (PRD §4.1F) */}
      <Sheet open={notifSheetOpen} onOpenChange={setNotifSheetOpen}>
        <SheetContent side="responsive" desktopWidth="md:w-[440px]" ariaLabel="Notifikasi proaktif">
          <SheetHeader>
            <SheetTitle>Notifikasi Proaktif</SheetTitle>
            <SheetDescription>
              Peringatan stok menipis dan kasbon lewat jatuh tempo yang perlu ditindaklanjuti.
            </SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            {alerts.length === 0 && infoCards.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card p-6 text-center">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-status-safe-bg text-status-safe-fg">
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                </span>
                <Badge variant="safe">Aman</Badge>
                <p className="text-body-sm text-foreground">Semua stok &amp; kasbon aman.</p>
              </div>
            ) : (
              <>
                {alerts.map((alert) => {
                  const isStock = alert.type === 'low_stock';
                  const isCritical = alert.severity === 'high';
                  return (
                    <div
                      key={alert.id}
                      className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={isCritical ? 'critical' : 'warning'}>
                          {isStock
                            ? isCritical
                              ? 'Stok Habis'
                              : 'Stok Menipis'
                            : 'Kasbon Jatuh Tempo'}
                        </Badge>
                        {alert.remindedToday ? <Badge variant="neutral">Ditagih hari ini</Badge> : null}
                      </div>

                      <div className="min-w-0">
                        <p className="text-card text-foreground tabular-nums">
                          {isStock
                            ? alert.title
                            : `${alert.title} · ${formatRupiah(alert.amount)}`}
                        </p>
                        <p className="mt-0.5 text-body-sm text-muted-foreground tabular-nums">
                          {alert.subtitle}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          disabled={!isOnline && (isStock || alert.hasPhone)}
                          onClick={() => handleAlertAction(alert)}
                          className="flex-1"
                        >
                          {alert.actionLabel || (isStock ? 'Urus Restock' : 'Tagih WA')}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={!isOnline || snoozingId === alert.id}
                          onClick={() => handleSnoozeAlert(alert)}
                          className="shrink-0"
                        >
                          <Clock className="h-4 w-4" aria-hidden="true" />
                          Nanti
                        </Button>
                      </div>
                    </div>
                  );
                })}

                {infoCards.map((info) => (
                  <div
                    key={info.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
                  >
                    <div className="min-w-0">
                      <Badge variant="selected">Pesanan Diproses</Badge>
                      <p className="mt-1 truncate text-body-sm font-semibold text-foreground">
                        {info.title}
                      </p>
                      <p className="truncate text-caption text-muted-foreground">{info.subtitle}</p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setNotifSheetOpen(false);
                        navigate('/restock');
                      }}
                      className="shrink-0"
                    >
                      Lihat PO
                    </Button>
                  </div>
                ))}
              </>
            )}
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
