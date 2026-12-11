import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Download, Eye, EyeOff, Mail } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { authService } from '@/services/api';
import { cn } from '@/lib/utils';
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
import { GoogleAuthSection } from '@/components/auth/GoogleAuthSection';
import { OnboardingModal } from '@/components/auth/OnboardingModal';
import { JarvisLoader, JarvisMascot } from '@/components/global/JarvisMascot';

const PROMO_SLIDES = [
  {
    titleLine1: 'Bicara Saja,',
    titleLine2: 'Warung Siap Dicatat.',
    subtitle: 'Sebut barang terjual, cukup konfirmasi "OK" untuk potong stok dan catat omzet.',
  },
  {
    titleLine1: 'Stok Menipis,',
    titleLine2: 'Jarvis Urus Restock.',
    subtitle: 'Hitung kecepatan jual, cocokkan supplier sektor, dan susun draf WA pesanan.',
  },
  {
    titleLine1: 'Buku Kasbon Rapi,',
    titleLine2: 'Tagih Tanpa Sungkan.',
    subtitle: 'Catat utang barang atau uang, pantau jatuh tempo, dan kirim tagihan WA sopan.',
  },
  {
    titleLine1: 'Pantau Untung',
    titleLine2: '& Cek Stok Terpandu.',
    subtitle: 'Tanya omzet, produk terlaris, stok mengendap, hingga stok opname lewat suara.',
  },
  {
    titleLine1: 'Jarvis Membantu,',
    titleLine2: 'Kendali Tetap di Anda.',
    subtitle: 'Aksi penting selalu butuh persetujuan Anda—terlindungi pratinjau & PIN 6 digit.',
  },
];

const EXTENDED_SLIDES = [...PROMO_SLIDES, PROMO_SLIDES[0]];

function MiniDuckIcon({ className }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn('h-5 w-5 shrink-0', className)}
    >
      <path
        d="M6.8 13.5C5.6 14.8 4.1 14.7 3.2 14c-.6.5-.5 1.8.4 3.3 1 1.7 3.1 2.7 5.7 2.7 3 0 5-1.3 5.3-3.4.2-1.6-.6-2.8-2.2-3.3H6.8Z"
        fill="currentColor"
      />
      <path
        d="M8.3 6.2C8.3 4.6 9.7 4 10.1 5.2c.5-.8 1.5-.5 1.4.8a4.1 4.1 0 1 1-3.2.2Z"
        fill="currentColor"
      />
      <path
        d="M14.1 9.4c1.5-.4 3.8-.2 4.5.7.4.6 0 1.5-.9 1.9-1.2.4-2.7.2-3.6-.3-.3-.7-.3-1.6 0-2.3Z"
        fill="#F55814"
      />
      <circle cx="11.9" cy="8.7" r="0.85" fill="#202022" />
    </svg>
  );
}

