import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Store } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

/**
 * Modal / Bottom Sheet wajib isi untuk melengkapi data toko & PIN 6 digit
 * setelah login Google akun baru (needsOnboarding === true).
 */
export function OnboardingModal({ open }) {
  const { user, completeOnboarding, logout } = useAuth();
  const { showToast } = useJarvis();
  const navigate = useNavigate();

  const [storeName, setStoreName] = React.useState('');
  const [pin, setPin] = React.useState('');
  const [confirmPin, setConfirmPin] = React.useState('');
  const [errors, setErrors] = React.useState({});
  const [submitError, setSubmitError] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handlePinChange = (setter, fieldKey) => (event) => {
    const numericOnly = event.target.value.replace(/\D/g, '').slice(0, 6);
    setter(numericOnly);
    setErrors((prev) => ({ ...prev, [fieldKey]: '' }));
    setSubmitError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};

    if (!storeName.trim()) {
      nextErrors.storeName = 'Nama warung wajib diisi.';
    } else if (storeName.trim().length < 3) {
      nextErrors.storeName = 'Nama warung minimal 3 karakter.';
    }

    if (!/^\d{6}$/.test(pin)) {
      nextErrors.pin = 'PIN keamanan harus terdiri dari tepat 6 digit angka.';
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
      await completeOnboarding({ storeName: storeName.trim(), pin });
      showToast('Toko berhasil disiapkan.', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      setSubmitError(err?.message || 'Gagal menyimpan data toko. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSwitchAccount = async () => {
    if (isSubmitting) return;
    await logout();
  };

  return (
    <Sheet open={open} onOpenChange={() => {}}>
      <SheetContent
        side="responsive"
        desktopWidth="md:w-[440px]"
        dismissible={false}
        showHandle={false}
        ariaLabel="Lengkapi data toko"
      >
        <SheetHeader showClose={false} dismissible={false}>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
              <Store className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <SheetTitle>Lengkapi Data Toko</SheetTitle>
              <SheetDescription>
                Satu langkah lagi sebelum mulai mencatat di warung.
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <form id="onboarding-store-form" onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <SheetBody className="space-y-4">
            {/* Informasi Akun Google (read-only) */}
            <div className="space-y-2 rounded-xl border border-border bg-muted p-3.5 text-body-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Nama Pemilik</span>
                <span className="font-semibold text-foreground">{user?.name || 'Pemilik Warung'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Email Google</span>
                <span className="truncate font-medium text-foreground">{user?.email || '-'}</span>
              </div>
            </div>

            {/* Nama Warung */}
            <div className="space-y-2">
              <Label htmlFor="onboarding-store-name">Nama Warung</Label>
              <Input
                id="onboarding-store-name"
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
              />
              {errors.storeName ? (
                <p role="alert" className="text-body-sm text-destructive">
                  {errors.storeName}
                </p>
              ) : null}
            </div>

            {/* PIN 6 Digit */}
            <div className="space-y-2">
              <Label htmlFor="onboarding-pin">Buat PIN Keamanan 6 Digit</Label>
              <Input
                id="onboarding-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pin}
                onChange={handlePinChange(setPin, 'pin')}
                placeholder="6 digit angka"
                error={Boolean(errors.pin)}
                autoComplete="new-password"
                className="font-mono-code tracking-widest"
              />
              <p className="text-caption text-muted-foreground">
                Dipakai untuk menyetujui aksi penting seperti kirim WhatsApp ke supplier atau hapus
                data.
              </p>
              {errors.pin ? (
                <p role="alert" className="text-body-sm text-destructive">
                  {errors.pin}
                </p>
              ) : null}
            </div>

            {/* Konfirmasi PIN */}
            <div className="space-y-2">
              <Label htmlFor="onboarding-confirm-pin">Ulangi PIN 6 Digit</Label>
              <Input
                id="onboarding-confirm-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPin}
                onChange={handlePinChange(setConfirmPin, 'confirmPin')}
                placeholder="Masukkan ulang 6 digit PIN"
                error={Boolean(errors.confirmPin)}
                autoComplete="new-password"
                className="font-mono-code tracking-widest"
              />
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
          </SheetBody>

          <SheetFooter className="flex flex-col gap-2">
            <Button
              type="submit"
              form="onboarding-store-form"
              variant="default"
              loading={isSubmitting}
              className="w-full"
            >
              Simpan &amp; Buka Toko
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={isSubmitting}
              onClick={handleSwitchAccount}
              className="w-full text-muted-foreground"
            >
              Gunakan akun lain
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

export default OnboardingModal;
