import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { GoogleAuthSection } from '@/components/auth/GoogleAuthSection';
import { OnboardingModal } from '@/components/auth/OnboardingModal';
import { JarvisMascot } from '@/components/global/JarvisMascot';

export function RegisterPage() {
  const { registerManual, needsOnboarding } = useAuth();
  const { showToast } = useJarvis();
  const navigate = useNavigate();

  const [ownerName, setOwnerName] = React.useState('');
  const [storeName, setStoreName] = React.useState('');
  const [identifier, setIdentifier] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [pin, setPin] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);

  const [fieldErrors, setFieldErrors] = React.useState({});
  const [submitError, setSubmitError] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const clearFieldError = (key) => {
    setFieldErrors((prev) => ({ ...prev, [key]: '' }));
    setSubmitError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};

    if (!ownerName.trim()) {
      nextErrors.ownerName = 'Nama pemilik wajib diisi.';
    }
    if (!storeName.trim()) {
      nextErrors.storeName = 'Nama warung wajib diisi.';
    }
    if (!identifier.trim()) {
      nextErrors.identifier = 'Email atau nomor HP wajib diisi.';
    }
    if (!password) {
      nextErrors.password = 'Kata sandi wajib diisi.';
    } else if (password.length < 8) {
      nextErrors.password = 'Kata sandi minimal 8 karakter.';
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Konfirmasi kata sandi tidak sama.';
    }
    if (!/^\d{6}$/.test(pin)) {
      nextErrors.pin = 'PIN keamanan harus terdiri dari tepat 6 digit angka.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');
    try {
      await registerManual({
        ownerName: ownerName.trim(),
        storeName: storeName.trim(),
        email: identifier.trim(),
        password,
        pin,
      });
      showToast('Akun warung berhasil dibuat.', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      setSubmitError(err?.message || 'Gagal membuat akun warung. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <main className="min-h-dvh bg-background px-4 py-8 text-foreground">
        <div className="mx-auto flex w-full max-w-[420px] flex-col gap-5">
          {/* Header Identitas Lugas dengan Maskot Bebek W.A.R.V.I.S */}
          <header className="flex flex-col items-center gap-3 text-center">
            <JarvisMascot
              variant={needsOnboarding ? 'happy' : 'idle'}
              size="lg"
              showBackdrop
            />
            <div className="space-y-1">
              <div className="flex items-center justify-center gap-2">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-primary font-mono-code text-body-sm font-semibold text-white">
                  W
                </span>
                <h1 className="text-title font-bold text-foreground">W.A.R.V.I.S</h1>
              </div>
              <p className="text-body-sm text-muted-foreground">
                Warung Jarvis · Asisten suara pencatatan dan stok warung.
              </p>
            </div>
          </header>

          {/* Tab Switcher Autentikasi (Masuk / Daftar Toko) */}
          <div
            role="tablist"
            aria-label="Pilih mode autentikasi"
            className="flex min-h-12 w-full items-stretch overflow-hidden rounded-md border border-border bg-card"
          >
            <Link
              to="/login"
              role="tab"
              aria-selected="false"
              className="flex min-h-12 flex-1 items-center justify-center px-3 text-label text-muted-foreground transition-colors hover:text-foreground"
            >
              Masuk
            </Link>
            <Link
              to="/register"
              role="tab"
              aria-selected="true"
              className="relative flex min-h-12 flex-1 items-center justify-center px-3 text-label font-semibold text-foreground"
            >
              Daftar Toko
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-brand" aria-hidden="true" />
            </Link>
          </div>

          {/* Kartu Daftar Akun Warung */}
          <Card>
            <CardHeader>
              <CardTitle>Daftar Akun Warung</CardTitle>
              <CardDescription>
                Siapkan nama warung dan PIN keamanan 6 digit untuk mulai mencatat operasional harian.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <GoogleAuthSection
                label="Daftar dengan Google"
                disabled={isSubmitting}
              />

              <div className="relative flex items-center py-0.5">
                <div className="flex-1 border-t border-border" />
                <span className="px-3 text-caption text-muted-foreground">atau</span>
                <div className="flex-1 border-t border-border" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div className="space-y-2">
                  <Label htmlFor="reg-owner">Nama Pemilik</Label>
                  <Input
                    id="reg-owner"
                    type="text"
                    value={ownerName}
                    onChange={(e) => {
                      setOwnerName(e.target.value);
                      clearFieldError('ownerName');
                    }}
                    placeholder="Contoh: Pak Budi Santoso"
                    error={Boolean(fieldErrors.ownerName)}
                    autoComplete="name"
                    disabled={isSubmitting}
                  />
                  {fieldErrors.ownerName ? (
                    <p role="alert" className="text-body-sm text-destructive">
                      {fieldErrors.ownerName}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="reg-store">Nama Warung</Label>
                  <Input
                    id="reg-store"
                    type="text"
                    value={storeName}
                    onChange={(e) => {
                      setStoreName(e.target.value);
                      clearFieldError('storeName');
                    }}
                    placeholder="Contoh: Warung Berkah Jaya"
                    error={Boolean(fieldErrors.storeName)}
                    autoComplete="organization"
                    disabled={isSubmitting}
                  />
                  {fieldErrors.storeName ? (
                    <p role="alert" className="text-body-sm text-destructive">
                      {fieldErrors.storeName}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="reg-identifier">Email atau Nomor HP</Label>
                  <Input
                    id="reg-identifier"
                    type="text"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      clearFieldError('identifier');
                    }}
                    placeholder="nama@email.com atau 0812..."
                    error={Boolean(fieldErrors.identifier)}
                    autoComplete="username"
                    disabled={isSubmitting}
                  />
                  {fieldErrors.identifier ? (
                    <p role="alert" className="text-body-sm text-destructive">
                      {fieldErrors.identifier}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="reg-password">Kata Sandi</Label>
                  <div className="relative">
                    <Input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        clearFieldError('password');
                      }}
                      placeholder="Minimal 8 karakter"
                      error={Boolean(fieldErrors.password)}
                      autoComplete="new-password"
                      disabled={isSubmitting}
                      className="pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      className="absolute top-0 right-0 inline-flex h-12 w-12 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {showPassword ? (
                        <EyeOff className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-5 w-5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.password ? (
                    <p role="alert" className="text-body-sm text-destructive">
                      {fieldErrors.password}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="reg-confirm-password">Konfirmasi Kata Sandi</Label>
                  <Input
                    id="reg-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      clearFieldError('confirmPassword');
                    }}
                    placeholder="Ulangi kata sandi"
                    error={Boolean(fieldErrors.confirmPassword)}
                    autoComplete="new-password"
                    disabled={isSubmitting}
                  />
                  {fieldErrors.confirmPassword ? (
                    <p role="alert" className="text-body-sm text-destructive">
                      {fieldErrors.confirmPassword}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="reg-pin">Buat PIN Keamanan 6 Digit</Label>
                  <Input
                    id="reg-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => {
                      const numericOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setPin(numericOnly);
                      clearFieldError('pin');
                    }}
                    placeholder="6 digit angka"
                    error={Boolean(fieldErrors.pin)}
                    autoComplete="new-password"
                    disabled={isSubmitting}
                    className="font-mono-code tracking-widest"
                  />
                  <p className="text-caption text-muted-foreground">
                    Digunakan untuk menyetujui aksi penting seperti kirim WhatsApp ke supplier atau
                    hapus data.
                  </p>
                  {fieldErrors.pin ? (
                    <p role="alert" className="text-body-sm text-destructive">
                      {fieldErrors.pin}
                    </p>
                  ) : null}
                </div>

                {submitError ? (
                  <p role="alert" className="text-body-sm font-medium text-destructive">
                    {submitError}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  variant="default"
                  loading={isSubmitting}
                  className="w-full"
                >
                  Buat Akun Warung
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Tautan kembali ke Login */}
          <p className="text-center text-body-sm text-muted-foreground">
            Sudah punya akun?{' '}
            <Link
              to="/login"
              className="inline-flex min-h-12 items-center font-semibold text-foreground underline underline-offset-4"
            >
              Masuk di sini
            </Link>
          </p>
        </div>
      </main>

      {/* Modal Onboarding Wajib jika Google Akun Baru */}
      <OnboardingModal open={needsOnboarding} />
    </>
  );
}

export default RegisterPage;
