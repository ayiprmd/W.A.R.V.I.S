import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Eye, EyeOff, Mail } from 'lucide-react';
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
import { JarvisMascot } from '@/components/global/JarvisMascot';
import { AppShellSkeleton } from '@/components/ui/PageSkeleton';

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
    subtitle: 'Aksi penting selalu butuh persetujuan Anda, terlindungi pratinjau & PIN 6 digit.',
  },
];

const EXTENDED_SLIDES = [...PROMO_SLIDES, PROMO_SLIDES[0]];

// == Helper Matematika Kurva Organic Morphing Blob (Normalized objectBoundingBox 0..1) ==
const BLOB_MORPH_DURATION_MS = 940;

// Titik kontrol kurva organik saat blob berada di sisi KIRI (mode Login: tepi kanan bergelombang)
const LEFT_FLUSH_EDGE = {
  xTop: -0.04,
  c1x: -0.04,
  c2x: -0.04,
  xMid: -0.04,
  c4x: -0.04,
  xBot: -0.04,
};

const LOGIN_RIGHT_WAVE = {
  xTop: 0.43,
  c1x: 0.47,
  c2x: 0.585,
  xMid: 0.515,
  c4x: 0.445,
  xBot: 0.495,
};

// Titik kontrol kurva organik saat blob berada di sisi KANAN (mode Register: cermin horizontal)
const REGISTER_LEFT_WAVE = {
  xTop: 1 - LOGIN_RIGHT_WAVE.xTop,
  c1x: 1 - LOGIN_RIGHT_WAVE.c1x,
  c2x: 1 - LOGIN_RIGHT_WAVE.c2x,
  xMid: 1 - LOGIN_RIGHT_WAVE.xMid,
  c4x: 1 - LOGIN_RIGHT_WAVE.c4x,
  xBot: 1 - LOGIN_RIGHT_WAVE.xBot,
};

