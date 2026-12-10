import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  MessageSquare,
  RotateCcw,
  Save,
  ShieldAlert,
  Store,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { settingsService } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { HITLCard } from '@/components/global/HITLCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, store, isDemo, verifyPin, updateStoreState, resetDemoData, logout } = useAuth();
  const {
    isOnline,
    ttsProvider,
    setTtsProvider,
    isMuted,
    toggleMute,
    speak,
    bumpDataVersion,
    showToast,
  } = useJarvis();
  const { canInstall, promptInstall } = usePwaInstall();

  const [isLoading, setIsLoading] = React.useState(true);
  const [reloadTick, setReloadTick] = React.useState(0);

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

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <header className="space-y-1">
        <h1 className="text-title text-foreground">Pengaturan Toko & Integrasi</h1>
        <p className="text-body-sm text-muted-foreground">
          Kelola identitas warung, PIN persetujuan 6 digit, integrasi WhatsApp supplier, dan sesi
          akun.
        </p>
      </header>

      {/* 1. PROFIL WARUNG */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Store className="h-5 w-5 text-foreground" aria-hidden="true" />
            <span>Profil Warung</span>
          </CardTitle>
          <CardDescription>
            Perubahan nama warung langsung diperbarui di bilah navigasi dan draf pesanan WhatsApp.
          </CardDescription>
        </CardHeader>

        <CardContent>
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
        </CardContent>
      </Card>

      {/* 2. KEAMANAN PIN 6 DIGIT */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-foreground" aria-hidden="true" />
              <span>Keamanan PIN 6 Digit</span>
            </CardTitle>
            <Badge variant="safe">PIN Aktif</Badge>
          </div>
          <CardDescription>
            PIN digunakan untuk menyetujui pengiriman pesanan WhatsApp, hapus produk, pembatalan
            transaksi, dan reset data.
            {isDemo ? (
              <>
                {' '}
                PIN bawaan demo: <span className="font-mono-code font-semibold text-foreground">123456</span>.
              </>
            ) : null}
          </CardDescription>
        </CardHeader>

        <CardContent>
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
        </CardContent>
      </Card>

      {/* 3. INTEGRASI WHATSAPP SUPPLIER */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-foreground" aria-hidden="true" />
              <span>Integrasi WhatsApp Supplier</span>
            </CardTitle>
            {waMode === 'real' ? (
              <Badge variant="safe">Terhubung</Badge>
            ) : (
              <Badge variant="warning">Sandbox Aktif</Badge>
            )}
          </div>
          <CardDescription>
            Pilih jalur pengiriman pesanan PO supplier dan pengingat kasbon pelanggan.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSaveWhatsapp} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Mode pengiriman WhatsApp">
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
                    ? 'border-primary bg-muted'
                    : 'border-border bg-card hover:bg-muted/50',
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-body-sm font-semibold text-foreground">
                    Mode Simulasi (Sandbox)
                  </span>
                  {waMode === 'sandbox' ? (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  ) : null}
                </div>
                <span className="text-caption text-muted-foreground">
                  Aman untuk uji coba demo. Pesan masuk ke Simulasi Inbox tanpa terkirim ke nomor
                  asli.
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
                    ? 'border-primary bg-muted'
                    : 'border-border bg-card hover:bg-muted/50',
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-body-sm font-semibold text-foreground">WhatsApp Asli</span>
                  {waMode === 'real' ? (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  ) : null}
                </div>
                <span className="text-caption text-muted-foreground">
                  Siap pakai bersama gateway backend untuk mengirim pesanan langsung ke supplier.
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
                Gunakan awalan 08 atau 628. Dipakai sebagai identitas pengirim atau nomor tujuan uji
                coba.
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
        </CardContent>
      </Card>

      {/* 4. PENGATURAN SUARA JARVIS (TTS, PRD §12.1D) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              {isMuted ? (
                <VolumeX className="h-5 w-5 text-foreground" aria-hidden="true" />
              ) : (
                <Volume2 className="h-5 w-5 text-foreground" aria-hidden="true" />
              )}
              <span>Suara Jarvis (TTS)</span>
            </CardTitle>
            <Badge variant={isMuted ? 'neutral' : 'safe'}>
              {isMuted ? 'Senyap' : ttsProvider === 'elevenlabs' ? 'ElevenLabs' : 'Browser'}
            </Badge>
          </div>
          <CardDescription>
            Pilih mesin suara balasan Jarvis. Otomatis beralih ke suara browser bila kuota habis.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Pilihan mesin suara TTS">
            <button
              type="button"
              role="radio"
              aria-checked={ttsProvider === 'elevenlabs'}
              onClick={() => setTtsProvider('elevenlabs')}
              className={cn(
                'flex min-h-16 flex-col items-start gap-1 rounded-md border p-3.5 text-left transition-all duration-150 active:scale-[0.98]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ttsProvider === 'elevenlabs'
                  ? 'border-primary bg-muted'
                  : 'border-border bg-card hover:bg-muted/50',
              )}
            >
              <span className="text-body-sm font-semibold text-foreground">ElevenLabs (Auto-Fallback)</span>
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
                  ? 'border-primary bg-muted'
                  : 'border-border bg-card hover:bg-muted/50',
              )}
            >
              <span className="text-body-sm font-semibold text-foreground">Suara Browser (Web Speech)</span>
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
                speak('Siap. Suara Warung Jarvis aktif dan siap mencatat penjualan warung.', {
                  forceVisualSpeaking: true,
                })
              }
              className="w-full sm:w-auto"
            >
              <Volume2 className="h-5 w-5" aria-hidden="true" />
              <span>Tes Suara Jarvis</span>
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
        </CardContent>
      </Card>

      {/* 5. MODE DEMO & MANAJEMEN DATA */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-foreground" aria-hidden="true" />
              <span>Mode Demo & Manajemen Data</span>
            </CardTitle>
            {isDemo ? (
              <Badge variant="demo">DEMO</Badge>
            ) : (
              <Badge variant="neutral">Akun Standar</Badge>
            )}
          </div>
          <CardDescription>
            Kembalikan seluruh stok produk, transaksi, catatan kasbon, PO supplier, dan log audit ke
            data awal Warung Berkah Jaya.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="rounded-md bg-muted p-3 text-body-sm text-foreground">
            Tindakan reset bersifat destruktif (Risiko Tinggi) dan memerlukan verifikasi PIN 6 digit
            sebelum dijalankan.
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
        </CardContent>
      </Card>

      {/* 6. SESI AKUN & PWA */}
      <Card>
        <CardHeader>
          <CardTitle>Sesi Akun & Aplikasi</CardTitle>
          <CardDescription>
            Masuk sebagai {ownerName || user?.name || 'Pemilik Warung'}
            {user?.email ? ` (${user.email})` : ''}. Keluar untuk beralih akun atau kembali ke
            halaman masuk.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center">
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
        </CardContent>
      </Card>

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
                <div key={msg.id} className="space-y-2 rounded-md border border-border bg-card p-3.5">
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