export function LoginPage({ initialMode }) {
  const { loginManual, registerManual, loginDemoMode, needsOnboarding } = useAuth();
  const { showToast } = useJarvis();
  const { canInstall, promptInstall } = usePwaInstall();
  const navigate = useNavigate();
  const location = useLocation();

  const routeMode = location.pathname === '/register' ? 'register' : 'login';
  const authMode = initialMode || routeMode;
  const isRegister = authMode === 'register';

  // State Login
  const [identifier, setIdentifier] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState({});
  const [submitError, setSubmitError] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isEnteringDemo, setIsEnteringDemo] = React.useState(false);
  const [loginSuccess, setLoginSuccess] = React.useState(false);

  // State Register
  const [ownerName, setOwnerName] = React.useState('');
  const [storeName, setStoreName] = React.useState('');
  const [regIdentifier, setRegIdentifier] = React.useState('');
  const [regPassword, setRegPassword] = React.useState('');
  const [regConfirmPassword, setRegConfirmPassword] = React.useState('');
  const [regPin, setRegPin] = React.useState('');
  const [showRegPassword, setShowRegPassword] = React.useState(false);
  const [regFieldErrors, setRegFieldErrors] = React.useState({});
  const [regSubmitError, setRegSubmitError] = React.useState('');
  const [isRegSubmitting, setIsRegSubmitting] = React.useState(false);

  // Tampilan mobile: 3 tombol bersih dulu pada tab Masuk, buka form email saat diklik
  const [mobileEmailOpen, setMobileEmailOpen] = React.useState(false);

  // Carousel otomatis looping untuk slogan/promosi (desktop & mobile)
  const [trackIndex, setTrackIndex] = React.useState(0);
  const [enableSlideTransition, setEnableSlideTransition] = React.useState(true);
  const [isSliderPaused, setIsSliderPaused] = React.useState(false);
  const [isDuckTalking, setIsDuckTalking] = React.useState(false);

  // Sheet Lupa Kata Sandi
  const [forgotOpen, setForgotOpen] = React.useState(false);
  const [forgotEmail, setForgotEmail] = React.useState('');
  const [forgotStatus, setForgotStatus] = React.useState('');
  const [forgotLoading, setForgotLoading] = React.useState(false);

  React.useEffect(() => {
    if (isSliderPaused) return undefined;
    let talkTimer = null;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setEnableSlideTransition(true);
      setTrackIndex((prev) => (prev >= PROMO_SLIDES.length ? 0 : prev + 1));
      setIsDuckTalking(true);
      if (talkTimer) clearTimeout(talkTimer);
      talkTimer = setTimeout(() => setIsDuckTalking(false), 950);
    }, 3800);
    return () => {
      clearInterval(interval);
      if (talkTimer) clearTimeout(talkTimer);
    };
  }, [isSliderPaused]);

  const handleSlideTransitionEnd = (event) => {
    if (event && event.target !== event.currentTarget) return;
    if (trackIndex === PROMO_SLIDES.length) {
      setEnableSlideTransition(false);
      setTrackIndex(0);
    }
  };

  const switchAuthMode = (targetMode) => {
    setSubmitError('');
    setRegSubmitError('');
    if (targetMode === 'register') {
      if (location.pathname !== '/register') navigate('/register');
    } else {
      setMobileEmailOpen(false);
      if (location.pathname !== '/login') navigate('/login');
    }
  };

  const clearRegFieldError = (key) => {
    setRegFieldErrors((prev) => ({ ...prev, [key]: '' }));
    setRegSubmitError('');
  };

  const handleDemoLogin = async () => {
    if (isEnteringDemo || isSubmitting || isRegSubmitting) return;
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

  const handleRegisterSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};

    if (!ownerName.trim()) {
      nextErrors.ownerName = 'Nama pemilik wajib diisi.';
    }
    if (!storeName.trim()) {
      nextErrors.storeName = 'Nama warung wajib diisi.';
    }
    if (!regIdentifier.trim()) {
      nextErrors.identifier = 'Email atau nomor HP wajib diisi.';
    }
    if (!regPassword) {
      nextErrors.password = 'Kata sandi wajib diisi.';
    } else if (regPassword.length < 8) {
      nextErrors.password = 'Kata sandi minimal 8 karakter.';
    }
    if (regConfirmPassword !== regPassword) {
      nextErrors.confirmPassword = 'Konfirmasi kata sandi tidak sama.';
    }
    if (!/^\d{6}$/.test(regPin)) {
      nextErrors.pin = 'PIN keamanan harus terdiri dari tepat 6 digit angka.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setRegFieldErrors(nextErrors);
      return;
    }

    setIsRegSubmitting(true);
    setRegSubmitError('');
    try {
      await registerManual({
        ownerName: ownerName.trim(),
        storeName: storeName.trim(),
        email: regIdentifier.trim(),
        password: regPassword,
        pin: regPin,
      });
      showToast('Akun warung berhasil dibuat.', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      setRegSubmitError(err?.message || 'Gagal membuat akun warung. Silakan coba lagi.');
    } finally {
      setIsRegSubmitting(false);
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

  const mascotVariant = needsOnboarding || loginSuccess ? 'happy' : 'idle';
  const mobileMascotVariant =
    needsOnboarding || loginSuccess ? 'happy' : isDuckTalking ? 'speaking' : 'idle';
  const anyBusy = isSubmitting || isRegSubmitting || isEnteringDemo;

  const renderLoginForm = (isDesktopView = false) => (
    <form onSubmit={handleManualLogin} className="space-y-3.5" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor={isDesktopView ? 'login-identifier-desktop' : 'login-identifier-mobile'} className="lg:sr-only">
          Email atau Nomor HP
        </Label>
        <Input
          id={isDesktopView ? 'login-identifier-desktop' : 'login-identifier-mobile'}
          type="text"
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value);
            setFieldErrors((prev) => ({ ...prev, identifier: '' }));
            setSubmitError('');
          }}
          placeholder="Email atau nomor HP"
          error={Boolean(fieldErrors.identifier)}
          autoComplete="username"
          disabled={anyBusy}
          className="h-12 rounded-xl"
        />
        {fieldErrors.identifier ? (
          <p role="alert" className="text-body-sm text-destructive">
            {fieldErrors.identifier}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={isDesktopView ? 'login-password-desktop' : 'login-password-mobile'} className="lg:sr-only">
          Kata Sandi
        </Label>
        <div className="relative">
          <Input
            id={isDesktopView ? 'login-password-desktop' : 'login-password-mobile'}
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setFieldErrors((prev) => ({ ...prev, password: '' }));
              setSubmitError('');
            }}
            placeholder="Kata sandi"
            error={Boolean(fieldErrors.password)}
            autoComplete="current-password"
            disabled={anyBusy}
            className="h-12 rounded-xl pr-12"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            className="absolute top-0 right-0 inline-flex h-12 w-12 items-center justify-center rounded-xl text-[#66645E] hover:text-[#202022] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

      <div className="flex items-center justify-between text-caption">
        <button
          type="button"
          onClick={() => {
            setIdentifier('budi@warungberkah.id');
            setPassword('password123');
            setFieldErrors({});
            setSubmitError('');
          }}
          className="font-medium text-[#66645E] underline-offset-4 hover:text-[#202022] hover:underline"
        >
          Isi akun contoh
        </button>

        <button
          type="button"
          onClick={() => {
            setForgotEmail(identifier.includes('@') ? identifier : '');
            setForgotStatus('');
            setForgotOpen(true);
          }}
          className="font-semibold text-[#66645E] underline-offset-4 hover:text-[#202022] hover:underline"
        >
          Lupa kata sandi?
        </button>
      </div>

      {submitError ? (
        <p role="alert" className="text-body-sm font-medium text-destructive">
          {submitError}
        </p>
      ) : null}

      <Button
        type="submit"
        variant="brand"
        loading={isSubmitting}
        disabled={isEnteringDemo || isRegSubmitting}
        className="h-12 w-full rounded-xl text-body"
      >
        Masuk ke Toko
      </Button>
    </form>
  );

  const renderRegisterForm = (prefix = 'reg', compact = false) => (
    <form onSubmit={handleRegisterSubmit} className={compact ? 'space-y-2.5' : 'space-y-3'} noValidate>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${prefix}-owner`} className="text-caption text-[#66645E]">
            Nama Pemilik
          </Label>
          <Input
            id={`${prefix}-owner`}
            type="text"
            value={ownerName}
            onChange={(e) => {
              setOwnerName(e.target.value);
              clearRegFieldError('ownerName');
            }}
            placeholder="Pak Budi"
            error={Boolean(regFieldErrors.ownerName)}
            autoComplete="name"
            disabled={anyBusy}
            className="h-10 rounded-xl bg-white text-body-sm"
          />
          {regFieldErrors.ownerName ? (
            <p role="alert" className="text-[11px] leading-tight text-destructive">
              {regFieldErrors.ownerName}
            </p>
          ) : null}
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${prefix}-store`} className="text-caption text-[#66645E]">
            Nama Warung
          </Label>
          <Input
            id={`${prefix}-store`}
            type="text"
            value={storeName}
            onChange={(e) => {
              setStoreName(e.target.value);
              clearRegFieldError('storeName');
            }}
            placeholder="Warung Berkah"
            error={Boolean(regFieldErrors.storeName)}
            autoComplete="organization"
            disabled={anyBusy}
            className="h-10 rounded-xl bg-white text-body-sm"
          />
          {regFieldErrors.storeName ? (
            <p role="alert" className="text-[11px] leading-tight text-destructive">
              {regFieldErrors.storeName}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor={`${prefix}-identifier`} className="text-caption text-[#66645E]">
          Email atau Nomor HP
        </Label>
        <Input
          id={`${prefix}-identifier`}
          type="text"
          value={regIdentifier}
          onChange={(e) => {
            setRegIdentifier(e.target.value);
            clearRegFieldError('identifier');
          }}
          placeholder="nama@email.com atau 0812..."
          error={Boolean(regFieldErrors.identifier)}
          autoComplete="username"
          disabled={anyBusy}
          className="h-10 rounded-xl bg-white text-body-sm"
        />
        {regFieldErrors.identifier ? (
          <p role="alert" className="text-[11px] leading-tight text-destructive">
            {regFieldErrors.identifier}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${prefix}-password`} className="text-caption text-[#66645E]">
            Kata Sandi
          </Label>
          <div className="relative">
            <Input
              id={`${prefix}-password`}
              type={showRegPassword ? 'text' : 'password'}
              value={regPassword}
              onChange={(e) => {
                setRegPassword(e.target.value);
                clearRegFieldError('password');
              }}
              placeholder="Min. 8 karakter"
              error={Boolean(regFieldErrors.password)}
              autoComplete="new-password"
              disabled={anyBusy}
              className="h-10 rounded-xl bg-white pr-10 text-body-sm"
            />
            <button
              type="button"
              onClick={() => setShowRegPassword((prev) => !prev)}
              aria-label={showRegPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              className="absolute top-0 right-0 inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#66645E] hover:text-[#202022]"
            >
              {showRegPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {regFieldErrors.password ? (
            <p role="alert" className="text-[11px] leading-tight text-destructive">
              {regFieldErrors.password}
            </p>
          ) : null}
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${prefix}-confirm`} className="text-caption text-[#66645E]">
            Konfirmasi Sandi
          </Label>
          <Input
            id={`${prefix}-confirm`}
            type={showRegPassword ? 'text' : 'password'}
            value={regConfirmPassword}
            onChange={(e) => {
              setRegConfirmPassword(e.target.value);
              clearRegFieldError('confirmPassword');
            }}
            placeholder="Ulangi sandi"
            error={Boolean(regFieldErrors.confirmPassword)}
            autoComplete="new-password"
            disabled={anyBusy}
            className="h-10 rounded-xl bg-white text-body-sm"
          />
          {regFieldErrors.confirmPassword ? (
            <p role="alert" className="text-[11px] leading-tight text-destructive">
              {regFieldErrors.confirmPassword}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`${prefix}-pin`} className="text-caption text-[#66645E]">
            PIN Keamanan 6 Digit
          </Label>
          <span className="text-[11px] text-[#66645E]">Untuk konfirmasi WA &amp; hapus data</span>
        </div>
        <Input
          id={`${prefix}-pin`}
          type="password"
          inputMode="numeric"
          maxLength={6}
          value={regPin}
          onChange={(e) => {
            const numericOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
            setRegPin(numericOnly);
            clearRegFieldError('pin');
          }}
          placeholder="••••••"
          error={Boolean(regFieldErrors.pin)}
          autoComplete="new-password"
          disabled={anyBusy}
          className="h-10 rounded-xl bg-white font-mono-code text-body-sm tracking-widest"
        />
        {regFieldErrors.pin ? (
          <p role="alert" className="text-[11px] leading-tight text-destructive">
            {regFieldErrors.pin}
          </p>
        ) : null}
      </div>

      {regSubmitError ? (
        <p role="alert" className="text-body-sm font-medium text-destructive">
          {regSubmitError}
        </p>
      ) : null}

      <Button
        type="submit"
        variant="brand"
        loading={isRegSubmitting}
        disabled={isEnteringDemo || isSubmitting}
        className="mt-1 h-11 w-full rounded-xl text-body"
      >
        Daftar &amp; Buka Toko
      </Button>
    </form>
  );

  return (
    <>
      <main className="min-h-dvh w-full bg-white text-foreground sm:flex sm:items-center sm:justify-center sm:bg-[#FBFAF6] sm:p-6 lg:block lg:bg-white lg:p-0">
        <div
          className={cn(
            'flex min-h-dvh w-full flex-col justify-between bg-white',
            'sm:min-h-[680px] sm:max-w-[420px] sm:overflow-hidden sm:rounded-[32px] sm:border sm:border-[#E5E2DC]',
            'lg:grid lg:min-h-dvh lg:max-w-none lg:grid-cols-12 lg:rounded-none lg:border-0 lg:p-0',
          )}
        >
          {/* =====================================================================
              PANEL KIRI (Desktop Full 50%) / HERO ATAS (Mobile):
              - Gradasi bersih Oranye -> Putih + titik-titik kecil memudar ke bawah
              - Desktop: slider slogan otomatis looping
              - Mobile: header minimalis + headline singkat + maskot bebek polos
             ===================================================================== */}
          <section
            aria-label="Visual W.A.R.V.I.S"
            className={cn(
              'relative flex flex-1 flex-col justify-between overflow-hidden px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-12',
              'lg:col-span-6 lg:min-h-dvh lg:rounded-none lg:py-9 lg:pr-24 lg:pl-11 xl:pr-28 xl:pl-14',
            )}
          >
            <div
              aria-hidden="true"
              className="login-hero-gradient pointer-events-none absolute inset-0 z-0"
            />
            <div
              aria-hidden="true"
              className="login-micro-dots pointer-events-none absolute inset-0 z-[1]"
            />
            <div
              aria-hidden="true"
              className="login-micro-dots-light pointer-events-none absolute inset-0 z-[1]"
            />

            {/* Pemisah Gelombang Organik Oranye -> Putih (Desktop) agar tidak patah lurus */}
            <svg
              aria-hidden="true"
              viewBox="0 0 120 1000"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-y-0 right-0 z-[5] hidden h-full w-24 lg:block xl:w-28"
            >
              <path
                d="M 52 0 C 8 220, 88 440, 36 680 C 8 830, 50 935, 24 1000 L 120 1000 L 120 0 Z"
                fill="rgba(255, 241, 235, 0.55)"
              />
              <path
                d="M 76 0 C 32 230, 106 450, 54 700 C 26 845, 68 940, 44 1000 L 120 1000 L 120 0 Z"
                fill="#FDFBF8"
              />
            </svg>

            {/* Top Bar Minimalis */}
            <header className="relative z-10 flex items-center justify-between">
              <span className="text-body-sm font-semibold text-white/95 lg:hidden">ID</span>

              <div className="hidden items-center gap-2.5 lg:flex">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/20 font-mono-code text-body-sm font-bold text-white backdrop-blur-2xs">
                  W
                </span>
                <span className="text-[20px] font-bold tracking-tight text-white">
                  W.A.R.V.I.S
                </span>
              </div>

              <span className="text-[20px] font-bold tracking-tight text-white lg:hidden">
                W.A.R.V.I.S
              </span>

              <button
                type="button"
                disabled={anyBusy}
                onClick={handleDemoLogin}
                className="text-body-sm font-semibold text-white/95 transition-opacity hover:opacity-80 disabled:opacity-50 lg:inline-flex lg:items-center lg:gap-1.5 lg:rounded-full lg:bg-white/20 lg:px-4 lg:py-1.5 lg:text-caption lg:text-white lg:hover:bg-white/30 lg:hover:opacity-100"
              >
                <span className="lg:hidden">Demo</span>
                <span className="hidden lg:inline">Mode Demo</span>
                <ArrowRight className="hidden h-3.5 w-3.5 lg:inline" aria-hidden="true" />
              </button>
            </header>

            {/* Konten Tengah Mobile: Bebek di Kiri + Teks Otomatis Polos di Kanan (Tanpa Bubble, ala Desktop) */}
            <div
              className={cn(
                'relative z-10 my-auto flex items-center gap-4 lg:hidden',
                isRegister ? 'py-4' : 'py-8',
              )}
            >
              {/* Maskot Bebek di Kiri menghadap teks di kanan */}
              <div className="relative shrink-0 translate-y-1.5">
                <JarvisMascot
                  variant={mobileMascotVariant}
                  size="xl"
                  className={cn(
                    'drop-shadow-[0_10px_20px_rgba(184,59,6,0.18)]',
                    isRegister ? 'h-20 w-20' : 'h-24 w-24 sm:h-[104px] sm:w-[104px]',
                  )}
                />
                {/* Lengkungan Gelombang Suara Putih sejajar tepat di depan paruh bebek */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 18 32"
                  fill="none"
                  className="pointer-events-none absolute top-[28%] -right-2 h-7 w-4 text-white/90"
                >
                  <path
                    d="M3 10C6.5 13 6.5 19 3 22"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M9 6C14.5 11.5 14.5 20.5 9 26"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    className={
                      isDuckTalking
                        ? 'opacity-100 transition-opacity duration-300'
                        : 'opacity-45 transition-opacity duration-300'
                    }
                  />
                </svg>
              </div>

              {/* Teks Slogan Otomatis Polos di Pinggir Kanan (Tanpa Bubble, Gaya Desktop) */}
              <div className="min-w-0 flex-1 overflow-hidden">
                <div
                  onTransitionEnd={handleSlideTransitionEnd}
                  style={{ transform: `translate3d(-${trackIndex * 100}%, 0, 0)` }}
                  className={cn(
                    'flex w-full',
                    enableSlideTransition &&
                      'transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  )}
                >
                  {EXTENDED_SLIDES.map((slide, idx) => (
                    <div
                      key={`mobile-${slide.titleLine1}-${idx}`}
                      aria-hidden={idx !== trackIndex}
                      className="w-full shrink-0 pl-1 text-left select-none"
                    >
                      <p className="text-[22px] leading-[1.16] font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(160,44,0,0.16)] sm:text-[25px]">
                        {slide.titleLine1}
                        <br />
                        {slide.titleLine2}
                      </p>
                      <p className="mt-2 text-[13px] leading-relaxed font-medium text-white/90 sm:text-[14px]">
                        {slide.subtitle}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Carousel Slogan Otomatis Looping Desktop — Posisi Kiri Tengah Tanpa Bar Indikator */}
            <div
              onMouseEnter={() => setIsSliderPaused(true)}
              onMouseLeave={() => setIsSliderPaused(false)}
              className="relative z-10 my-auto hidden w-full max-w-[460px] pb-16 text-left lg:block"
            >
              <div className="w-full overflow-hidden">
                <div
                  onTransitionEnd={handleSlideTransitionEnd}
                  style={{ transform: `translate3d(-${trackIndex * 100}%, 0, 0)` }}
                  className={cn(
                    'flex w-full',
                    enableSlideTransition &&
                      'transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  )}
                >
                  {EXTENDED_SLIDES.map((slide, idx) => (
                    <div
                      key={`${slide.titleLine1}-${idx}`}
                      aria-hidden={idx !== trackIndex}
                      className="w-full shrink-0 pr-3 select-none"
                    >
                      <p className="text-[34px] leading-[1.15] font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(160,44,0,0.16)] xl:text-[42px]">
                        {slide.titleLine1}
                        <br />
                        {slide.titleLine2}
                      </p>
                      <p className="mt-3.5 max-w-[380px] text-[15px] leading-relaxed font-medium text-white/90 xl:text-[16px]">
                        {slide.subtitle}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* =====================================================================
              PANEL KANAN (Desktop) / SHEET PUTIH BAWAH (Mobile)
             ===================================================================== */}
          <section
            aria-label="Autentikasi akun warung"
            className={cn(
              'relative z-20 -mt-6 flex flex-col rounded-t-[28px] bg-white px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(32,32,34,0.06)]',
              'lg:col-span-6 lg:mt-0 lg:items-center lg:justify-center lg:rounded-none lg:bg-[#FDFBF8] lg:px-10 lg:py-8 lg:shadow-none',
            )}
          >
            {/* =========================================================
                1. MOBILE (< lg): Tetap bersih, mendukung Login & Register
               ========================================================= */}
            <div className="w-full lg:hidden">
              {isRegister ? (
                <div className="animate-fade-in">
                  <div className="mb-4 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => switchAuthMode('login')}
                      className="inline-flex min-h-10 items-center gap-1.5 text-body-sm font-semibold text-[#66645E] hover:text-[#202022]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Masuk
                    </button>
                    <span className="text-body-sm font-bold text-[#202022]">Daftar Toko</span>
                  </div>

                  <div className="mb-3">
                    <GoogleAuthSection
                      label="Daftar dengan Google"
                      disabled={anyBusy}
                      iconPosition="left"
                      buttonClassName="h-12 rounded-2xl border-[#E5E2DC] bg-white text-body-sm font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                    />
                    <div className="relative my-3 flex items-center">
                      <div className="flex-1 border-t border-[#E5E2DC]" />
                      <span className="px-3 text-caption text-[#66645E]">atau</span>
                      <div className="flex-1 border-t border-[#E5E2DC]" />
                    </div>
                  </div>

                  {renderRegisterForm('reg-mobile')}

                  <p className="mt-4 text-center text-body-sm text-[#66645E]">
                    Sudah punya akun?{' '}
                    <button
                      type="button"
                      onClick={() => switchAuthMode('login')}
                      className="font-semibold text-[#F55814] hover:underline"
                    >
                      Masuk di sini
                    </button>
                  </p>
                </div>
              ) : !mobileEmailOpen ? (
                <div className="flex flex-col gap-3">
                  <Button
                    type="button"
                    variant="default"
                    loading={isEnteringDemo}
                    disabled={isSubmitting || isRegSubmitting}
                    onClick={handleDemoLogin}
                    className="relative min-h-[52px] w-full rounded-2xl bg-[#202022] px-12 text-body font-semibold text-white hover:bg-[#363639]"
                  >
                    {!isEnteringDemo ? (
                      <span className="absolute left-4 inline-flex items-center justify-center text-white">
                        <MiniDuckIcon />
                      </span>
                    ) : null}
                    <span>Masuk Mode Demo</span>
                  </Button>

                  <GoogleAuthSection
                    label="Lanjutkan dengan Google"
                    disabled={anyBusy}
                    iconPosition="left"
                    buttonClassName="min-h-[52px] rounded-2xl border-[#E5E2DC] bg-white text-body font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                  />

                  <Button
                    type="button"
                    variant="outline"
                    disabled={anyBusy}
                    onClick={() => setMobileEmailOpen(true)}
                    className="relative min-h-[52px] w-full rounded-2xl border-[#E5E2DC] bg-white px-12 text-body font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                  >
                    <span className="absolute left-4 inline-flex items-center justify-center text-[#202022]">
                      <Mail className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>Lanjutkan dengan Email</span>
                  </Button>

                  {submitError ? (
                    <p role="alert" className="pt-1 text-center text-body-sm text-destructive">
                      {submitError}
                    </p>
                  ) : null}

                  <div className="mt-3 space-y-1.5 text-center">
                    <p className="text-body-sm text-[#66645E]">
                      Belum punya akun?{' '}
                      <button
                        type="button"
                        onClick={() => switchAuthMode('register')}
                        className="font-semibold text-[#F55814] hover:underline"
                      >
                        Daftar Toko
                      </button>
                    </p>
                    <p className="text-caption text-[#66645E]/80">
                      PIN Mode Demo: <span className="font-mono-code">123456</span>
                    </p>
                  </div>
                </div>
              ) : (
                <div className="animate-fade-in">
                  <div className="mb-4 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileEmailOpen(false);
                        setSubmitError('');
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 text-body-sm font-semibold text-[#66645E] hover:text-[#202022]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Kembali
                    </button>
                    <span className="text-body-sm font-semibold text-[#202022]">
                      Masuk dengan Email
                    </span>
                  </div>

                  {renderLoginForm(false)}
                </div>
              )}
            </div>

            {/* =========================================================
                2. DESKTOP (>= lg): Folder-Tab Card Saling Tumpang Tindih
                   - Sudut tab & card menyatu rapi tanpa celah
                   - Shadow halus & ringan (tanpa lapisan abu-abu tebal)
               ========================================================= */}
            <div className="hidden w-full max-w-[440px] lg:block">
              <div className="relative w-full">
                {/* Strip Tab Folder di Atas Kartu (L = Masuk, R = Daftar Toko) */}
                <div
                  role="tablist"
                  aria-label="Pilih mode autentikasi"
                  className="relative flex items-end"
                >
                  {/* Tab Kiri (L): Masuk */}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!isRegister}
                    onClick={() => switchAuthMode('login')}
                    className={cn(
                      'relative flex items-center justify-center border border-b-0 border-[#E5E2DC] transition-all duration-200 focus-visible:outline-none',
                      !isRegister
                        ? 'z-30 h-11 min-w-[144px] rounded-t-[18px] bg-[#FEE8DE] px-7 text-body-sm font-bold text-[#202022]'
                        : 'z-10 -mb-5 h-[58px] min-w-[132px] rounded-tl-[18px] rounded-tr-[14px] bg-[#F2EFE9] pr-9 pb-5 pl-6 text-body-sm font-semibold text-[#66645E] hover:bg-[#EAE6DF] hover:text-[#202022]',
                    )}
                  >
                    <span className="relative z-10">Masuk</span>
                    {!isRegister ? (
                      <span
                        aria-hidden="true"
                        className="absolute right-0 -bottom-[2px] left-0 z-10 h-[3px] bg-[#FEE8DE]"
                      />
                    ) : null}
                  </button>

                  {/* Tab Kanan (R): Daftar Toko (overlap -ml-3 dengan Tab Kiri) */}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isRegister}
                    onClick={() => switchAuthMode('register')}
                    className={cn(
                      'relative -ml-3 flex items-center justify-center border border-b-0 border-[#E5E2DC] transition-all duration-200 focus-visible:outline-none',
                      isRegister
                        ? 'z-30 h-11 min-w-[162px] rounded-t-[18px] bg-[#FEE8DE] px-7 text-body-sm font-bold text-[#202022]'
                        : 'z-10 -mb-5 h-[58px] min-w-[152px] rounded-tl-[14px] rounded-tr-[18px] bg-[#F2EFE9] pr-6 pb-5 pl-8 text-body-sm font-semibold text-[#66645E] hover:bg-[#EAE6DF] hover:text-[#202022]',
                    )}
                  >
                    <span className="relative z-10">Daftar Toko</span>
                    {isRegister ? (
                      <span
                        aria-hidden="true"
                        className="absolute right-0 -bottom-[2px] left-0 z-10 h-[3px] bg-[#FEE8DE]"
                      />
                    ) : null}
                  </button>
                </div>

                {/* Badan Kartu Utama: Warna Background & Dot Grid Gambar ke-3 + Shadow Halus */}
                <div
                  className={cn(
                    'relative z-20 overflow-hidden border border-[#E5E2DC] bg-white shadow-[0_8px_22px_-6px_rgba(32,32,34,0.08),0_2px_6px_-2px_rgba(32,32,34,0.04)] transition-[border-radius] duration-300',
                    !isRegister
                      ? 'rounded-tl-none rounded-tr-[20px] rounded-b-[20px]'
                      : 'rounded-tl-[20px] rounded-tr-[20px] rounded-b-[20px]',
                  )}
                >
                  {/* Layer Background Gambar ke-3 (Gradasi Oranye Lembut + Dot Grid) */}
                  <div
                    aria-hidden="true"
                    className="auth-card-gradient pointer-events-none absolute inset-0 z-0"
                  />
                  <div
                    aria-hidden="true"
                    className="jarvis-command-dots pointer-events-none absolute inset-0 z-[1]"
                  />

                  {/* Track Horizontal Halus untuk Transisi Login <-> Register tanpa Lompatan Ukuran */}
                  <div
                    style={{
                      transform: isRegister ? 'translate3d(-50%, 0, 0)' : 'translate3d(0, 0, 0)',
                    }}
                    className="relative z-10 flex w-[200%] items-stretch transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  >
                    {/* Panel 1: Login (Masuk ke toko) */}
                    <div
                      aria-hidden={isRegister}
                      inert={isRegister ? true : undefined}
                      className={cn(
                        'flex min-h-[528px] w-1/2 shrink-0 flex-col justify-between p-7 transition-opacity duration-200',
                        isRegister ? 'pointer-events-none opacity-0' : 'opacity-100',
                      )}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h1 className="text-[26px] leading-tight font-bold tracking-tight text-[#202022]">
                            Masuk ke toko
                          </h1>
                          <p className="mt-1 text-body-sm text-[#66645E]">
                            Kelola transaksi &amp; stok warung Anda.
                          </p>
                        </div>
                        <JarvisMascot variant={mascotVariant} size="sm" />
                      </div>

                      <div className="my-auto py-4">
                        {renderLoginForm(true)}
                      </div>

                      <div>
                        <div className="relative flex items-center">
                          <div className="flex-1 border-t border-[#E5E2DC]" />
                          <span className="px-3 text-caption text-[#66645E]">Atau masuk dengan</span>
                          <div className="flex-1 border-t border-[#E5E2DC]" />
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-3">
                          <GoogleAuthSection
                            label="Google"
                            disabled={anyBusy}
                            buttonClassName="h-11 rounded-xl border-[#E5E2DC] bg-white text-body-sm font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                          />

                          <Button
                            type="button"
                            variant="outline"
                            loading={isEnteringDemo}
                            disabled={isSubmitting || isRegSubmitting}
                            onClick={handleDemoLogin}
                            className="h-11 rounded-xl border-[#E5E2DC] bg-white text-body-sm font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                          >
                            {!isEnteringDemo ? <MiniDuckIcon className="text-[#202022]" /> : null}
                            <span>Mode Demo</span>
                          </Button>
                        </div>

                        <p className="mt-3 text-center text-caption text-[#66645E]/80">
                          PIN Mode Demo: <span className="font-mono-code">123456</span>
                        </p>
                      </div>
                    </div>

                    {/* Panel 2: Register (Daftar toko baru) */}
                    <div
                      aria-hidden={!isRegister}
                      inert={!isRegister ? true : undefined}
                      className={cn(
                        'flex min-h-[528px] w-1/2 shrink-0 flex-col justify-between p-7 transition-opacity duration-200',
                        !isRegister ? 'pointer-events-none opacity-0' : 'opacity-100',
                      )}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h1 className="text-[26px] leading-tight font-bold tracking-tight text-[#202022]">
                            Daftar toko baru
                          </h1>
                          <p className="mt-1 text-body-sm text-[#66645E]">
                            Siapkan nama warung &amp; PIN 6 digit.
                          </p>
                        </div>
                        <JarvisMascot variant={mascotVariant} size="sm" />
                      </div>

                      <div className="mt-3">
                        <GoogleAuthSection
                          label="Daftar dengan Google"
                          disabled={anyBusy}
                          buttonClassName="h-10 rounded-xl border-[#E5E2DC] bg-white text-body-sm font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                        />

                        <div className="relative my-2.5 flex items-center">
                          <div className="flex-1 border-t border-[#E5E2DC]" />
                          <span className="px-3 text-caption text-[#66645E]">atau isi data</span>
                          <div className="flex-1 border-t border-[#E5E2DC]" />
                        </div>
                      </div>

                      {renderRegisterForm('reg-desktop', true)}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Banner Install PWA Kondisional */}
            {canInstall ? (
              <div className="mt-4 flex w-full max-w-[440px] items-center justify-between gap-3 rounded-xl border border-[#E5E2DC] bg-[#FBFAF6] px-3.5 py-2.5">
                <p className="truncate text-caption font-medium text-[#202022]">
                  Pasang aplikasi di layar utama
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  onClick={async () => {
                    const accepted = await promptInstall();
                    if (accepted) showToast('Aplikasi dipasang ke layar utama.', 'success');
                  }}
                  className="shrink-0 rounded-lg"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Pasang
                </Button>
              </div>
            ) : null}
          </section>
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
