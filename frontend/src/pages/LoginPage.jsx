import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { authService } from '@/services/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { GoogleAuthSection } from '@/components/auth/GoogleAuthSection';
import { OnboardingModal } from '@/components/auth/OnboardingModal';
import { JarvisLoader, JarvisMascot } from '@/components/global/JarvisMascot';

export function LoginPage() {
  const { loginManual, loginDemoMode, needsOnboarding } = useAuth();
  const { showToast } = useJarvis();
  const { canInstall, promptInstall } = usePwaInstall();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState({});
  const [submitError, setSubmitError] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isEnteringDemo, setIsEnteringDemo] = React.useState(false);
  const [loginSuccess, setLoginSuccess] = React.useState(false);

  // Lupa kata sandi sheet state
  const [forgotOpen, setForgotOpen] = React.useState(false);
  const [forgotEmail, setForgotEmail] = React.useState('');
  const [forgotStatus, setForgotStatus] = React.useState('');
  const [forgotLoading, setForgotLoading] = React.useState(false);

  const handleDemoLogin = async () => {
    if (isEnteringDemo || isSubmitting) return;
    setIsEnteringDemo(true);
    setSubmitError('');
    try {
      await loginDemoMode();
      navigate('/', { replace: true });
    } catch (err) {
      setSubmitError(err?.message || 'Gagal menyiapkan data contoh warung. Silakan coba lagi.');
      setIsEnteringDemo(false);
    }
  };

  const handleManualLogin = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    const cleanId = identifier.trim();

    if (!cleanId) {
      nextErrors.identifier = 'Email atau nomor HP wajib diisi.';
    }
    if (!password) {
      nextErrors.password = 'Kata sandi wajib diisi.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');
    try {
      const result = await loginManual({ email: cleanId, password });
      if (!result?.user?.needsOnboarding) {
        setLoginSuccess(true);
        showToast('Berhasil masuk ke toko.', 'success');
        navigate('/', { replace: true });
      }
    } catch (err) {
      setSubmitError(err?.message || 'Email atau kata sandi tidak sesuai.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (event) => {
    event.preventDefault();
    if (!forgotEmail.trim()) {
      setForgotStatus('Masukkan alamat email terlebih dahulu.');
      return;
    }
    setForgotLoading(true);
    setForgotStatus('');
    try {
      const res = await authService.forgotPassword({ email: forgotEmail.trim() });
      setForgotStatus(
        res?.message || 'Jika email terdaftar, tautan reset kata sandi telah dikirim.',
      );
    } catch (err) {
      setForgotStatus(err?.message || 'Gagal memproses permintaan reset kata sandi.');
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <>
      <main className="min-h-dvh bg-background px-4 py-8 text-foreground">
        <div className="mx-auto flex w-full max-w-[420px] flex-col gap-5">
          {/* Header Identitas Lugas dengan Maskot Bebek W.A.R.V.I.S */}
          <header className="flex flex-col items-center gap-3 text-center">
            <JarvisMascot
              variant={needsOnboarding || loginSuccess ? 'happy' : 'idle'}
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

          {/* Kartu Akses Cepat Mode Demo (Paling Menonjol) */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <Badge variant="demo">DEMO</Badge>
                <span className="font-mono-code text-caption text-muted-foreground">
                  PIN demo: 123456
                </span>
              </div>
              <CardTitle className="mt-2">Coba langsung tanpa daftar</CardTitle>
              <CardDescription>
                Masuk dengan data warung contoh untuk menguji pencatatan suara, stok, kasbon, dan
                persetujuan PIN.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                type="button"
                variant="brand"
                loading={isEnteringDemo}
                disabled={isSubmitting}
                onClick={handleDemoLogin}
                className="w-full"
              >
                Masuk Mode Demo
              </Button>
            </CardContent>
          </Card>

          {/* Tab Switcher Autentikasi (Masuk / Daftar Toko) */}
          <div
            role="tablist"
            aria-label="Pilih mode autentikasi"
            className="flex min-h-12 w-full items-stretch overflow-hidden rounded-md border border-border bg-card"
          >
            <Link
              to="/login"
              role="tab"
              aria-selected="true"
              className="relative flex min-h-12 flex-1 items-center justify-center px-3 text-label font-semibold text-foreground"
            >
              Masuk
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-brand" aria-hidden="true" />
            </Link>
            <Link
              to="/register"
              role="tab"
              aria-selected="false"
              className="flex min-h-12 flex-1 items-center justify-center px-3 text-label text-muted-foreground transition-colors hover:text-foreground"
            >
              Daftar Toko
            </Link>
          </div>

          {/* Kartu Login Manual & Google OAuth */}
          <Card>
            <CardHeader>
              <CardTitle>Masuk ke Toko</CardTitle>
              <CardDescription>
                Gunakan akun Google atau email dan kata sandi pemilik warung.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Google OAuth 2.0 */}
              <GoogleAuthSection
                label="Masuk dengan Google"
                disabled={isSubmitting || isEnteringDemo}
              />

              {/* Pemisah */}
              <div className="relative flex items-center py-0.5">
                <div className="flex-1 border-t border-border" />
                <span className="px-3 text-caption text-muted-foreground">atau</span>
                <div className="flex-1 border-t border-border" />
              </div>

              {/* Form Login Manual */}
              <form onSubmit={handleManualLogin} className="space-y-4" noValidate>
                <div className="space-y-2">
                  <Label htmlFor="login-identifier">Email atau Nomor HP</Label>
                  <Input
                    id="login-identifier"
                    type="text"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, identifier: '' }));
                      setSubmitError('');
                    }}
                    placeholder="budi@warungberkah.id atau 0812..."
                    error={Boolean(fieldErrors.identifier)}
                    autoComplete="username"
                    disabled={isSubmitting || isEnteringDemo}
                  />
                  {fieldErrors.identifier ? (
                    <p role="alert" className="text-body-sm text-destructive">
                      {fieldErrors.identifier}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="login-password">Kata Sandi</Label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(identifier.includes('@') ? identifier : '');
                        setForgotStatus('');
                        setForgotOpen(true);
                      }}
                      className="inline-flex min-h-12 -my-3 items-center px-1 text-caption font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Lupa kata sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, password: '' }));
                        setSubmitError('');
                      }}
                      placeholder="Masukkan kata sandi"
                      error={Boolean(fieldErrors.password)}
                      autoComplete="current-password"
                      disabled={isSubmitting || isEnteringDemo}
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

                {submitError ? (
                  <p role="alert" className="text-body-sm font-medium text-destructive">
                    {submitError}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  variant="default"
                  loading={isSubmitting}
                  disabled={isEnteringDemo}
                  className="w-full"
                >
                  Masuk
                </Button>
              </form>

              <p className="text-caption text-muted-foreground">
                Akun contoh manual: <span className="font-mono-code">budi@warungberkah.id</span> ·
                sandi <span className="font-mono-code">password123</span>
              </p>
            </CardContent>
          </Card>

          {/* Banner Install PWA Kondisional */}
          {canInstall ? (
            <Card className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-label text-foreground">Pasang di Layar Utama</p>
                <p className="text-caption text-muted-foreground">
                  Buka W.A.R.V.I.S langsung dari beranda HP seperti aplikasi.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const accepted = await promptInstall();
                  if (accepted) showToast('Aplikasi dipasang ke layar utama.', 'success');
                }}
                className="shrink-0"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Pasang
              </Button>
            </Card>
          ) : null}

          {/* Tautan ke Register */}
          <p className="text-center text-body-sm text-muted-foreground">
            Belum punya akun?{' '}
            <Link
              to="/register"
              className="inline-flex min-h-12 items-center font-semibold text-foreground underline underline-offset-4"
            >
              Daftar sekarang
            </Link>
          </p>
        </div>
      </main>

      {/* Overlay Loading saat Menyiapkan Mode Demo */}
      {isEnteringDemo ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background">
          <JarvisLoader label="Menyiapkan data contoh warung..." size="md" />
        </div>
      ) : null}

      {/* Sheet Lupa Kata Sandi */}
      <Sheet open={forgotOpen} onOpenChange={setForgotOpen}>
        <SheetContent side="responsive" desktopWidth="md:w-[420px]" ariaLabel="Lupa kata sandi">
          <SheetHeader>
            <SheetTitle>Atur Ulang Kata Sandi</SheetTitle>
            <SheetDescription>
              Masukkan email akun pemilik warung untuk menerima tautan reset.
            </SheetDescription>
          </SheetHeader>
          <form onSubmit={handleForgotSubmit} className="flex flex-1 flex-col overflow-hidden">
            <SheetBody className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="forgot-email">Email</Label>
                <Input
                  id="forgot-email"
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="budi@warungberkah.id"
                  autoComplete="email"
                />
              </div>
              {forgotStatus ? (
                <p role="status" className="rounded-sm bg-muted p-3 text-body-sm text-foreground">
                  {forgotStatus}
                </p>
              ) : null}
            </SheetBody>
            <SheetFooter>
              <Button type="submit" variant="default" loading={forgotLoading} className="w-full">
                Kirim Tautan Reset
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* Modal Onboarding Wajib jika Google Akun Baru */}
      <OnboardingModal open={needsOnboarding} />
    </>
  );
}

export default LoginPage;
