import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AudioWaveform,
  Check,
  ChevronRight,
  CircleHelp,
  Download,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  Play,
  RotateCcw,
  Save,
  ShieldAlert,
  Store,
  Sun,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { settingsService } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { useTheme } from '@/context/ThemeContext';
import { useTutorial } from '@/context/TutorialContext';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { TUTORIAL_SECTION_ORDER, TUTORIAL_SECTIONS } from '@/data/tutorialSteps';
import { HITLCard } from '@/components/global/HITLCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn, formatDateTimeWIB } from '@/lib/utils';

function sanitizePinInput(value) {
  return String(value || '')
    .replace(/\D/g, '')
    .slice(0, 6);
}

function SettingsAccordionItem({
  id,
  icon: Icon,
  title,
  preview,
  isOpen,
  onToggle,
  tourId,
  children,
}) {
  const triggerId = `settings-trigger-${id}`;
  const panelId = `settings-panel-${id}`;

  return (
    <div data-tour={tourId || undefined}>
      <button
        id={triggerId}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => onToggle(id)}
        className={cn(
          'flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-background dark:hover:bg-[#252528] sm:px-5',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Icon
            className={cn(
              'h-5 w-5 shrink-0 transition-colors duration-200 motion-reduce:transition-none',
              isOpen ? 'text-[#F55814] dark:text-[#FF7338]' : 'text-muted-foreground',
            )}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <span className="block truncate text-[15px] leading-snug font-medium text-foreground">
              {title}
            </span>
            {preview ? (
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                {preview}
              </span>
            ) : null}
          </div>
        </div>

        <ChevronRight
          className={cn(
            'h-4 w-4 shrink-0 transition-[transform,color] duration-200 motion-reduce:transition-none',
            isOpen ? 'rotate-90 text-[#F55814] dark:text-[#FF7338]' : 'text-muted-foreground',
          )}
          aria-hidden="true"
        />
      </button>

      <div
        id={panelId}
        role="region"
        aria-labelledby={triggerId}
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
          isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <div className="border-t border-border/60 bg-background/55 px-4 pt-3 pb-5 sm:px-5">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, store, isDemo, verifyPin, updateStoreState, resetDemoData, logout } = useAuth();
  const {
    isOnline,
    ttsProvider,
    setTtsProvider,
    isMuted,
    toggleMute,
    wakeWordEnabled,
    wakeWordSupported,
    wakeWordStatus,
    toggleWakeWord,
    armWakeWord,
    speak,
    bumpDataVersion,
    showToast,
  } = useJarvis();
  const { canInstall, promptInstall } = usePwaInstall();
  const { theme, setTheme, isDark } = useTheme();
  const {
    autoEnabled: tutorialAutoEnabled,
    completedSections: tutorialCompletedSections,
    completedCount: tutorialCompletedCount,
    totalSections: tutorialTotalSections,
    setAutoEnabled: setTutorialAutoEnabled,
    startSectionTutorial,
    resetAllTutorials,
  } = useTutorial();

  const [isLoading, setIsLoading] = React.useState(true);
  const [reloadTick, setReloadTick] = React.useState(0);
  const [openSectionId, setOpenSectionId] = React.useState(null);

  // 1. Profil Warung
  const [storeName, setStoreName] = React.useState(store?.name || '');
  const [ownerName, setOwnerName] = React.useState(store?.ownerName || user?.name || '');
  const [address, setAddress] = React.useState(store?.address || '');
  const [profileError, setProfileError] = React.useState('');
  const [savingProfile, setSavingProfile] = React.useState(false);

  // 2. Keamanan PIN 6 Digit
  const [oldPin, setOldPin] = React.useState('');
  const [newPin, setNewPin] = React.useState('');
  const [confirmPin, setConfirmPin] = React.useState('');
  const [showPinDigits, setShowPinDigits] = React.useState(false);
  const [pinError, setPinError] = React.useState('');
  const [savingPin, setSavingPin] = React.useState(false);

  // 3. Integrasi WhatsApp Supplier
  const [waMode, setWaMode] = React.useState(store?.waMode || 'sandbox');
  const [adminWaNumber, setAdminWaNumber] = React.useState(
    store?.adminWaNumber || store?.testWaNumber || '',
  );
  const [waError, setWaError] = React.useState('');
  const [savingWa, setSavingWa] = React.useState(false);

  // Simulasi Inbox WA Sheet
  const [inboxOpen, setInboxOpen] = React.useState(false);
  const [sandboxLogs, setSandboxLogs] = React.useState([]);
  const [loadingInbox, setLoadingInbox] = React.useState(false);

  // 4. Reset Data Demo (HITL Risiko Tinggi via HITLCard + PinModal6Digit)
  const [resetSheetOpen, setResetSheetOpen] = React.useState(false);

  // 5. Logout
  const [loggingOut, setLoggingOut] = React.useState(false);

  const handleToggleSection = (sectionId) => {
    setOpenSectionId((prev) => (prev === sectionId ? null : sectionId));
  };

  React.useEffect(() => {
    let active = true;
    settingsService
      .get()
      .then((data) => {
        if (!active || !data) return;
        setStoreName(data.storeName || '');
        setOwnerName(data.ownerName || '');
        setAddress(data.address || '');
        setWaMode(data.waMode === 'real' ? 'real' : 'sandbox');
        setAdminWaNumber(data.adminWaNumber || data.testWaNumber || '');
      })
      .catch(() => {
        if (!active) return;
        showToast('Gagal memuat pengaturan toko.', 'danger');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadTick, showToast]);

  // Handler 1: Simpan Profil Warung
  const handleSaveProfile = async (event) => {
    event.preventDefault();
    setProfileError('');

    const trimmedStore = storeName.trim();
    const trimmedOwner = ownerName.trim();
    const trimmedAddress = address.trim();

    if (!trimmedStore) {
      setProfileError('Nama warung wajib diisi.');
      return;
    }
    if (!trimmedOwner) {
      setProfileError('Nama pemilik wajib diisi.');
      return;
    }

    setSavingProfile(true);
    try {
      const res = await settingsService.updateProfile({
        storeName: trimmedStore,
        ownerName: trimmedOwner,
        address: trimmedAddress,
      });
      updateStoreState({
        name: res.storeName,
        ownerName: res.ownerName,
        address: res.address,
      });
      bumpDataVersion();
      showToast('Profil warung berhasil disimpan.', 'success');
    } catch (err) {
      setProfileError(err?.message || 'Gagal menyimpan profil warung.');
    } finally {
      setSavingProfile(false);
    }
  };

  // Handler 2: Ubah PIN 6 Digit
  const handleSavePin = async (event) => {
    event.preventDefault();
    setPinError('');

    if (oldPin.length !== 6) {
      setPinError('PIN lama harus terdiri dari 6 digit angka.');
      return;
    }
    if (newPin.length !== 6) {
      setPinError('PIN baru harus terdiri dari 6 digit angka.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('Konfirmasi PIN baru tidak sama.');
      return;
    }
    if (oldPin === newPin) {
      setPinError('PIN baru harus berbeda dari PIN lama.');
      return;
    }

    setSavingPin(true);
    try {
      await verifyPin(oldPin);
      await settingsService.updatePin({ oldPin, newPin });
      setOldPin('');
      setNewPin('');
      setConfirmPin('');
      bumpDataVersion();
      showToast('PIN keamanan 6 digit berhasil diperbarui.', 'success');
    } catch (err) {
      setPinError(err?.message || 'PIN lama tidak sesuai.');
    } finally {
      setSavingPin(false);
    }
  };

  // Handler 3: Simpan Pengaturan WhatsApp
  const handleSaveWhatsapp = async (event) => {
    event.preventDefault();
    setWaError('');

    setSavingWa(true);
    try {
      const res = await settingsService.updateWhatsapp({
        waMode,
        testWaNumber: adminWaNumber.trim(),
        adminWaNumber: adminWaNumber.trim(),
      });
      setWaMode(res.waMode);
      setAdminWaNumber(res.adminWaNumber || res.testWaNumber || '');
      updateStoreState({
        waMode: res.waMode,
        testWaNumber: res.testWaNumber,
        adminWaNumber: res.adminWaNumber,
      });
      bumpDataVersion();
      showToast('Pengaturan WhatsApp berhasil disimpan.', 'success');
    } catch (err) {
      setWaError(err?.message || 'Gagal menyimpan pengaturan WhatsApp.');
    } finally {
      setSavingWa(false);
    }
  };

  const handleOpenSandboxInbox = async () => {
    setInboxOpen(true);
    setLoadingInbox(true);
    try {
      const logs = await settingsService.getWhatsappSandboxLogs();
      setSandboxLogs(Array.isArray(logs) ? logs : []);
    } catch {
      showToast('Gagal memuat riwayat Simulasi Inbox WA.', 'danger');
    } finally {
      setLoadingInbox(false);
    }
  };

  // Handler 4: Reset Data Demo (HITL Risiko Tinggi via HITLCard + PinModal6Digit)
  const handleApproveResetViaHitl = async (_toolCallId, { pin }) => {
    await resetDemoData(pin);
    setResetSheetOpen(false);
    setReloadTick((t) => t + 1);
    bumpDataVersion();
    showToast('Data demo berhasil dikembalikan ke kondisi awal.', 'success');
  };

  // Handler 5: Logout
  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      showToast('Anda telah keluar dari akun.', 'neutral');
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const profilePreview = isLoading
    ? 'Memuat profil warung...'
    : storeName || 'Atur nama, pemilik, dan alamat warung';
  const pinPreview = isDemo
    ? 'PIN aktif · Bawaan demo 123456'
    : 'PIN aktif untuk persetujuan aksi sensitif';
  const whatsappPreview =
    waMode === 'real' ? 'WhatsApp Asli terhubung' : 'Mode Simulasi (Sandbox) aktif';
  const baseVoicePreview = isMuted
    ? 'Mode senyap aktif'
    : ttsProvider === 'elevenlabs'
      ? 'ElevenLabs (Auto-Fallback)'
      : 'Suara Browser (Web Speech)';
  const wakeWordPreviewSuffix = !wakeWordSupported
    ? ''
    : wakeWordEnabled
      ? wakeWordStatus === 'listening'
        ? ' · "Hi Notara" siaga'
        : ' · "Hi Notara" aktif'
      : ' · "Hi Notara" nonaktif';
  const voicePreview = `${baseVoicePreview}${wakeWordPreviewSuffix}`;
  const wakeWordBadge = React.useMemo(() => {
    if (!wakeWordSupported) return { variant: 'neutral', label: 'Tidak Didukung' };
    if (!wakeWordEnabled) return { variant: 'neutral', label: 'Nonaktif' };
    if (wakeWordStatus === 'listening') return { variant: 'safe', label: 'Siaga Aktif' };
    if (wakeWordStatus === 'needs_gesture') return { variant: 'warning', label: 'Perlu Ketuk' };
    if (wakeWordStatus === 'denied') return { variant: 'critical', label: 'Izin Mic Ditolak' };
    if (wakeWordStatus === 'error') return { variant: 'warning', label: 'Perlu Coba Lagi' };
    return { variant: 'neutral', label: 'Dijeda Sementara' };
  }, [wakeWordEnabled, wakeWordStatus, wakeWordSupported]);
  const appearancePreview = isDark
    ? 'Mode Gelap aktif (Warm Matte Charcoal)'
    : 'Mode Terang aktif (Warm Paper)';
  const demoPreview = isDemo
    ? 'Mode Demo aktif · Reset butuh PIN 6 digit'
    : 'Akun Standar · Kembalikan data contoh warung';
  const tutorialPreview = `${tutorialCompletedCount}/${tutorialTotalSections} halaman dipelajari · Putar ulang kapan saja`;
  const accountPreview = `${ownerName || user?.name || 'Pemilik Warung'}${user?.email ? ` · ${user.email}` : ''}`;

  return (
    <section className="flex w-full flex-col gap-5 pb-6 md:pb-4">
      <header className="space-y-1">
        <h1 className="text-title text-foreground">Pengaturan Toko</h1>
        <p className="text-body-sm text-muted-foreground">
          Kelola profil warung, tampilan aplikasi, PIN 6 digit, WhatsApp supplier, suara Notara,
          dan sesi akun.
        </p>
      </header>

      <div className="grid w-full grid-cols-1 gap-4 xl:grid-cols-12 xl:items-start xl:gap-6">
        {/* Grup 1: Pengaturan Utama Operasional Toko */}
        <section aria-labelledby="settings-group-main" className="xl:col-span-7">
          <h2
            id="settings-group-main"
            className="mb-2 px-1 text-caption font-semibold text-muted-foreground"
          >
            Pengaturan Utama
          </h2>

          <div
            data-tour="settings-group-main"
            className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card"
          >
            {/* 0. Tampilan Aplikasi (Terang / Gelap) */}
            <SettingsAccordionItem
              id="appearance"
              icon={isDark ? Moon : Sun}
              title="Tampilan Aplikasi"
              preview={appearancePreview}
              isOpen={openSectionId === 'appearance'}
              onToggle={handleToggleSection}
            >
              <div className="space-y-4">
                <p className="text-body-sm text-muted-foreground">
                  Pilih tema warna yang paling nyaman untuk membaca angka transaksi dan stok di
                  warung Anda.
                </p>

                <div
                  className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                  role="radiogroup"
                  aria-label="Pilihan tampilan aplikasi"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={theme === 'light'}
                    onClick={() => setTheme('light')}
                    className={cn(
                      'flex min-h-20 flex-col items-start gap-1 rounded-md border p-3.5 text-left transition-all duration-150 active:scale-[0.98]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      theme === 'light'
                        ? 'border-foreground bg-brand-soft'
                        : 'border-border bg-card hover:bg-muted/50',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-body-sm font-semibold text-foreground">
                        <Sun className="h-4 w-4 text-[#F55814] dark:text-[#FF7338]" aria-hidden="true" />
                        <span>Terang</span>
                      </span>
                      {theme === 'light' ? (
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F55814] text-white">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      ) : null}
                    </div>
                    <span className="text-caption text-muted-foreground">
                      Latar kertas hangat untuk ruangan terang dan teras warung siang hari.
                    </span>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={theme === 'dark'}
                    onClick={() => setTheme('dark')}
                    className={cn(
                      'flex min-h-20 flex-col items-start gap-1 rounded-md border p-3.5 text-left transition-all duration-150 active:scale-[0.98]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      theme === 'dark'
                        ? 'border-foreground bg-brand-soft'
                        : 'border-border bg-card hover:bg-muted/50',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-body-sm font-semibold text-foreground">
                        <Moon className="h-4 w-4 text-[#F55814] dark:text-[#FF7338]" aria-hidden="true" />
                        <span>Gelap</span>
                      </span>
                      {theme === 'dark' ? (
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F55814] text-white">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      ) : null}
                    </div>
                    <span className="text-caption text-muted-foreground">
                      Latar arang hangat yang teduh di mata saat rekap warung malam hari.
                    </span>
                  </button>
                </div>
              </div>
            </SettingsAccordionItem>

            {/* 1. Profil Warung */}
            <SettingsAccordionItem
              id="profile"
              icon={Store}
              title="Profil Warung"
              preview={profilePreview}
              isOpen={openSectionId === 'profile'}
              onToggle={handleToggleSection}
            >
              <div className="space-y-4">
                <p className="text-body-sm text-muted-foreground">
                  Perubahan nama warung langsung diperbarui di bilah navigasi dan draf pesanan
                  WhatsApp.
                </p>

                {isLoading ? (
                  <div className="space-y-3">
                    <div className="h-12 w-full animate-skeleton rounded-md bg-muted" />
                    <div className="h-12 w-full animate-skeleton rounded-md bg-muted" />
                    <div className="h-20 w-full animate-skeleton rounded-md bg-muted" />
                  </div>
                ) : (
                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="settings-store-name">Nama Warung</Label>
                      <Input
                        id="settings-store-name"
                        value={storeName}
                        onChange={(e) => {
                          setStoreName(e.target.value);
                          setProfileError('');
                        }}
                        placeholder="Contoh: Warung Berkah Jaya"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="settings-owner-name">Nama Pemilik</Label>
                      <Input
                        id="settings-owner-name"
                        value={ownerName}
                        onChange={(e) => {
                          setOwnerName(e.target.value);
                          setProfileError('');
                        }}
                        placeholder="Contoh: Pak Budi Santoso"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="settings-store-address">Alamat Warung</Label>
                      <Textarea
                        id="settings-store-address"
                        rows={2}
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          setProfileError('');
                        }}
                        placeholder="Contoh: Jl. Melati No. 18, Kebayoran Lama, Jakarta Selatan"
                      />
                    </div>

                    {profileError ? (
                      <p role="alert" className="text-body-sm font-medium text-destructive">
                        {profileError}
                      </p>
                    ) : null}

                    <Button
                      type="submit"
                      variant="default"
                      disabled={!isOnline}
                      loading={savingProfile}
                      className="w-full sm:w-auto"
                    >
                      <Save className="h-5 w-5" aria-hidden="true" />
                      <span>Simpan Perubahan</span>
                    </Button>
                  </form>
                )}
              </div>
            </SettingsAccordionItem>

            {/* 2. Keamanan PIN 6 Digit */}
            <SettingsAccordionItem
              id="pin"
              tourId="settings-item-pin"
              icon={Lock}
              title="Keamanan PIN 6 Digit"
              preview={pinPreview}
              isOpen={openSectionId === 'pin'}
              onToggle={handleToggleSection}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="safe">PIN Aktif</Badge>
                  {isDemo ? (
                    <span className="text-caption text-muted-foreground">
                      PIN bawaan demo:{' '}
                      <span className="font-mono-code font-semibold text-foreground">123456</span>
                    </span>
                  ) : null}
                </div>

                <p className="text-body-sm text-muted-foreground">
                  PIN digunakan untuk menyetujui pengiriman pesanan WhatsApp, hapus produk,
                  pembatalan transaksi, dan reset data.
                </p>

                <form onSubmit={handleSavePin} className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="pin-old">PIN Lama (6 digit)</Label>
                      <Input
                        id="pin-old"
                        type={showPinDigits ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        autoComplete="current-password"
                        value={oldPin}
                        onChange={(e) => {
                          setOldPin(sanitizePinInput(e.target.value));
                          setPinError('');
                        }}
                        placeholder="000000"
                        className="font-mono-code tracking-widest tabular-nums"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pin-new">PIN Baru (6 digit)</Label>
                      <Input
                        id="pin-new"
                        type={showPinDigits ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        autoComplete="new-password"
                        value={newPin}
                        onChange={(e) => {
                          setNewPin(sanitizePinInput(e.target.value));
                          setPinError('');
                        }}
                        placeholder="000000"
                        className="font-mono-code tracking-widest tabular-nums"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pin-confirm">Konfirmasi PIN Baru</Label>
                      <Input
                        id="pin-confirm"
                        type={showPinDigits ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        autoComplete="new-password"
                        value={confirmPin}
                        onChange={(e) => {
                          setConfirmPin(sanitizePinInput(e.target.value));
                          setPinError('');
                        }}
                        placeholder="000000"
                        className="font-mono-code tracking-widest tabular-nums"
                      />
                    </div>
                  </div>

                  {pinError ? (
                    <p role="alert" className="text-body-sm font-medium text-destructive">
                      {pinError}
                    </p>
                  ) : null}

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Button
                      type="submit"
                      variant="default"
                      disabled={!isOnline}
                      loading={savingPin}
                      className="w-full sm:w-auto"
                    >
                      <Lock className="h-5 w-5" aria-hidden="true" />
                      <span>Simpan PIN Baru</span>
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setShowPinDigits((prev) => !prev)}
                      className="w-full sm:w-auto"
                    >
                      {showPinDigits ? (
                        <EyeOff className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-5 w-5" aria-hidden="true" />
                      )}
                      <span>{showPinDigits ? 'Sembunyikan Digit' : 'Tampilkan Digit'}</span>
                    </Button>
                  </div>
                </form>
              </div>
            </SettingsAccordionItem>

            {/* 3. Integrasi WhatsApp Supplier */}
            <SettingsAccordionItem
              id="whatsapp"
              icon={MessageSquare}
              title="Integrasi WhatsApp Supplier"
              preview={whatsappPreview}
              isOpen={openSectionId === 'whatsapp'}
              onToggle={handleToggleSection}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  {waMode === 'real' ? (
                    <Badge variant="safe">Terhubung</Badge>
                  ) : (
                    <Badge variant="warning">Sandbox Aktif</Badge>
                  )}
                </div>

                <p className="text-body-sm text-muted-foreground">
                  Pilih jalur pengiriman pesanan PO supplier dan pengingat kasbon pelanggan.
                </p>

                <form onSubmit={handleSaveWhatsapp} className="space-y-4">
                  <div
                    className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                    role="radiogroup"
                    aria-label="Mode pengiriman WhatsApp"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={waMode === 'sandbox'}
                      onClick={() => {
                        setWaMode('sandbox');
                        setWaError('');
                      }}
                      className={cn(
                        'flex min-h-20 flex-col items-start gap-1 rounded-md border p-3.5 text-left transition-all duration-150 active:scale-[0.98]',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        waMode === 'sandbox'
                          ? 'border-foreground bg-brand-soft'
                          : 'border-border bg-card hover:bg-muted/50',
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-body-sm font-semibold text-foreground">
                          Mode Simulasi (Sandbox)
                        </span>
                        {waMode === 'sandbox' ? (
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F55814] text-white">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        ) : null}
                      </div>
                      <span className="text-caption text-muted-foreground">
                        Aman untuk uji coba demo. Pesan masuk ke Simulasi Inbox tanpa terkirim ke
                        nomor asli.
                      </span>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={waMode === 'real'}
                      onClick={() => {
                        setWaMode('real');
                        setWaError('');
                      }}
                      className={cn(
                        'flex min-h-20 flex-col items-start gap-1 rounded-md border p-3.5 text-left transition-all duration-150 active:scale-[0.98]',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        waMode === 'real'
                          ? 'border-foreground bg-brand-soft'
                          : 'border-border bg-card hover:bg-muted/50',
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-body-sm font-semibold text-foreground">
                          WhatsApp Asli
                        </span>
                        {waMode === 'real' ? (
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F55814] text-white">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        ) : null}
                      </div>
                      <span className="text-caption text-muted-foreground">
                        Siap pakai bersama gateway backend untuk mengirim pesanan langsung ke
                        supplier.
                      </span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="settings-wa-admin">Nomor WhatsApp Admin Warung</Label>
                    <Input
                      id="settings-wa-admin"
                      type="tel"
                      inputMode="numeric"
                      value={adminWaNumber}
                      onChange={(e) => {
                        setAdminWaNumber(e.target.value);
                        setWaError('');
                      }}
                      placeholder="6281234567890"
                      className="font-mono-code"
                    />
                    <p className="text-caption text-muted-foreground">
                      Gunakan awalan 08 atau 628. Dipakai sebagai identitas pengirim atau nomor
                      tujuan uji coba.
                    </p>
                  </div>

                  {waError ? (
                    <p role="alert" className="text-body-sm font-medium text-destructive">
                      {waError}
                    </p>
                  ) : null}

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Button
                      type="submit"
                      variant="default"
                      disabled={!isOnline}
                      loading={savingWa}
                      className="w-full sm:w-auto"
                    >
                      <Save className="h-5 w-5" aria-hidden="true" />
                      <span>Simpan Pengaturan WA</span>
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleOpenSandboxInbox}
                      className="w-full sm:w-auto"
                    >
                      <MessageSquare className="h-5 w-5" aria-hidden="true" />
                      <span>Lihat Simulasi Inbox WA</span>
                    </Button>
                  </div>
                </form>
              </div>
            </SettingsAccordionItem>

            {/* 4. Pengaturan Suara & Panggilan Notara */}
            <SettingsAccordionItem
              id="voice"
              icon={isMuted ? VolumeX : Volume2}
              title="Suara & Panggilan Notara"
              preview={voicePreview}
              isOpen={openSectionId === 'voice'}
              onToggle={handleToggleSection}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={isMuted ? 'neutral' : 'safe'}>
                    {isMuted ? 'Senyap' : ttsProvider === 'elevenlabs' ? 'ElevenLabs' : 'Browser'}
                  </Badge>
                </div>

                <p className="text-body-sm text-muted-foreground">
                  Pilih mesin suara balasan Notara. Otomatis beralih ke suara browser bila kuota
                  habis.
                </p>

                <div
                  className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                  role="radiogroup"
                  aria-label="Pilihan mesin suara TTS"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={ttsProvider === 'elevenlabs'}
                    onClick={() => setTtsProvider('elevenlabs')}
                    className={cn(
                      'flex min-h-16 flex-col items-start gap-1 rounded-md border p-3.5 text-left transition-all duration-150 active:scale-[0.98]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      ttsProvider === 'elevenlabs'
                        ? 'border-foreground bg-brand-soft'
                        : 'border-border bg-card hover:bg-muted/50',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-body-sm font-semibold text-foreground">
                        ElevenLabs (Auto-Fallback)
                      </span>
                      {ttsProvider === 'elevenlabs' ? (
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F55814] text-white">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      ) : null}
                    </div>
                    <span className="text-caption text-muted-foreground">
                      Suara natural dari server, jatuh aman ke Web Speech API saat offline.
                    </span>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={ttsProvider === 'browser'}
                    onClick={() => setTtsProvider('browser')}
                    className={cn(
                      'flex min-h-16 flex-col items-start gap-1 rounded-md border p-3.5 text-left transition-all duration-150 active:scale-[0.98]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      ttsProvider === 'browser'
                        ? 'border-foreground bg-brand-soft'
                        : 'border-border bg-card hover:bg-muted/50',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-body-sm font-semibold text-foreground">
                        Suara Browser (Web Speech)
                      </span>
                      {ttsProvider === 'browser' ? (
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F55814] text-white">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      ) : null}
                    </div>
                    <span className="text-caption text-muted-foreground">
                      Langsung memakai suara Bahasa Indonesia bawaan perangkat.
                    </span>
                  </button>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      speak('Siap. Suara Notara aktif dan siap mencatat penjualan warung.', {
                        forceVisualSpeaking: true,
                      })
                    }
                    className="w-full sm:w-auto"
                  >
                    <Volume2 className="h-5 w-5" aria-hidden="true" />
                    <span>Tes Suara Notara</span>
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    onClick={toggleMute}
                    className="w-full sm:w-auto"
                  >
                    {isMuted ? (
                      <Volume2 className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <VolumeX className="h-5 w-5" aria-hidden="true" />
                    )}
                    <span>{isMuted ? 'Aktifkan Suara' : 'Aktifkan Mode Senyap'}</span>
                  </Button>
                </div>

                {/* Sub-bagian Panggilan Suara Wake-Word ("Hi Notara") */}
                <div className="space-y-3 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AudioWaveform
                        className="h-4 w-4 text-[#F55814] dark:text-[#FF7338]"
                        aria-hidden="true"
                      />
                      <span className="text-body-sm font-semibold text-foreground">
                        Panggilan Suara &ldquo;Hi Notara&rdquo;
                      </span>
                    </div>
                    <Badge variant={wakeWordBadge.variant}>{wakeWordBadge.label}</Badge>
                  </div>

                  <p className="text-body-sm text-muted-foreground">
                    Ucapkan &ldquo;Hi Notara&rdquo; saat aplikasi terbuka untuk langsung membuka
                    panel chat, mendengar sapaan balik, lalu merekam perintah tanpa menyentuh
                    layar.
                  </p>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Button
                      type="button"
                      variant={wakeWordEnabled ? 'secondary' : 'default'}
                      disabled={!wakeWordSupported}
                      onClick={toggleWakeWord}
                      className="w-full sm:w-auto"
                    >
                      <AudioWaveform className="h-5 w-5" aria-hidden="true" />
                      <span>
                        {wakeWordEnabled ? 'Matikan "Hi Notara"' : 'Aktifkan "Hi Notara"'}
                      </span>
                    </Button>

                    {wakeWordEnabled &&
                    (wakeWordStatus === 'needs_gesture' || wakeWordStatus === 'error') ? (
                      <Button
                        type="button"
                        variant="default"
                        onClick={armWakeWord}
                        className="w-full sm:w-auto"
                      >
                        <span>Lanjutkan Siaga</span>
                      </Button>
                    ) : null}
                  </div>

                  <p className="text-caption text-muted-foreground">
                    Disimpan khusus di perangkat ini. Didukung di Chrome, Edge, dan Safari saat
                    tab aplikasi tetap terbuka.
                  </p>
                </div>
              </div>
            </SettingsAccordionItem>
          </div>
        </section>

        {/* Grup 2: Data, Demo & Akun */}
        <section aria-labelledby="settings-group-account" className="xl:col-span-5">
          <h2
            id="settings-group-account"
            className="mb-2 px-1 text-caption font-semibold text-muted-foreground"
          >
            Data, Demo &amp; Akun
          </h2>

          <div
            data-tour="settings-group-account"
            className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card"
          >
            {/* 4b. Panduan & Tutorial Penggunaan */}
            <SettingsAccordionItem
              id="tutorial"
              tourId="settings-item-tutorial"
              icon={CircleHelp}
              title="Panduan & Tutorial Penggunaan"
              preview={tutorialPreview}
              isOpen={openSectionId === 'tutorial'}
              onToggle={handleToggleSection}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge
                    variant={
                      tutorialCompletedCount >= tutorialTotalSections ? 'safe' : 'selected'
                    }
                    className="tabular-nums"
                  >
                    {tutorialCompletedCount} / {tutorialTotalSections} halaman selesai
                  </Badge>
                  {isDemo ? (
                    <span className="text-caption text-muted-foreground">
                      Mode Demo: putar manual kapan saja
                    </span>
                  ) : null}
                </div>

                <p className="text-body-sm text-muted-foreground">
                  Lihat kembali panduan sorotan tiap halaman untuk mempelajari cara catat jualan,
                  tambah &amp; edit produk, serta menggunakan AI Notara.
                </p>

                {!isDemo ? (
                  <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-body-sm font-semibold text-foreground">
                        Tutorial otomatis di halaman baru
                      </p>
                      <p className="text-caption text-muted-foreground">
                        Muncul sekali saat pertama kali membuka section yang belum dipelajari.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={tutorialAutoEnabled}
                      aria-label="Aktifkan tutorial otomatis di halaman baru"
                      onClick={() => {
                        setTutorialAutoEnabled(!tutorialAutoEnabled);
                        showToast(
                          !tutorialAutoEnabled
                            ? 'Tutorial otomatis diaktifkan untuk halaman yang belum dilihat.'
                            : 'Tutorial otomatis dimatikan. Anda tetap bisa membukanya dari tombol ?.',
                          'neutral',
                        );
                      }}
                      className={cn(
                        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-150',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                        tutorialAutoEnabled ? 'border-brand bg-brand' : 'border-border bg-muted',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-150',
                          tutorialAutoEnabled ? 'translate-x-[22px]' : 'translate-x-[2px]',
                        )}
                      />
                    </button>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <p className="text-caption font-semibold text-muted-foreground">
                    Putar tutorial per halaman
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {TUTORIAL_SECTION_ORDER.map((sectionId) => {
                      const sec = TUTORIAL_SECTIONS[sectionId];
                      const done = tutorialCompletedSections.includes(sectionId);
                      return (
                        <button
                          key={sectionId}
                          type="button"
                          onClick={() =>
                            startSectionTutorial(sectionId, { navigateIfNeeded: true })
                          }
                          className={cn(
                            'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-caption font-semibold transition-colors duration-150 active:scale-[0.98]',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            done
                              ? 'border-border bg-card text-foreground hover:bg-muted'
                              : 'border-brand/30 bg-brand-soft text-brand-soft-foreground hover:bg-brand-soft/80',
                          )}
                        >
                          {done ? (
                            <Check
                              className="h-3.5 w-3.5 text-status-safe-fg"
                              aria-hidden="true"
                            />
                          ) : (
                            <Play className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{sec.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Button
                  type="button"
                  variant="default"
                  onClick={() => {
                    resetAllTutorials({ startFromHome: true });
                    showToast('Tutorial dimulai ulang dari Beranda.', 'success');
                  }}
                  className="w-full sm:w-auto"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Ulangi Semua Tutorial dari Beranda</span>
                </Button>
              </div>
            </SettingsAccordionItem>

            {/* 5. Mode Demo & Manajemen Data */}
            <SettingsAccordionItem
              id="demo"
              icon={ShieldAlert}
              title="Mode Demo & Manajemen Data"
              preview={demoPreview}
              isOpen={openSectionId === 'demo'}
              onToggle={handleToggleSection}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {isDemo ? (
                    <Badge variant="demo">DEMO</Badge>
                  ) : (
                    <Badge variant="neutral">Akun Standar</Badge>
                  )}
                </div>

                <p className="text-body-sm text-muted-foreground">
                  Kembalikan seluruh stok produk, transaksi, catatan kasbon, PO supplier, dan log
                  audit ke data awal Warung Berkah Jaya.
                </p>

                <div className="rounded-md bg-muted p-3 text-body-sm text-foreground">
                  Tindakan reset bersifat destruktif (Risiko Tinggi) dan memerlukan verifikasi PIN
                  6 digit sebelum dijalankan.
                </div>

                <Button
                  type="button"
                  variant="destructive"
                  disabled={!isOnline}
                  onClick={() => setResetSheetOpen(true)}
                  className="w-full sm:w-auto"
                >
                  <RotateCcw className="h-5 w-5" aria-hidden="true" />
                  <span>Reset Data Demo</span>
                </Button>
              </div>
            </SettingsAccordionItem>

            {/* 6. Sesi Akun & Aplikasi */}
            <SettingsAccordionItem
              id="account"
              icon={User}
              title="Sesi Akun & Aplikasi"
              preview={accountPreview}
              isOpen={openSectionId === 'account'}
              onToggle={handleToggleSection}
            >
              <div className="space-y-4">
                <p className="text-body-sm text-muted-foreground">
                  Masuk sebagai {ownerName || user?.name || 'Pemilik Warung'}
                  {user?.email ? ` (${user.email})` : ''}. Keluar untuk beralih akun atau kembali
                  ke halaman masuk.
                </p>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  {canInstall ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={async () => {
                        const accepted = await promptInstall();
                        if (accepted) showToast('Aplikasi dipasang ke layar utama.', 'success');
                      }}
                      className="w-full sm:w-auto"
                    >
                      <Download className="h-5 w-5" aria-hidden="true" />
                      <span>Pasang Aplikasi di Layar Utama</span>
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    variant="destructive"
                    loading={loggingOut}
                    onClick={handleLogout}
                    className="w-full sm:w-auto"
                  >
                    <LogOut className="h-5 w-5" aria-hidden="true" />
                    <span>Keluar dari Akun</span>
                  </Button>
                </div>
              </div>
            </SettingsAccordionItem>
          </div>
        </section>
      </div>

      {/* SHEET: SIMULASI INBOX WHATSAPP */}
      <Sheet open={inboxOpen} onOpenChange={setInboxOpen}>
        <SheetContent ariaLabel="Simulasi Inbox WhatsApp">
          <SheetHeader>
            <SheetTitle>Simulasi Inbox WA</SheetTitle>
            <SheetDescription>
              Daftar pesan pesanan supplier dan penagihan kasbon pada mode simulasi.
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="space-y-3">
            {loadingInbox ? (
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <div key={i} className="h-24 animate-skeleton rounded-md bg-muted" />
                ))}
              </div>
            ) : sandboxLogs.length === 0 ? (
              <p className="rounded-md bg-muted p-4 text-body-sm text-muted-foreground">
                Belum ada pesan WhatsApp yang dikirim dalam sesi ini.
              </p>
            ) : (
              sandboxLogs.map((msg) => (
                <div
                  key={msg.id}
                  className="space-y-2 rounded-md border border-border bg-card p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-body-sm font-semibold text-foreground">
                        {msg.recipientName}
                      </p>
                      <p className="font-mono-code text-caption text-muted-foreground">
                        {msg.recipientPhone || '-'} · {formatDateTimeWIB(msg.sentAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="neutral">
                        {msg.type === 'restock_po' ? 'Pesanan PO' : 'Tagih Kasbon'}
                      </Badge>
                      <Badge variant={msg.status === 'sent' ? 'safe' : 'warning'}>
                        {msg.status === 'sent' ? 'Terkirim' : 'Simulasi'}
                      </Badge>
                    </div>
                  </div>
                  <pre className="whitespace-pre-wrap rounded-sm bg-muted p-3 font-sans text-body-sm text-foreground">
                    {msg.message}
                  </pre>
                </div>
              ))
            )}
          </SheetBody>
        </SheetContent>
      </Sheet>

      {/* SHEET KONFIRMASI RESET DATA DEMO (HITL RISIKO TINGGI VIA HITLCard + PIN 6 DIGIT) */}
      <Sheet open={resetSheetOpen} onOpenChange={setResetSheetOpen}>
        <SheetContent ariaLabel="Konfirmasi reset data demo">
          <SheetHeader>
            <SheetTitle>Persetujuan Reset Data Demo</SheetTitle>
            <SheetDescription>
              Tindakan ini mengembalikan seluruh data warung ke kondisi contoh awal dan memerlukan
              PIN 6 digit.
            </SheetDescription>
          </SheetHeader>

          <SheetBody>
            <HITLCard
              card={{
                toolCallId: 'reset-demo-data',
                toolName: 'resetDemo',
                riskLevel: 'high',
                status: 'pending',
                destructive: true,
                allowEdit: false,
                primaryLabel: 'Reset Data Demo',
                title: 'Reset seluruh data demo warung',
                description:
                  'Stok produk, transaksi, catatan kasbon, pesanan supplier, simulasi inbox WA, dan audit trail akan dikembalikan ke data awal.',
                reasoning:
                  'Preferensi suara TTS tetap dipertahankan sesuai aturan aplikasi. Perubahan yang belum dicatat ulang akan hilang.',
                args: {
                  impacts: [
                    'Semua transaksi dan stok kembali ke data Warung Berkah Jaya',
                    'Riwayat audit agen dan simulasi inbox WA dikembalikan ke awal',
                  ],
                },
              }}
              onApprove={handleApproveResetViaHitl}
              onReject={() => setResetSheetOpen(false)}
              disabled={!isOnline}
            />
          </SheetBody>
        </SheetContent>
      </Sheet>
    </section>
  );
}

export default SettingsPage;