const RIGHT_FLUSH_EDGE = {
  xTop: 1.04,
  c1x: 1.04,
  c2x: 1.04,
  xMid: 1.04,
  c4x: 1.04,
  xBot: 1.04,
};

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeInOutQuart(t) {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

function interpolateEdge(edgeA, edgeB, t, bellyOffset = 0, rimOffset = 0) {
  const xTop = lerp(edgeA.xTop, edgeB.xTop, t) + rimOffset + bellyOffset * 0.22;
  const c1x = lerp(edgeA.c1x, edgeB.c1x, t) + rimOffset + bellyOffset * 0.65;
  const c2x = lerp(edgeA.c2x, edgeB.c2x, t) + rimOffset + bellyOffset * 1.05;
  const xMid = lerp(edgeA.xMid, edgeB.xMid, t) + rimOffset + bellyOffset * 0.92;
  // Jaga kontinuitas tangen C1 pada titik belok tengah (y = 0.52) agar lekukan selalu organik halus
  const c3x = 2 * xMid - c2x;
  const c4x = lerp(edgeA.c4x, edgeB.c4x, t) + rimOffset + bellyOffset * 0.55;
  const xBot = lerp(edgeA.xBot, edgeB.xBot, t) + rimOffset + bellyOffset * 0.25;

  return { xTop, c1x, c2x, xMid, c3x, c4x, xBot };
}

function formatEdgeToClosedBlobPath(L, R) {
  const f = (n) => n.toFixed(4);
  return [
    `M ${f(L.xTop)} -0.02`,
    `C ${f(L.c1x)} 0.16, ${f(L.c2x)} 0.34, ${f(L.xMid)} 0.52`,
    `C ${f(L.c3x)} 0.70, ${f(L.c4x)} 0.86, ${f(L.xBot)} 1.02`,
    `L ${f(R.xBot)} 1.02`,
    `C ${f(R.c4x)} 0.86, ${f(R.c3x)} 0.70, ${f(R.xMid)} 0.52`,
    `C ${f(R.c2x)} 0.34, ${f(R.c1x)} 0.16, ${f(R.xTop)} -0.02`,
    'Z',
  ].join(' ');
}

/**
 * Menghasilkan path SVG tertutup untuk efek liquid/organic blob morphing antara sisi Kiri (u=0)
 * dan sisi Kanan (u=1). Saat bergerak, tepi depan meluncur lebih dulu sementara tepi belakang
 * meregang kental (efek melt) sebelum menyatu halus di sisi seberang.
 */
function buildMorphingBlobPath(fromU, toU, rawProgress, isTrail = false) {
  const p = isTrail ? clamp01((rawProgress - 0.075) / 0.925) : clamp01(rawProgress);

  // Kondisi diam (awal atau selesai transisi)
  if (p >= 0.999 || Math.abs(toU - fromU) < 0.001) {
    const settledRight = toU >= 0.5;
    if (!settledRight) {
      const L = interpolateEdge(LEFT_FLUSH_EDGE, LEFT_FLUSH_EDGE, 1);
      const R = interpolateEdge(LOGIN_RIGHT_WAVE, LOGIN_RIGHT_WAVE, 1, 0, isTrail ? 0.016 : 0);
      return formatEdgeToClosedBlobPath(L, R);
    }
    const L = interpolateEdge(REGISTER_LEFT_WAVE, REGISTER_LEFT_WAVE, 1, 0, isTrail ? -0.016 : 0);
    const R = interpolateEdge(RIGHT_FLUSH_EDGE, RIGHT_FLUSH_EDGE, 1);
    return formatEdgeToClosedBlobPath(L, R);
  }

  const movingRight = toU > fromU;

  if (movingRight) {
    // Login (Kiri) -> Register (Kanan): kedua tepi berakselerasi lembut dari kecepatan 0 (tanpa hentakan awal)
    const pLead = easeInOutCubic(clamp01(p / 0.84));
    const pTrail = easeInOutQuart(clamp01((p - 0.14) / 0.86));
    const tLead = lerp(fromU, toU, pLead);
    const tTrail = lerp(fromU, toU, pTrail);
    const leadSurge = Math.sin(Math.PI * pLead) * 0.115;
    const trailViscous = -Math.sin(Math.PI * pTrail) * 0.085;
    const rimL = isTrail ? lerp(0, -0.016, tTrail) : 0;
    const rimR = isTrail ? lerp(0.016, 0, tLead) : 0;

    const L = interpolateEdge(LEFT_FLUSH_EDGE, REGISTER_LEFT_WAVE, tTrail, trailViscous, rimL);
    const R = interpolateEdge(LOGIN_RIGHT_WAVE, RIGHT_FLUSH_EDGE, tLead, leadSurge, rimR);
    return formatEdgeToClosedBlobPath(L, R);
  }

  // Register (Kanan) -> Login (Kiri): cermin simetris dengan akselerasi & deselerasi lembut
  const pLead = easeInOutCubic(clamp01(p / 0.84));
  const pTrail = easeInOutQuart(clamp01((p - 0.14) / 0.86));
  const tLead = lerp(1 - fromU, 1 - toU, pLead);
  const tTrail = lerp(1 - fromU, 1 - toU, pTrail);
  const leadSurge = -Math.sin(Math.PI * pLead) * 0.115;
  const trailViscous = Math.sin(Math.PI * pTrail) * 0.085;
  const rimL = isTrail ? lerp(-0.016, 0, tLead) : 0;
  const rimR = isTrail ? lerp(0, 0.016, tTrail) : 0;

  const L = interpolateEdge(REGISTER_LEFT_WAVE, LEFT_FLUSH_EDGE, tLead, leadSurge, rimL);
  const R = interpolateEdge(RIGHT_FLUSH_EDGE, LOGIN_RIGHT_WAVE, tTrail, trailViscous, rimR);
  return formatEdgeToClosedBlobPath(L, R);
}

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
  const { loginManual, registerManual, loginDemoMode } = useAuth();
  const { showToast } = useJarvis();
  const { canInstall, promptInstall } = usePwaInstall();
  const navigate = useNavigate();
  const location = useLocation();

  const routeMode = location.pathname === '/register' ? 'register' : 'login';
  const authMode = initialMode || routeMode;
  const isRegister = authMode === 'register';

  // Refs animasi SVG clipPath Organic Blob Morphing (60fps tanpa re-render React)
  const mainBlobPathRef = React.useRef(null);
  const trailBlobPathRef = React.useRef(null);
  const blobPosRef = React.useRef(isRegister ? 1 : 0);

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

  // Tampilan mobile: 3 tombol bersih dulu pada tab Masuk, buka sheet email/register via GPU slide-up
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

  // Animasi morphing liquid blob saat berpindah antara Login (0) dan Register (1) di Desktop
  React.useEffect(() => {
    const targetU = isRegister ? 1 : 0;
    const startU = blobPosRef.current;

    const applyPaths = (fromVal, toVal, progress) => {
      if (mainBlobPathRef.current) {
        mainBlobPathRef.current.setAttribute(
          'd',
          buildMorphingBlobPath(fromVal, toVal, progress, false),
        );
      }
      if (trailBlobPathRef.current) {
        trailBlobPathRef.current.setAttribute(
          'd',
          buildMorphingBlobPath(fromVal, toVal, progress, true),
        );
      }
    };

    if (Math.abs(targetU - startU) < 0.001) {
      applyPaths(targetU, targetU, 1);
      return undefined;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      blobPosRef.current = targetU;
      applyPaths(targetU, targetU, 1);
      return undefined;
    }

    let rafId = null;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const rawT = clamp01(elapsed / BLOB_MORPH_DURATION_MS);
      blobPosRef.current = lerp(startU, targetU, easeInOutCubic(rawT));
      applyPaths(startU, targetU, rawT);

      if (rawT < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        blobPosRef.current = targetU;
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isRegister]);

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
      setMobileEmailOpen(false);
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
      if (result?.needsStoreSetup || result?.needsOnboarding) {
        navigate('/lengkapi-toko', { replace: true });
      } else {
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

  const mascotVariant = loginSuccess ? 'happy' : 'idle';
  const mobileMascotVariant = loginSuccess ? 'happy' : isDuckTalking ? 'speaking' : 'idle';
  const anyBusy = isSubmitting || isRegSubmitting || isEnteringDemo;

  const initialTargetU = isRegister ? 1 : 0;
  const initialMainPath = buildMorphingBlobPath(initialTargetU, initialTargetU, 1, false);
  const initialTrailPath = buildMorphingBlobPath(initialTargetU, initialTargetU, 1, true);

  const renderLoginForm = (isDesktopView = false) => (
    <form onSubmit={handleManualLogin} className="space-y-3.5" noValidate>
      <div className="space-y-1.5">
        <Label
          htmlFor={isDesktopView ? 'login-identifier-desktop' : 'login-identifier-mobile'}
          className="md:sr-only"
        >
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
          className="h-12 rounded-xl bg-white"
        />
        {fieldErrors.identifier ? (
          <p role="alert" className="text-body-sm text-destructive">
            {fieldErrors.identifier}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label
          htmlFor={isDesktopView ? 'login-password-desktop' : 'login-password-mobile'}
          className="md:sr-only"
        >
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
            className="h-12 rounded-xl bg-white pr-12"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            className="auth-press-subtle absolute top-0 right-0 inline-flex h-12 w-12 items-center justify-center rounded-xl text-[#66645E] hover:text-[#202022] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          className="auth-press-subtle font-medium text-[#66645E] underline-offset-4 hover:text-[#202022] hover:underline"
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
          className="auth-press-subtle font-semibold text-[#66645E] underline-offset-4 hover:text-[#202022] hover:underline"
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
        className="auth-press-brand h-12 w-full rounded-xl text-body"
      >
        Masuk ke Toko
      </Button>
    </form>
  );

  const renderRegisterForm = (prefix = 'reg') => (
    <form onSubmit={handleRegisterSubmit} className="space-y-3" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
            className="h-11 rounded-xl bg-white text-body-sm"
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
            className="h-11 rounded-xl bg-white text-body-sm"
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
          className="h-11 rounded-xl bg-white text-body-sm"
        />
        {regFieldErrors.identifier ? (
          <p role="alert" className="text-[11px] leading-tight text-destructive">
            {regFieldErrors.identifier}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              className="h-11 rounded-xl bg-white pr-11 text-body-sm"
            />
            <button
              type="button"
              onClick={() => setShowRegPassword((prev) => !prev)}
              aria-label={showRegPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              className="auth-press-subtle absolute top-0 right-0 inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#66645E] hover:text-[#202022]"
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
            className="h-11 rounded-xl bg-white text-body-sm"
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
          className="h-11 rounded-xl bg-white font-mono-code text-body-sm tracking-widest"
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
        className="auth-press-brand mt-1.5 h-12 w-full rounded-xl text-body"
      >
        Daftar &amp; Buka Toko
      </Button>
    </form>
  );

  const pwaInstallBanner = canInstall ? (
    <div className="mt-4 flex w-full max-w-[430px] items-center justify-between gap-3 rounded-xl border border-[#E5E2DC] bg-[#FBFAF6] px-3.5 py-2.5">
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
        className="auth-press-outline shrink-0 rounded-lg"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Pasang
      </Button>
    </div>
  ) : null;

  return (
    <>
      <main className="min-h-dvh w-full bg-white text-foreground">
        {/* =====================================================================
            1. TAMPILAN MOBILE (< 768px / md:hidden):
               - Penuh layar (edge-to-edge)
               - Register & Email memakai GPU-composited Slide-Up Sheet (60fps, tanpa reflow kaku)
           ===================================================================== */}
        <div className="relative flex min-h-dvh w-full flex-col justify-between overflow-hidden bg-white md:hidden">
          {/* Hero Atas Mobile */}
          <section
            aria-label="Visual W.A.R.V.I.S"
            className="relative flex flex-1 flex-col justify-between overflow-hidden px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-12"
          >
            <div
              aria-hidden="true"
              className="login-hero-gradient pointer-events-none absolute inset-0 z-0"
            />

            <header className="relative z-10 mx-auto grid w-full max-w-[480px] grid-cols-3 items-center">
              <span className="justify-self-start text-body-sm font-semibold text-white/95">
                ID
              </span>
              <span className="text-center text-[20px] font-bold tracking-tight text-white">
                W.A.R.V.I.S
              </span>
              <div aria-hidden="true" />
            </header>

            <div
              className={cn(
                'relative z-10 mx-auto my-auto flex w-full max-w-[480px] items-center gap-4 py-8 will-change-[transform,opacity] transition-all duration-[500ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
                isRegister || mobileEmailOpen
                  ? '-translate-y-6 scale-[0.92] opacity-65'
                  : 'translate-y-0 scale-100 opacity-100',
              )}
            >
              <div className="relative shrink-0 translate-y-1.5">
                <JarvisMascot
                  variant={mobileMascotVariant}
                  size="xl"
                  className="h-24 w-24 drop-shadow-[0_10px_20px_rgba(184,59,6,0.18)] sm:h-[104px] sm:w-[104px]"
                />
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
                      <p className="text-[22px] leading-[1.16] font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(160,44,0,0.16)] sm:text-[26px]">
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
          </section>

          {/* Sheet Putih Dasar Mobile (3 Tombol Utama — selalu terpasang agar keluar-masuk halus) */}
          <section
            aria-label="Pilihan masuk akun warung mobile"
            aria-hidden={isRegister || mobileEmailOpen}
            inert={isRegister || mobileEmailOpen ? true : undefined}
            className={cn(
              'relative z-20 -mt-6 flex flex-col rounded-t-[28px] bg-white px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(32,32,34,0.06)] will-change-[transform,opacity] transition-all duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
              isRegister || mobileEmailOpen
                ? 'pointer-events-none translate-y-6 scale-[0.98] opacity-0'
                : 'translate-y-0 scale-100 opacity-100',
            )}
          >
            <div className="mx-auto flex w-full max-w-[480px] flex-col gap-3">
              <Button
                type="button"
                variant="default"
                loading={isEnteringDemo}
                disabled={isSubmitting || isRegSubmitting}
                onClick={handleDemoLogin}
                className="auth-press-dark relative min-h-[52px] w-full rounded-2xl bg-[#202022] px-12 text-body font-semibold text-white hover:bg-[#363639]"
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
                buttonClassName="auth-press-outline min-h-[52px] rounded-2xl border-[#E5E2DC] bg-white text-body font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
              />

              <Button
                type="button"
                variant="outline"
                disabled={anyBusy}
                onClick={() => setMobileEmailOpen(true)}
                className="auth-press-outline relative min-h-[52px] w-full rounded-2xl border-[#E5E2DC] bg-white px-12 text-body font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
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
                    className="auth-press-subtle font-semibold text-[#F55814] hover:underline"
                  >
                    Daftar Toko
                  </button>
                </p>
                <p className="text-caption text-[#66645E]/80">
                  PIN Mode Demo: <span className="font-mono-code">123456</span>
                </p>
              </div>

              {pwaInstallBanner}
            </div>
          </section>

          {/* Backdrop Halus di Belakang Slide-Up Sheet Email / Register */}
          <div
            aria-hidden="true"
            onClick={() => {
              if (isRegister) switchAuthMode('login');
              else if (mobileEmailOpen) {
                setMobileEmailOpen(false);
                setSubmitError('');
              }
            }}
            className={cn(
              'fixed inset-0 z-25 bg-[#202022]/18 transition-opacity duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
              isRegister || mobileEmailOpen
                ? 'pointer-events-auto opacity-100'
                : 'pointer-events-none opacity-0',
            )}
          />

          {/* GPU Slide-Up Sheet Mobile: Masuk dengan Email */}
          <section
            aria-label="Masuk dengan email mobile"
            aria-hidden={!mobileEmailOpen || isRegister}
            inert={!mobileEmailOpen || isRegister ? true : undefined}
            style={{
              transform:
                mobileEmailOpen && !isRegister
                  ? 'translate3d(0, 0%, 0)'
                  : 'translate3d(0, 105%, 0)',
            }}
            className="fixed inset-x-0 bottom-0 z-30 max-h-[82dvh] overflow-y-auto rounded-t-[30px] bg-white px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-14px_38px_rgba(32,32,34,0.12)] will-change-transform transition-transform duration-[480ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
          >
            <div className="mx-auto w-full max-w-[480px]">
              <div
                aria-hidden="true"
                className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-[#E5E2DC]"
              />

              <div className="mb-4 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setMobileEmailOpen(false);
                    setSubmitError('');
                  }}
                  className="auth-press-subtle inline-flex min-h-10 items-center gap-1.5 text-body-sm font-semibold text-[#66645E] hover:text-[#202022]"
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
          </section>

          {/* GPU Slide-Up Sheet Mobile: Daftar Toko (Selalu terpasang — meluncur naik & turun 60fps) */}
          <section
            aria-label="Daftar toko baru mobile"
            aria-hidden={!isRegister}
            inert={!isRegister ? true : undefined}
            style={{
              transform: isRegister ? 'translate3d(0, 0%, 0)' : 'translate3d(0, 105%, 0)',
            }}
            className="fixed inset-x-0 bottom-0 z-40 max-h-[86dvh] overflow-y-auto rounded-t-[30px] bg-white px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-14px_38px_rgba(32,32,34,0.12)] will-change-transform transition-transform duration-[500ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
          >
            <div className="mx-auto w-full max-w-[480px]">
              <div
                aria-hidden="true"
                className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-[#E5E2DC]"
              />

              <div className="mb-5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => switchAuthMode('login')}
                  className="auth-press-subtle inline-flex min-h-10 items-center gap-1.5 text-body-sm font-semibold text-[#66645E] hover:text-[#202022]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Masuk
                </button>
                <span className="text-body-sm font-bold text-[#202022]">Daftar Toko</span>
              </div>

              <div
                className={cn(
                  'transition-all duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
                  isRegister
                    ? 'translate-y-0 opacity-100 delay-[100ms]'
                    : 'translate-y-3 opacity-0',
                )}
              >
                {renderRegisterForm('reg-mobile')}

                <div className="mt-4">
                  <div className="relative flex items-center">
                    <div className="flex-1 border-t border-[#E5E2DC]" />
                    <span className="px-3 text-caption text-[#66645E]">Atau daftar dengan</span>
                    <div className="flex-1 border-t border-[#E5E2DC]" />
                  </div>
                  <div className="mt-3">
                    <GoogleAuthSection
                      label="Daftar dengan Google"
                      disabled={anyBusy}
                      iconPosition="left"
                      buttonClassName="auth-press-outline min-h-[48px] rounded-xl border-[#E5E2DC] bg-white text-body-sm font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                    />
                  </div>
                </div>

                <p className="mt-4 text-center text-body-sm text-[#66645E]">
                  Sudah punya akun?{' '}
                  <button
                    type="button"
                    onClick={() => switchAuthMode('login')}
                    className="auth-press-subtle font-semibold text-[#F55814] hover:underline"
                  >
                    Masuk di sini
                  </button>
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* =====================================================================
            2. TAMPILAN TABLET / iPAD (md: >= 768px) & DESKTOP (lg: >= 1024px):
               - Organic Morphing Blob Reveal Transition responsif penuh di iPad & Desktop
               - Form langsung di atas background putih + seluruh tombol dengan efek button press
           ===================================================================== */}
        <div className="relative hidden min-h-dvh w-full overflow-hidden bg-white md:block">
          {/* Definisi SVG clipPath objectBoundingBox (0..1) untuk Shape Morphing / Mask Transition */}
          <svg
            aria-hidden="true"
            width="0"
            height="0"
            className="pointer-events-none absolute"
          >
            <defs>
              <clipPath id="warvis-desktop-blob-clip" clipPathUnits="objectBoundingBox">
                <path ref={mainBlobPathRef} d={initialMainPath} />
              </clipPath>
              <clipPath id="warvis-desktop-blob-trail-clip" clipPathUnits="objectBoundingBox">
                <path ref={trailBlobPathRef} d={initialTrailPath} />
              </clipPath>
            </defs>
          </svg>

          {/* LAYER DASAR PUTIH BERSIH (z-10): Form Register & Login Langsung Tanpa Container Card */}
          <div className="relative z-10 grid min-h-dvh w-full grid-cols-2 bg-white">
            {/* KOLOM KIRI: Form Register langsung di atas background putih */}
            <section
              aria-label="Daftar toko baru"
              aria-hidden={!isRegister}
              inert={!isRegister ? true : undefined}
              className="flex min-h-dvh flex-col items-center justify-center py-6 pr-10 pl-7 lg:py-8 lg:pr-14 lg:pl-10 xl:pr-20 xl:pl-14"
            >
              <div
                className={cn(
                  'w-full max-w-[340px] will-change-[transform,opacity] transition-all ease-[cubic-bezier(0.22,1,0.36,1)] lg:max-w-[410px]',
                  isRegister
                    ? 'translate-x-0 opacity-100 duration-700 delay-[220ms]'
                    : 'pointer-events-none -translate-x-12 opacity-0 duration-300',
                )}
              >
                <div
                  className={cn(
                    'mb-5 flex items-center justify-between gap-3 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] lg:mb-6',
                    isRegister ? 'translate-x-0 delay-[250ms]' : '-translate-x-6',
                  )}
                >
                  <div>
                    <h1 className="text-[24px] leading-tight font-bold tracking-tight text-[#202022] lg:text-[30px]">
                      Daftar toko baru
                    </h1>
                    <p className="mt-1 text-caption text-[#66645E] lg:text-body-sm">
                      Siapkan nama warung &amp; PIN 6 digit.
                    </p>
                  </div>
                  <div
                    className={cn(
                      'transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]',
                      isRegister ? 'translate-x-0 scale-100 delay-300' : '-translate-x-5 scale-90',
                    )}
                  >
                    <JarvisMascot variant={mascotVariant} size="sm" />
                  </div>
                </div>

                {renderRegisterForm('reg-desktop')}

                <div className="mt-4">
                  <div className="relative flex items-center">
                    <div className="flex-1 border-t border-[#E5E2DC]" />
                    <span className="px-3 text-caption text-[#66645E]">Atau daftar dengan</span>
                    <div className="flex-1 border-t border-[#E5E2DC]" />
                  </div>
                  <div className="mt-3">
                    <GoogleAuthSection
                      label="Daftar dengan Google"
                      disabled={anyBusy}
                      buttonClassName="auth-press-outline h-11 rounded-xl border-[#E5E2DC] bg-white text-body-sm font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                    />
                  </div>
                </div>

                <p className="mt-4 text-center text-body-sm text-[#66645E] lg:mt-5">
                  Sudah punya akun warung?{' '}
                  <button
                    type="button"
                    onClick={() => switchAuthMode('login')}
                    className="auth-press-subtle font-bold text-[#F55814] underline decoration-[#F55814]/45 underline-offset-4 transition-colors hover:text-[#D9480A] hover:decoration-[#D9480A]"
                  >
                    Masuk ke Toko
                  </button>
                </p>

                {isRegister ? pwaInstallBanner : null}
              </div>
            </section>

            {/* KOLOM KANAN: Form Login langsung di atas background putih */}
            <section
              aria-label="Masuk ke akun warung"
              aria-hidden={isRegister}
              inert={isRegister ? true : undefined}
              className="flex min-h-dvh flex-col items-center justify-center py-6 pr-7 pl-10 lg:py-8 lg:pr-10 lg:pl-14 xl:pr-14 xl:pl-20"
            >
              <div
                className={cn(
                  'w-full max-w-[336px] will-change-[transform,opacity] transition-all ease-[cubic-bezier(0.22,1,0.36,1)] lg:max-w-[400px]',
                  !isRegister
                    ? 'translate-x-0 opacity-100 duration-700 delay-[220ms]'
                    : 'pointer-events-none translate-x-12 opacity-0 duration-300',
                )}
              >
                <div
                  className={cn(
                    'mb-5 flex items-center justify-between gap-3 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] lg:mb-6',
                    !isRegister ? 'translate-x-0 delay-[250ms]' : 'translate-x-6',
                  )}
                >
                  <div>
                    <h1 className="text-[24px] leading-tight font-bold tracking-tight text-[#202022] lg:text-[30px]">
                      Masuk ke toko
                    </h1>
                    <p className="mt-1 text-caption text-[#66645E] lg:text-body-sm">
                      Kelola transaksi &amp; stok warung Anda.
                    </p>
                  </div>
                  <div
                    className={cn(
                      'transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]',
                      !isRegister ? 'translate-x-0 scale-100 delay-300' : 'translate-x-5 scale-90',
                    )}
                  >
                    <JarvisMascot variant={mascotVariant} size="sm" />
                  </div>
                </div>

                {renderLoginForm(true)}

                <div className="mt-5">
                  <div className="relative flex items-center">
                    <div className="flex-1 border-t border-[#E5E2DC]" />
                    <span className="px-3 text-caption text-[#66645E]">
                      Atau lanjutkan dengan
                    </span>
                    <div className="flex-1 border-t border-[#E5E2DC]" />
                  </div>

                  <div className="mt-4 space-y-2.5">
                    <GoogleAuthSection
                      label="Lanjutkan dengan Google"
                      disabled={anyBusy}
                      buttonClassName="auth-press-outline h-11 rounded-xl border-[#E5E2DC] bg-white text-body-sm font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                    />

                    <Button
                      type="button"
                      variant="outline"
                      loading={isEnteringDemo}
                      disabled={isSubmitting || isRegSubmitting}
                      onClick={handleDemoLogin}
                      className="auth-press-outline h-11 w-full rounded-xl border-[#E5E2DC] bg-white text-body-sm font-semibold text-[#202022] hover:bg-[#F2EFE9]/60"
                    >
                      {!isEnteringDemo ? <MiniDuckIcon className="text-[#202022]" /> : null}
                      <span>Mode Demo</span>
                    </Button>
                  </div>

                  <p className="mt-3.5 text-center text-caption text-[#66645E]/80">
                    PIN Mode Demo: <span className="font-mono-code">123456</span>
                  </p>

                  <p className="mt-4 text-center text-body-sm text-[#66645E]">
                    Belum punya akun warung?{' '}
                    <button
                      type="button"
                      onClick={() => switchAuthMode('register')}
                      className="auth-press-subtle font-bold text-[#F55814] underline decoration-[#F55814]/45 underline-offset-4 transition-colors hover:text-[#D9480A] hover:decoration-[#D9480A]"
                    >
                      Daftar Toko
                    </button>
                  </p>
                </div>

                {!isRegister ? pwaInstallBanner : null}
              </div>
            </section>
          </div>

          {/* LAYER JEJAK LIQUID / TRAIL BLOB (z-20): Memberi tepi pastel lembut & jejak lelehan */}
          <div
            aria-hidden="true"
            style={{
              clipPath: 'url(#warvis-desktop-blob-trail-clip)',
              WebkitClipPath: 'url(#warvis-desktop-blob-trail-clip)',
            }}
            className="pointer-events-none absolute inset-0 z-20 bg-[#F55814]/16 will-change-[clip-path]"
          />

          {/* LAYER UTAMA ORGANIC MORPHING BLOB (z-30):
              Logo & Slogan meluncur mulus 100% GPU translate3d pada iPad/Tablet & Desktop */}
          <div
            style={{
              clipPath: 'url(#warvis-desktop-blob-clip)',
              WebkitClipPath: 'url(#warvis-desktop-blob-clip)',
            }}
            className="pointer-events-none absolute inset-0 z-30 overflow-hidden will-change-[clip-path]"
          >
            <div aria-hidden="true" className="login-blob-gradient absolute inset-0" />

            <div className="relative flex h-full min-h-dvh w-full flex-col justify-between px-8 py-7 lg:px-11 lg:py-9 xl:px-14">
              {/* Brand W.A.R.V.I.S: Teknik dual-translate3d agar ikon & teks meluncur mulus Kiri <-> Kanan */}
              <header className="w-full overflow-visible">
                <div
                  style={{
                    transform: isRegister ? 'translate3d(100%, 0, 0)' : 'translate3d(0%, 0, 0)',
                  }}
                  className="w-full will-change-transform transition-transform duration-[920ms] ease-[cubic-bezier(0.65,0,0.35,1)]"
                >
                  <div
                    style={{
                      transform: isRegister ? 'translate3d(-100%, 0, 0)' : 'translate3d(0%, 0, 0)',
                    }}
                    className="inline-flex items-center gap-2.5 will-change-transform transition-transform duration-[920ms] ease-[cubic-bezier(0.65,0,0.35,1)]"
                  >
                    <span
                      className={cn(
                        'inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/20 font-mono-code text-body-sm font-bold text-white backdrop-blur-2xs transition-transform duration-[920ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
                        isRegister ? 'rotate-[360deg]' : 'rotate-0',
                      )}
                    >
                      W
                    </span>
                    <span className="text-[18px] font-bold tracking-tight text-white lg:text-[20px]">
                      W.A.R.V.I.S
                    </span>
                  </div>
                </div>
              </header>

              {/* Display Kata-Kata Slogan Otomatis: Staggered GPU Slide Kiri <-> Kanan (Responsif iPad & Desktop) */}
              <div
                onMouseEnter={() => setIsSliderPaused(true)}
                onMouseLeave={() => setIsSliderPaused(false)}
                className="pointer-events-auto my-auto w-full space-y-3 pb-10 lg:space-y-3.5 lg:pb-14"
              >
                {/* Track Judul Slogan */}
                <div
                  style={{
                    transform: isRegister ? 'translate3d(55%, 0, 0)' : 'translate3d(0%, 0, 0)',
                  }}
                  className="w-full will-change-transform transition-transform duration-[900ms] ease-[cubic-bezier(0.65,0,0.35,1)]"
                >
                  <div className="w-full max-w-[305px] overflow-hidden text-left lg:max-w-[440px]">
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
                          key={`desktop-title-${slide.titleLine1}-${idx}`}
                          aria-hidden={idx !== trackIndex}
                          className="w-full shrink-0 pr-2 select-none lg:pr-3"
                        >
                          <p className="text-[26px] leading-[1.16] font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(160,44,0,0.16)] lg:text-[34px] xl:text-[42px]">
                            {slide.titleLine1}
                            <br />
                            {slide.titleLine2}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Track Subjudul Slogan (Meluncur menyusul dengan delay halus 75ms) */}
                <div
                  style={{
                    transform: isRegister ? 'translate3d(55%, 0, 0)' : 'translate3d(0%, 0, 0)',
                  }}
                  className="w-full will-change-transform transition-transform delay-75 duration-[950ms] ease-[cubic-bezier(0.65,0,0.35,1)]"
                >
                  <div className="w-full max-w-[290px] overflow-hidden text-left lg:max-w-[400px]">
                    <div
                      style={{ transform: `translate3d(-${trackIndex * 100}%, 0, 0)` }}
                      className={cn(
                        'flex w-full',
                        enableSlideTransition &&
                          'transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
                      )}
                    >
                      {EXTENDED_SLIDES.map((slide, idx) => (
                        <div
                          key={`desktop-sub-${slide.titleLine1}-${idx}`}
                          aria-hidden={idx !== trackIndex}
                          className="w-full shrink-0 pr-2 select-none lg:pr-3"
                        >
                          <p className="max-w-[280px] text-[13.5px] leading-relaxed font-medium text-white/90 lg:max-w-[380px] lg:text-[15px] xl:text-[16px]">
                            {slide.subtitle}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Overlay Loading Skeleton saat Menyiapkan Mode Demo */}
      {isEnteringDemo ? (
        <AppShellSkeleton overlay label="Menyiapkan data contoh warung" />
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
    </>
  );
}

export default LoginPage;
