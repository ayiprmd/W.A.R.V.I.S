import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { JarvisMascot } from '@/components/global/JarvisMascot';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const BUSINESS_TYPE_OPTIONS = [
  'Warung Kelontong',
  'Toko Sembako',
  'Kedai / Minuman',
  'Usaha Harian Lainnya',
];

/**
 * Halaman onboarding khusus Lengkapi Data Warung (rute /lengkapi-toko).
 * Hanya dapat diakses pengguna yang sudah login dengan status needsStoreSetup === true.
 */
export function StoreSetupPage() {
  const { user, completeStoreSetup, logout } = useAuth();
  const { showToast } = useJarvis();
  const navigate = useNavigate();

  const [storeName, setStoreName] = React.useState('');
  const [businessType, setBusinessType] = React.useState(BUSINESS_TYPE_OPTIONS[0]);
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
      nextErrors.storeName = 'Nama warung atau toko wajib diisi.';
    } else if (trimmedStoreName.length < 3) {
      nextErrors.storeName = 'Nama warung minimal 3 karakter.';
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
      await completeStoreSetup({
        storeName: trimmedStoreName,
        businessType,
        pin,
      });
      showToast('Data warung berhasil disimpan.', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      setSubmitError(err?.message || 'Gagal menyimpan data warung. Silakan coba lagi.');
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
  const activeAccountLabel = user?.email || user?.name || '-';

  return (
    <main className="flex min-h-dvh w-full flex-col items-center justify-center overflow-x-clip bg-background px-4 py-8 text-foreground">
      <div className="w-full max-w-[460px] space-y-5">
        <header className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <JarvisMascot variant="idle" size="xs" showBackdrop />
            <div className="leading-tight">
              <p className="font-heading text-base font-semibold tracking-[-0.02em] text-foreground">
                Notara
              </p>
              <p className="text-xs text-muted-foreground">Asisten Usaha</p>
            </div>
          </div>
          <ThemeToggle size="sm" />
        </header>

        <section
          aria-label="Lengkapi Data Warung"
          className="rounded-2xl border border-border bg-card p-6 shadow-[0_12px_32px_rgba(32,32,34,0.05)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.4)] sm:p-7"
        >
          {/* Indikator Akun Aktif + Ganti Akun */}
          <div className="flex items-center justify-between gap-3 rounded-xl bg-muted px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Masuk sebagai</p>
              <p className="truncate text-sm font-medium text-foreground">{activeAccountLabel}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleSwitchAccount}
              className="inline-flex min-h-9 shrink-0 items-center rounded-full px-2.5 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:bg-border/60 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45"
            >
              Ganti Akun
            </button>
          </div>

          <div className="mt-5">
            <h1 className="font-heading text-2xl leading-[1.08] font-medium tracking-[-0.03em] text-foreground">
              Lengkapi Data Warung
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              Satu langkah lagi sebelum mulai mencatat transaksi di Notara.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            {/* Nama Warung / Toko */}
            <div className="space-y-1.5">
              <Label htmlFor="setup-store-name" className="text-label text-foreground">
                Nama Warung / Toko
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
                className="h-12 rounded-xl border-border bg-card text-foreground placeholder:text-muted-foreground dark:bg-[#252528]"
              />
              {errors.storeName ? (
                <p role="alert" className="text-body-sm text-destructive">
                  {errors.storeName}
                </p>
              ) : null}
            </div>

            {/* Jenis Usaha */}
            <div className="space-y-2">
              <Label id="setup-business-type-label" className="text-label text-foreground">
                Jenis Usaha
              </Label>
              <div
                role="radiogroup"
                aria-labelledby="setup-business-type-label"
                className="grid grid-cols-2 gap-2"
              >
                {BUSINESS_TYPE_OPTIONS.map((option) => {
                  const isSelected = businessType === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={busy}
                      onClick={() => setBusinessType(option)}
                      className={cn(
                        'flex min-h-11 items-center justify-center rounded-full border px-3 py-2 text-center text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm',
                        isSelected
                          ? 'border-[#F55814] bg-brand-soft font-semibold text-brand-soft-foreground'
                          : 'border-border bg-card text-foreground hover:bg-muted/70',
                      )}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PIN Keamanan (6 digit) */}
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
                  className="h-12 rounded-xl border-border bg-card pr-12 font-mono-code tracking-widest text-foreground placeholder:font-sans placeholder:tracking-normal placeholder:text-muted-foreground dark:bg-[#252528]"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  disabled={busy}
                  className="absolute top-0 right-0 inline-flex h-12 w-12 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45"
                >
                  {showPin ? (
                    <EyeOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Dipakai untuk menyetujui aksi penting seperti kirim WhatsApp ke supplier atau hapus
                data.
              </p>
              {errors.pin ? (
                <p role="alert" className="text-body-sm text-destructive">
                  {errors.pin}
                </p>
              ) : null}
            </div>

            {/* Konfirmasi PIN (6 digit) */}
            <div className="space-y-1.5">
              <Label htmlFor="setup-store-confirm-pin" className="text-label text-foreground">
                Konfirmasi PIN (6 digit)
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
                  className="h-12 rounded-xl border-border bg-card pr-12 font-mono-code tracking-widest text-foreground placeholder:font-sans placeholder:tracking-normal placeholder:text-muted-foreground dark:bg-[#252528]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPin((prev) => !prev)}
                  aria-label={
                    showConfirmPin ? 'Sembunyikan konfirmasi PIN' : 'Tampilkan konfirmasi PIN'
                  }
                  disabled={busy}
                  className="absolute top-0 right-0 inline-flex h-12 w-12 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45"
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

            <div className="pt-1">
              <Button
                type="submit"
                variant="brand"
                loading={isSubmitting}
                disabled={isSwitchingAccount}
                className="min-h-12 w-full rounded-full bg-[#F55814] text-[15px] font-bold text-white transition-all duration-200 hover:bg-[#D9480A] active:scale-[0.98] dark:hover:bg-[#FF6A2B]"
              >
                Simpan &amp; Masuk ke Beranda
              </Button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}

export default StoreSetupPage;
