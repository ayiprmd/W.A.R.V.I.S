import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ThemeToggle } from '@/components/common/ThemeToggle';

/**
 * Halaman ringkas Lengkapi Data Toko khusus pengguna Google baru
 * (needsStoreSetup === true) sebelum mengakses aplikasi utama.
 */
export function CompleteStoreSetupPage() {
  const { user, completeStoreSetup, logout } = useAuth();
  const { showToast } = useJarvis();
  const navigate = useNavigate();

  const [storeName, setStoreName] = React.useState('');
  const [pin, setPin] = React.useState('');
  const [confirmPin, setConfirmPin] = React.useState('');
  const [showPin, setShowPin] = React.useState(false);
  const [showConfirmPin, setShowConfirmPin] = React.useState(false);
  const [errors, setErrors] = React.useState({});
  const [submitError, setSubmitError] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isSwitchingAccount, setIsSwitchingAccount] = React.useState(false);

  const handlePinChange = (setter, fieldKey) => (event) => {
    const numericOnly = event.target.value.replace(/\D/g, '').slice(0, 6);
    setter(numericOnly);
    setErrors((prev) => ({ ...prev, [fieldKey]: '' }));
    setSubmitError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting || isSwitchingAccount) return;

    const trimmedStoreName = storeName.trim();
    const nextErrors = {};

    if (!trimmedStoreName) {
      nextErrors.storeName = 'Nama toko wajib diisi.';
    } else if (trimmedStoreName.length < 3) {
      nextErrors.storeName = 'Nama toko minimal 3 karakter.';
    }

    if (!/^\d{6}$/.test(pin)) {
      nextErrors.pin = 'PIN keamanan harus terdiri dari 6 digit angka.';
    }

    if (confirmPin !== pin) {
      nextErrors.confirmPin = 'Konfirmasi PIN tidak sama.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');
    try {
      await completeStoreSetup({ storeName: trimmedStoreName, pin });
      showToast('Data toko berhasil disimpan.', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      setSubmitError(err?.message || 'Gagal menyimpan data toko. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSwitchAccount = async () => {
    if (isSubmitting || isSwitchingAccount) return;
    setIsSwitchingAccount(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setIsSwitchingAccount(false);
    }
  };

  const busy = isSubmitting || isSwitchingAccount;

  return (
    <main className="flex min-h-dvh w-full flex-col items-center justify-center bg-background px-4 py-8 text-foreground">
      <div className="w-full max-w-[420px] space-y-5">
        <header className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary font-mono-code text-section font-semibold text-primary-foreground">
              N
            </span>
            <div className="min-w-0">
              <h1 className="font-heading text-title font-semibold tracking-[-0.02em] text-foreground">
                Notara
              </h1>
              <p className="text-caption text-muted-foreground">Asisten Usaha</p>
            </div>
          </div>
          <ThemeToggle size="sm" />
        </header>

        <Card className="border-border bg-card">
          <CardHeader className="p-5 pb-0">
            <CardTitle className="font-heading text-2xl leading-[1.08] font-medium tracking-[-0.03em] text-foreground">
              Lengkapi Data Toko
            </CardTitle>
            <CardDescription className="text-body-sm text-muted-foreground">
              Satu langkah lagi sebelum mulai mencatat di warung Anda.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-5">
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* Ringkasan Akun Terdaftar (Read-only) */}
              <div className="rounded-md bg-muted p-3.5 text-body-sm">
                <p className="text-caption font-semibold text-muted-foreground">
                  {user?.authProvider === 'google' ? 'Akun Google' : 'Akun Terdaftar'}
                </p>
                <p className="mt-1 truncate font-semibold text-foreground">
                  {user?.name || 'Pemilik Warung'}
                </p>
                <p className="truncate text-body-sm text-muted-foreground">{user?.email || '-'}</p>
              </div>

              {/* Nama Toko */}
              <div className="space-y-1.5">
                <Label htmlFor="setup-store-name" className="text-label text-foreground">
                  Nama Toko
                </Label>
                <Input
                  id="setup-store-name"
                  type="text"
                  value={storeName}
                  onChange={(e) => {
                    setStoreName(e.target.value);
                    setErrors((prev) => ({ ...prev, storeName: '' }));
                    setSubmitError('');
                  }}
                  placeholder="Contoh: Warung Berkah Jaya"
                  error={Boolean(errors.storeName)}
                  autoComplete="organization"
                  disabled={busy}
                  className="bg-card text-foreground placeholder:text-muted-foreground dark:bg-[#252528]"
                />
                {errors.storeName ? (
                  <p role="alert" className="text-body-sm text-destructive">
                    {errors.storeName}
                  </p>
                ) : null}
              </div>

              {/* PIN Keamanan 6 Digit */}
              <div className="space-y-1.5">
                <Label htmlFor="setup-store-pin" className="text-label text-foreground">
                  PIN Keamanan (6 digit)
                </Label>
                <div className="relative">
                  <Input
                    id="setup-store-pin"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={pin}
                    onChange={handlePinChange(setPin, 'pin')}
                    placeholder="6 digit angka"
                    error={Boolean(errors.pin)}
                    autoComplete="new-password"
                    disabled={busy}
                    className="bg-card pr-12 font-mono-code tracking-widest text-foreground placeholder:font-sans placeholder:tracking-normal placeholder:text-muted-foreground dark:bg-[#252528]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                    disabled={busy}
                    className="absolute top-0 right-0 inline-flex h-12 w-12 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45"
                  >
                    {showPin ? (
                      <EyeOff className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-5 w-5" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="text-caption text-muted-foreground">
                  Dipakai untuk menyetujui aksi penting seperti kirim WhatsApp ke supplier atau
                  hapus data.
                </p>
                {errors.pin ? (
                  <p role="alert" className="text-body-sm text-destructive">
                    {errors.pin}
                  </p>
                ) : null}
              </div>

              {/* Konfirmasi PIN Keamanan */}
              <div className="space-y-1.5">
                <Label htmlFor="setup-store-confirm-pin" className="text-label text-foreground">
                  Konfirmasi PIN Keamanan
                </Label>
                <div className="relative">
                  <Input
                    id="setup-store-confirm-pin"
                    type={showConfirmPin ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={confirmPin}
                    onChange={handlePinChange(setConfirmPin, 'confirmPin')}
                    placeholder="Masukkan ulang 6 digit PIN"
                    error={Boolean(errors.confirmPin)}
                    autoComplete="new-password"
                    disabled={busy}
                    className="bg-card pr-12 font-mono-code tracking-widest text-foreground placeholder:font-sans placeholder:tracking-normal placeholder:text-muted-foreground dark:bg-[#252528]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPin((prev) => !prev)}
                    aria-label={
                      showConfirmPin ? 'Sembunyikan konfirmasi PIN' : 'Tampilkan konfirmasi PIN'
                    }
                    disabled={busy}
                    className="absolute top-0 right-0 inline-flex h-12 w-12 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45"
                  >
                    {showConfirmPin ? (
                      <EyeOff className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-5 w-5" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.confirmPin ? (
                  <p role="alert" className="text-body-sm text-destructive">
                    {errors.confirmPin}
                  </p>
                ) : null}
              </div>

              {submitError ? (
                <p role="alert" className="text-body-sm font-medium text-destructive">
                  {submitError}
                </p>
              ) : null}

              <div className="space-y-1 pt-1">
                <Button
                  type="submit"
                  variant="brand"
                  loading={isSubmitting}
                  disabled={isSwitchingAccount}
                  className="w-full"
                >
                  Simpan &amp; Masuk ke Beranda
                </Button>

                <div className="text-center">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSwitchAccount}
                    className="inline-flex min-h-12 items-center justify-center px-3 text-body-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45"
                  >
                    Ganti Akun
                  </button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default CompleteStoreSetupPage;
