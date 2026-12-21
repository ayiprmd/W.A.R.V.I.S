import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Download, Eye, EyeOff, Mail } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { useTypewriter } from '@/hooks/useTypewriter';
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
import {
  GoogleAuthButton,
  GoogleAuthProviderWrapper,
} from '@/components/auth/GoogleAuthButton';
import { HoneypotField } from '@/components/auth/HoneypotField';
import { TypewriterHeadline } from '@/components/auth/TypewriterHeadline';
import { JarvisMascot } from '@/components/global/JarvisMascot';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { AppShellSkeleton } from '@/components/ui/PageSkeleton';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_FORM_BLOCK_MESSAGE = 'Permintaan tidak dapat diproses saat ini. Silakan coba lagi.';

const PROMO_SLIDES = [
  {
    title: 'Bicara saja, warung siap dicatat.',
    subtitle: 'Sebut barang terjual, cukup konfirmasi "OK" untuk potong stok dan catat omzet.',
  },
  {
    title: 'Stok menipis, Notara urus restock.',
    subtitle: 'Hitung kecepatan jual, cocokkan supplier sektor, dan susun draf WA pesanan.',
  },
  {
    title: 'Buku kasbon rapi, tagih tanpa sungkan.',
    subtitle: 'Catat utang barang atau uang, pantau jatuh tempo, dan kirim tagihan WA sopan.',
  },
  {
    title: 'Pantau untung & cek stok terpandu.',
    subtitle: 'Tanya omzet, produk terlaris, stok mengendap, hingga stok opname lewat suara.',
  },
  {
    title: 'Notara membantu, kendali tetap di Anda.',
    subtitle: 'Aksi penting selalu butuh persetujuan Anda, terlindungi pratinjau & PIN 6 digit.',
  },
];

const PROMO_TITLES = PROMO_SLIDES.map((slide) => slide.title);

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
 * meregang kental sebelum menyatu halus di sisi seberang.
 */
function buildMorphingBlobPath(fromU, toU, rawProgress, isTrail = false) {
  const p = isTrail ? clamp01((rawProgress - 0.075) / 0.925) : clamp01(rawProgress);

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

export function LoginPage({ initialMode, forceLight, hideThemeToggle }) {
  const { loginManual, registerManual, loginDemoMode } = useAuth();
  const { showToast } = useJarvis();
  const { canInstall, promptInstall } = usePwaInstall();
  const navigate = useNavigate();
  const location = useLocation();

  const routeMode = location.pathname === '/register' ? 'register' : 'login';
  const authMode = initialMode || routeMode;
  const isRegister = authMode === 'register';
  const isLoginForceLight = forceLight ?? !isRegister;
  const shouldHideThemeToggle = hideThemeToggle ?? !isRegister;
  const incomingRegisteredEmail =
    typeof location.state?.registeredEmail === 'string' ? location.state.registeredEmail : '';

  // Refs animasi SVG clipPath Organic Blob Morphing (60fps tanpa re-render React)
  const mainBlobPathRef = React.useRef(null);
  const trailBlobPathRef = React.useRef(null);
  const blobPosRef = React.useRef(isRegister ? 1 : 0);

  // Refs auto-focus untuk Step 2 form Email Login
  const desktopLoginEmailRef = React.useRef(null);
  const mobileLoginEmailRef = React.useRef(null);

  // State Masuk (2 langkah: 'methods' -> 'email')
  const [loginStep, setLoginStep] = React.useState(incomingRegisteredEmail ? 'email' : 'methods');
  const [registeredBanner, setRegisteredBanner] = React.useState(
    incomingRegisteredEmail ? 'Akun berhasil dibuat. Silakan masuk dengan email Anda.' : '',
  );
  const [identifier, setIdentifier] = React.useState(incomingRegisteredEmail);
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [loginHoneypot, setLoginHoneypot] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState({});
  const [submitError, setSubmitError] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isEnteringDemo, setIsEnteringDemo] = React.useState(false);
  const [loginSuccess, setLoginSuccess] = React.useState(false);

  // State Daftar (ringkas: Email, Kata Sandi, Konfirmasi Sandi + Honeypot)
  const [regEmail, setRegEmail] = React.useState('');
  const [regPassword, setRegPassword] = React.useState('');
  const [regConfirmPassword, setRegConfirmPassword] = React.useState('');
  const [showRegPassword, setShowRegPassword] = React.useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = React.useState(false);
  const [regHoneypot, setRegHoneypot] = React.useState('');
  const [regFieldErrors, setRegFieldErrors] = React.useState({});
  const [regSubmitError, setRegSubmitError] = React.useState('');
  const [isRegSubmitting, setIsRegSubmitting] = React.useState(false);

  // Animasi Typewriter untuk judul dinamis Auth (desktop & mobile)
  const [isTypewriterPaused, setIsTypewriterPaused] = React.useState(false);
  const {
    displayText: typewriterTitle,
    fullText: typewriterFullTitle,
    activeIndex: activeSlideIndex,
    isTyping: isTypewriterTyping,
    prefersReducedMotion: isReducedMotion,
  } = useTypewriter(PROMO_TITLES, {
    typeSpeed: 52,
    deleteSpeed: 30,
    holdDuration: 2000,
    paused: isTypewriterPaused,
  });
  const activePromoSubtitle = PROMO_SLIDES[activeSlideIndex]?.subtitle ?? PROMO_SLIDES[0].subtitle;

  // Sheet Lupa Kata Sandi
  const [forgotOpen, setForgotOpen] = React.useState(false);
  const [forgotEmail, setForgotEmail] = React.useState('');
  const [forgotStatus, setForgotStatus] = React.useState('');
  const [forgotLoading, setForgotLoading] = React.useState(false);

  const isEmailLoginOpen = !isRegister && loginStep === 'email';

  // Auto-focus input email saat Step 2 Login dibuka
  React.useEffect(() => {
    if (!isEmailLoginOpen) return undefined;
    const timer = setTimeout(() => {
      const isDesktop =
        typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px)').matches;
      const target = isDesktop ? desktopLoginEmailRef.current : mobileLoginEmailRef.current;
      target?.focus();
    }, 80);
    return () => clearTimeout(timer);
  }, [isEmailLoginOpen]);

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

  const switchAuthMode = (targetMode, options = {}) => {
    setSubmitError('');
    setRegSubmitError('');
    setFieldErrors({});
    setRegFieldErrors({});
    if (targetMode === 'register') {
      setLoginStep('methods');
      setRegisteredBanner('');
      if (location.pathname !== '/register') navigate('/register');
    } else {
      const nextStep = options.openEmailStep ? 'email' : 'methods';
      setLoginStep(nextStep);
      if (options.prefillEmail) {
        setIdentifier(options.prefillEmail);
        setPassword('');
      }
      setRegisteredBanner(options.bannerMessage || '');
      if (location.pathname !== '/login') {
        navigate('/login', {
          state: options.prefillEmail ? { registeredEmail: options.prefillEmail } : undefined,
        });
      }
    }
  };

  const openEmailLoginStep = () => {
    setSubmitError('');
    setFieldErrors({});
    setLoginStep('email');
  };

  const backToLoginMethods = () => {
    setLoginStep('methods');
    setSubmitError('');
    setFieldErrors({});
    setRegisteredBanner('');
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

    if (loginHoneypot.trim() !== '') {
      setSubmitError(GENERIC_FORM_BLOCK_MESSAGE);
      return;
    }

    const nextErrors = {};
    const cleanEmail = identifier.trim();

    if (!cleanEmail) {
      nextErrors.identifier = 'Email wajib diisi.';
    } else if (!EMAIL_REGEX.test(cleanEmail)) {
      nextErrors.identifier = 'Format email tidak valid.';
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
      const result = await loginManual({
        email: cleanEmail.toLowerCase(),
        password,
        website_url: loginHoneypot,
      });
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

    if (regHoneypot.trim() !== '') {
      setRegSubmitError(GENERIC_FORM_BLOCK_MESSAGE);
      return;
    }

    const nextErrors = {};
    const cleanEmail = regEmail.trim();

    if (!cleanEmail) {
      nextErrors.email = 'Email wajib diisi.';
    } else if (!EMAIL_REGEX.test(cleanEmail)) {
      nextErrors.email = 'Masukkan alamat email yang valid.';
    }

    if (!regPassword) {
      nextErrors.password = 'Kata sandi wajib diisi.';
    } else if (regPassword.length < 8) {
      nextErrors.password = 'Kata sandi minimal 8 karakter.';
    }

    if (!regConfirmPassword) {
      nextErrors.confirmPassword = 'Konfirmasi sandi wajib diisi.';
    } else if (regConfirmPassword !== regPassword) {
      nextErrors.confirmPassword = 'Konfirmasi sandi harus sama dengan kata sandi.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setRegFieldErrors(nextErrors);
      return;
    }

    setIsRegSubmitting(true);
    setRegSubmitError('');
    try {
      const normalizedEmail = cleanEmail.toLowerCase();
      const result = await registerManual({
        email: normalizedEmail,
        password: regPassword,
        website_url: regHoneypot,
      });

      if (result?.needsStoreSetup || result?.needsOnboarding) {
        showToast('Akun berhasil dibuat. Lengkapi data warung Anda.', 'success');
        navigate('/lengkapi-toko', { replace: true });
      } else if (result?.token && result?.user) {
        showToast('Akun warung berhasil dibuat.', 'success');
        navigate('/', { replace: true });
      } else {
        showToast('Akun berhasil dibuat. Silakan masuk.', 'success');
        switchAuthMode('login', {
          openEmailStep: true,
          prefillEmail: normalizedEmail,
          bannerMessage: 'Akun berhasil dibuat. Silakan masuk dengan email Anda.',
        });
      }
    } catch (err) {
      const rawMsg = String(err?.message || '');
      const isLegacyRequiredFieldsError =
        err?.status === 400 &&
        /nama pemilik|nama warung|pin keamanan|ownername|storename/i.test(rawMsg);

      if (isLegacyRequiredFieldsError) {
        setRegSubmitError(
          'Server pendaftaran saat ini masih mewajibkan nama pemilik, nama warung, dan PIN. Sesuaikan endpoint /api/auth/register di backend atau daftar lewat Google.',
        );
      } else {
        setRegSubmitError(rawMsg || 'Gagal membuat akun. Silakan coba lagi.');
      }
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
  const mobileMascotVariant = loginSuccess ? 'happy' : isTypewriterTyping ? 'speaking' : 'idle';
  const anyBusy = isSubmitting || isRegSubmitting || isEnteringDemo;

  const initialTargetU = isRegister ? 1 : 0;
  const initialMainPath = buildMorphingBlobPath(initialTargetU, initialTargetU, 1, false);
  const initialTrailPath = buildMorphingBlobPath(initialTargetU, initialTargetU, 1, true);

  const renderLoginMethodStep = () => (
    <div className="w-full space-y-3">
      <GoogleAuthButton
        label="Lanjutkan dengan Google"
        disabled={anyBusy}
        forceLight={isLoginForceLight}
      />

      <Button
        type="button"
        variant="default"
        disabled={anyBusy}
        onClick={openEmailLoginStep}
        className="auth-press-dark h-12 w-full rounded-full bg-[#202022] px-5 text-body-sm font-semibold text-white hover:bg-[#363639]"
      >
        <Mail className="h-5 w-5" aria-hidden="true" />
        <span>Lanjutkan dengan Email</span>
      </Button>

      <div className="relative flex items-center py-1">
        <div className="flex-1 border-t border-[#E5E2DC]" />
        <span className="px-3 text-caption text-[#66645E]">Atau coba dulu</span>
        <div className="flex-1 border-t border-[#E5E2DC]" />
      </div>

      <Button
        type="button"
        variant="outline"
        loading={isEnteringDemo}
        disabled={isSubmitting || isRegSubmitting}
        onClick={handleDemoLogin}
        className="auth-press-outline h-12 w-full rounded-full border-[#E5E2DC] bg-[#FFFFFF] px-5 text-body-sm font-semibold text-[#202022] hover:bg-[#FBFAF6]"
      >
        {!isEnteringDemo ? <MiniDuckIcon className="text-[#202022]" /> : null}
        <span>Mode Demo</span>
      </Button>

      <p className="text-center text-caption text-[#66645E]">
        PIN Mode Demo: <span className="font-mono-code font-semibold text-[#202022]">123456</span>
      </p>

      {submitError && loginStep === 'methods' ? (
        <p role="alert" className="text-center text-body-sm font-medium text-destructive">
          {submitError}
        </p>
      ) : null}
    </div>
  );

  const renderLoginEmailForm = (isDesktopView = false) => (
    <form onSubmit={handleManualLogin} className="relative space-y-4" noValidate>
      <HoneypotField
        id={isDesktopView ? 'login-desktop-website-url' : 'login-mobile-website-url'}
        value={loginHoneypot}
        onChange={(e) => setLoginHoneypot(e.target.value)}
      />

      {registeredBanner ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[#166534]/20 bg-[#EAF6EE] px-3.5 py-2.5 text-body-sm text-[#166534]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{registeredBanner}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label
          htmlFor={isDesktopView ? 'login-email-desktop' : 'login-email-mobile'}
          className="text-caption font-semibold text-[#202022]"
        >
          Email
        </Label>
        <Input
          ref={isDesktopView ? desktopLoginEmailRef : mobileLoginEmailRef}
          id={isDesktopView ? 'login-email-desktop' : 'login-email-mobile'}
          type="email"
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value);
            setFieldErrors((prev) => ({ ...prev, identifier: '' }));
            setSubmitError('');
          }}
          placeholder="nama@email.com"
          error={Boolean(fieldErrors.identifier)}
          autoComplete="email"
          disabled={anyBusy}
          className="h-12 rounded-xl border-[#E5E2DC] bg-[#FFFFFF] text-[#202022] placeholder:text-[#66645E] dark:border-[#E5E2DC] dark:bg-[#FFFFFF] dark:text-[#202022] dark:placeholder:text-[#66645E]"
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
          className="text-caption font-semibold text-[#202022]"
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
            placeholder="Masukkan kata sandi"
            error={Boolean(fieldErrors.password)}
            autoComplete="current-password"
            disabled={anyBusy}
            className="h-12 rounded-xl border-[#E5E2DC] bg-[#FFFFFF] pr-12 text-[#202022] placeholder:text-[#66645E] dark:border-[#E5E2DC] dark:bg-[#FFFFFF] dark:text-[#202022] dark:placeholder:text-[#66645E]"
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
        className="auth-press-brand h-12 w-full rounded-full bg-[#F55814] text-body-sm font-bold text-white hover:bg-[#D9480A]"
      >
        Masuk ke Toko
      </Button>
    </form>
  );

  const renderRegisterForm = (prefix = 'reg') => (
    <form onSubmit={handleRegisterSubmit} className="relative space-y-3.5" noValidate>
      <HoneypotField
        id={`${prefix}-website-url`}
        value={regHoneypot}
        onChange={(e) => setRegHoneypot(e.target.value)}
      />

      <div className="space-y-1.5">
        <Label
          htmlFor={`${prefix}-email`}
          className="text-caption font-semibold text-[#202022] dark:text-[#F5F4F0]"
        >
          Email
        </Label>
        <Input
          id={`${prefix}-email`}
          type="email"
          value={regEmail}
          onChange={(e) => {
            setRegEmail(e.target.value);
            clearRegFieldError('email');
          }}
          placeholder="nama@email.com"
          error={Boolean(regFieldErrors.email)}
          autoComplete="email"
          disabled={anyBusy}
          className="h-12 rounded-xl border-[#E5E2DC] bg-[#FFFFFF] dark:border-[#2E2E32] dark:bg-[#252528]"
        />
        {regFieldErrors.email ? (
          <p role="alert" className="text-body-sm text-destructive">
            {regFieldErrors.email}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label
          htmlFor={`${prefix}-password`}
          className="text-caption font-semibold text-[#202022] dark:text-[#F5F4F0]"
        >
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
            placeholder="Minimal 8 karakter"
            error={Boolean(regFieldErrors.password)}
            autoComplete="new-password"
            disabled={anyBusy}
            className="h-12 rounded-xl border-[#E5E2DC] bg-[#FFFFFF] pr-12 dark:border-[#2E2E32] dark:bg-[#252528]"
          />
          <button
            type="button"
            onClick={() => setShowRegPassword((prev) => !prev)}
            aria-label={showRegPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            className="auth-press-subtle absolute top-0 right-0 inline-flex h-12 w-12 items-center justify-center rounded-xl text-[#66645E] hover:text-[#202022] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-[#A09E97] dark:hover:text-[#F5F4F0]"
          >
            {showRegPassword ? (
              <EyeOff className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Eye className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
        {regFieldErrors.password ? (
          <p role="alert" className="text-body-sm text-destructive">
            {regFieldErrors.password}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label
          htmlFor={`${prefix}-confirm`}
          className="text-caption font-semibold text-[#202022] dark:text-[#F5F4F0]"
        >
          Konfirmasi Sandi
        </Label>
        <div className="relative">
          <Input
            id={`${prefix}-confirm`}
            type={showRegConfirmPassword ? 'text' : 'password'}
            value={regConfirmPassword}
            onChange={(e) => {
              setRegConfirmPassword(e.target.value);
              clearRegFieldError('confirmPassword');
            }}
            placeholder="Ulangi kata sandi"
            error={Boolean(regFieldErrors.confirmPassword)}
            autoComplete="new-password"
            disabled={anyBusy}
            className="h-12 rounded-xl border-[#E5E2DC] bg-[#FFFFFF] pr-12 dark:border-[#2E2E32] dark:bg-[#252528]"
          />
          <button
            type="button"
            onClick={() => setShowRegConfirmPassword((prev) => !prev)}
            aria-label={
              showRegConfirmPassword ? 'Sembunyikan konfirmasi sandi' : 'Tampilkan konfirmasi sandi'
            }
            className="auth-press-subtle absolute top-0 right-0 inline-flex h-12 w-12 items-center justify-center rounded-xl text-[#66645E] hover:text-[#202022] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-[#A09E97] dark:hover:text-[#F5F4F0]"
          >
            {showRegConfirmPassword ? (
              <EyeOff className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Eye className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
        {regFieldErrors.confirmPassword ? (
          <p role="alert" className="text-body-sm text-destructive">
            {regFieldErrors.confirmPassword}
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
        className="auth-press-brand mt-1 h-12 w-full rounded-full bg-[#F55814] text-body-sm font-bold text-white hover:bg-[#D9480A] dark:hover:bg-[#FF6A2B]"
      >
        Buat Akun
      </Button>
    </form>
  );

  const pwaInstallBanner = canInstall ? (
    <div
      className={cn(
        'mt-4 flex w-full max-w-[400px] items-center justify-between gap-3 rounded-xl border border-[#E5E2DC] bg-[#FBFAF6] px-3.5 py-2.5',
        !isLoginForceLight && 'dark:border-[#2E2E32] dark:bg-[#1C1C1E]',
      )}
    >
      <p
        className={cn(
          'truncate text-caption font-medium text-[#202022]',
          !isLoginForceLight && 'dark:text-[#F5F4F0]',
        )}
      >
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
        className="auth-press-outline shrink-0 rounded-full"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Pasang
      </Button>
    </div>
  ) : null;

  return (
    <GoogleAuthProviderWrapper>
      <main
        className={cn(
          'min-h-dvh w-full',
          isLoginForceLight
            ? 'auth-force-light bg-[#FFFFFF] text-[#202022]'
            : 'bg-white text-foreground dark:bg-[#141415]',
        )}
      >
        {/* =====================================================================
            1. TAMPILAN MOBILE (< 768px / md:hidden):
               - Penuh layar (edge-to-edge)
               - Step 1 menampilkan metode masuk pil; Step 2 & Daftar via Slide-Up Sheet
           ===================================================================== */}
        <div
          className={cn(
            'relative flex min-h-dvh w-full flex-col justify-between overflow-hidden md:hidden',
            isLoginForceLight ? 'bg-[#FFFFFF]' : 'bg-white dark:bg-[#141415]',
          )}
        >
          {/* Hero Atas Mobile */}
          <section
            aria-label="Visual Notara"
            className="relative flex flex-1 flex-col justify-between overflow-hidden px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-12"
          >
            <div
              aria-hidden="true"
              className="login-hero-gradient pointer-events-none absolute inset-0 z-0"
            />

            <header className="relative z-10 mx-auto grid w-full max-w-[400px] grid-cols-3 items-center">
              <span className="justify-self-start text-body-sm font-semibold text-white/95">
                ID
              </span>
              <span className="text-center font-heading text-[20px] font-semibold tracking-[-0.02em] text-white">
                Notara
              </span>
              <div aria-hidden="true" />
            </header>

            <div
              className={cn(
                'relative z-10 mx-auto my-auto flex w-full max-w-[400px] items-center gap-4 py-8 will-change-[transform,opacity] transition-all duration-[500ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
                isRegister || isEmailLoginOpen
                  ? '-translate-y-6 scale-[0.92] opacity-65'
                  : 'translate-y-0 scale-100 opacity-100',
              )}
            >
              <div className="relative shrink-0 translate-y-1.5">
                <JarvisMascot
                  variant={mobileMascotVariant}
                  size="xl"
                  onBrandSurface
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
                      isTypewriterTyping
                        ? 'opacity-100 transition-opacity duration-300'
                        : 'opacity-45 transition-opacity duration-300'
                    }
                  />
                </svg>
              </div>

              <div className="min-w-0 flex-1 pl-1 text-left select-none">
                <TypewriterHeadline
                  text={typewriterTitle}
                  fullText={typewriterFullTitle}
                  prefersReducedMotion={isReducedMotion}
                  cursorClassName="bg-white/95"
                  className="min-h-[2.45em] text-[19px] font-semibold text-white drop-shadow-[0_2px_10px_rgba(160,44,0,0.16)] sm:text-[22px] sm:font-medium"
                />
                <p className="mt-2.5 min-h-[60px] text-[13px] leading-relaxed font-medium text-white/90 transition-opacity duration-300 sm:text-[14px]">
                  {activePromoSubtitle}
                </p>
              </div>
            </div>
          </section>

          {/* Sheet Putih Dasar Mobile (Step 1: Pilih Metode Masuk) */}
          <section
            aria-label="Pilihan masuk akun warung mobile"
            aria-hidden={isRegister || isEmailLoginOpen}
            inert={isRegister || isEmailLoginOpen ? true : undefined}
            className={cn(
              'relative z-20 -mt-6 flex flex-col rounded-t-[28px] bg-[#FFFFFF] px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(32,32,34,0.06)] will-change-[transform,opacity] transition-all duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
              isRegister || isEmailLoginOpen
                ? 'pointer-events-none translate-y-6 scale-[0.98] opacity-0'
                : 'translate-y-0 scale-100 opacity-100',
            )}
          >
            <div className="mx-auto flex w-full max-w-[400px] flex-col">
              <div className="mb-4">
                <h1 className="font-heading text-[24px] leading-[1.08] font-medium tracking-[-0.03em] text-[#202022]">
                  Masuk ke toko
                </h1>
                <p className="mt-1 text-body-sm text-[#66645E]">
                  Kelola transaksi &amp; stok warung Anda.
                </p>
              </div>

              {renderLoginMethodStep()}

              <p className="mt-5 text-center text-body-sm text-[#66645E]">
                Belum punya akun?{' '}
                <button
                  type="button"
                  onClick={() => switchAuthMode('register')}
                  className="auth-press-subtle font-bold text-[#F55814] underline decoration-[#F55814]/45 underline-offset-4 transition-colors hover:text-[#D9480A]"
                >
                  Daftar sekarang
                </button>
              </p>

              {pwaInstallBanner}
            </div>
          </section>

          {/* Backdrop Halus di Belakang Slide-Up Sheet Email / Register */}
          <div
            aria-hidden="true"
            onClick={() => {
              if (isRegister) switchAuthMode('login');
              else if (isEmailLoginOpen) backToLoginMethods();
            }}
            className={cn(
              'fixed inset-0 z-25 bg-[#202022]/18 transition-opacity duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
              !isLoginForceLight && 'dark:bg-black/55',
              isRegister || isEmailLoginOpen
                ? 'pointer-events-auto opacity-100'
                : 'pointer-events-none opacity-0',
            )}
          />

          {/* GPU Slide-Up Sheet Mobile: Step 2 Masuk dengan Email */}
          <section
            aria-label="Masuk dengan email mobile"
            aria-hidden={!isEmailLoginOpen}
            inert={!isEmailLoginOpen ? true : undefined}
            style={{
              transform: isEmailLoginOpen ? 'translate3d(0, 0%, 0)' : 'translate3d(0, 105%, 0)',
            }}
            className="fixed inset-x-0 bottom-0 z-30 max-h-[84dvh] overflow-y-auto rounded-t-[30px] bg-[#FFFFFF] px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-14px_38px_rgba(32,32,34,0.12)] will-change-transform transition-transform duration-[480ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
          >
            <div className="mx-auto w-full max-w-[400px]">
              <div
                aria-hidden="true"
                className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-[#E5E2DC]"
              />

              <div className="mb-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={backToLoginMethods}
                  className="auth-press-subtle inline-flex min-h-10 items-center gap-1.5 text-body-sm font-semibold text-[#66645E] hover:text-[#202022]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Pilih metode masuk lain
                </button>
              </div>

              <div className="mb-4">
                <h2 className="font-heading text-[22px] leading-[1.08] font-medium tracking-[-0.03em] text-[#202022]">
                  Masuk dengan Email
                </h2>
                <p className="mt-1 text-body-sm text-[#66645E]">
                  Masukkan email dan kata sandi akun warung Anda.
                </p>
              </div>

              {renderLoginEmailForm(false)}
            </div>
          </section>

          {/* GPU Slide-Up Sheet Mobile: Buat Akun Notara */}
          <section
            aria-label="Buat akun Notara mobile"
            aria-hidden={!isRegister}
            inert={!isRegister ? true : undefined}
            style={{
              transform: isRegister ? 'translate3d(0, 0%, 0)' : 'translate3d(0, 105%, 0)',
            }}
            className="fixed inset-x-0 bottom-0 z-40 max-h-[88dvh] overflow-y-auto rounded-t-[30px] bg-white px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-14px_38px_rgba(32,32,34,0.12)] will-change-transform transition-transform duration-[500ms] ease-[cubic-bezier(0.32,0.72,0,1)] dark:border-t dark:border-[#2E2E32] dark:bg-[#1C1C1E] dark:shadow-[0_-14px_38px_rgba(0,0,0,0.5)]"
          >
            <div className="mx-auto w-full max-w-[400px]">
              <div
                aria-hidden="true"
                className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-[#E5E2DC] dark:bg-[#2E2E32]"
              />

              <div className="mb-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => switchAuthMode('login')}
                  className="auth-press-subtle inline-flex min-h-10 items-center gap-1.5 text-body-sm font-semibold text-[#66645E] hover:text-[#202022] dark:text-[#A09E97] dark:hover:text-[#F5F4F0]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Kembali ke Masuk
                </button>
                {!shouldHideThemeToggle ? <ThemeToggle size="sm" /> : null}
              </div>

              <div
                className={cn(
                  'transition-all duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
                  isRegister
                    ? 'translate-y-0 opacity-100 delay-[100ms]'
                    : 'translate-y-3 opacity-0',
                )}
              >
                <div className="mb-4">
                  <h1 className="font-heading text-[24px] leading-[1.08] font-medium tracking-[-0.03em] text-[#202022] dark:text-[#F5F4F0]">
                    Buat akun Notara
                  </h1>
                  <p className="mt-1 text-body-sm text-[#66645E] dark:text-[#A09E97]">
                    Daftar dengan email terlebih dahulu, lalu lengkapi data warung setelah masuk.
                  </p>
                </div>

                {renderRegisterForm('reg-mobile')}

                <div className="mt-4">
                  <div className="relative flex items-center">
                    <div className="flex-1 border-t border-[#E5E2DC] dark:border-[#2E2E32]" />
                    <span className="px-3 text-caption text-[#66645E] dark:text-[#A09E97]">
                      Atau daftar dengan
                    </span>
                    <div className="flex-1 border-t border-[#E5E2DC] dark:border-[#2E2E32]" />
                  </div>
                  <div className="mt-3">
                    <GoogleAuthButton label="Lanjutkan dengan Google" disabled={anyBusy} />
                  </div>
                </div>

                <p className="mt-4 text-center text-body-sm text-[#66645E] dark:text-[#A09E97]">
                  Sudah punya akun?{' '}
                  <button
                    type="button"
                    onClick={() => switchAuthMode('login')}
                    className="auth-press-subtle font-bold text-[#F55814] underline decoration-[#F55814]/45 underline-offset-4 transition-colors hover:text-[#D9480A] dark:text-[#FF7338] dark:hover:text-[#FF8A54]"
                  >
                    Masuk
                  </button>
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* =====================================================================
            2. TAMPILAN TABLET / iPAD (md: >= 768px) & DESKTOP (lg: >= 1024px):
               - Organic Morphing Blob Reveal Transition responsif penuh di iPad & Desktop
               - Lebar kolom form maksimal 400px agar tombol Google pil sejajar presisi
           ===================================================================== */}
        <div
          className={cn(
            'relative hidden min-h-dvh w-full overflow-hidden md:block',
            isLoginForceLight ? 'bg-[#FFFFFF]' : 'bg-white dark:bg-[#141415]',
          )}
        >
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
          <div
            className={cn(
              'relative z-10 grid min-h-dvh w-full grid-cols-2',
              isLoginForceLight ? 'bg-[#FFFFFF]' : 'bg-white dark:bg-[#141415]',
            )}
          >
            {/* KOLOM KIRI: Form Buat Akun (Register ringkas) */}
            <section
              aria-label="Buat akun Notara"
              aria-hidden={!isRegister}
              inert={!isRegister ? true : undefined}
              className="relative flex min-h-dvh flex-col items-center justify-center py-6 pr-10 pl-7 lg:py-8 lg:pr-14 lg:pl-10 xl:pr-20 xl:pl-14"
            >
              {!shouldHideThemeToggle ? (
                <div className="absolute top-6 left-6 lg:top-8 lg:left-8">
                  <ThemeToggle size="md" />
                </div>
              ) : null}

              <div
                className={cn(
                  'w-full max-w-[340px] will-change-[transform,opacity] transition-all ease-[cubic-bezier(0.22,1,0.36,1)] lg:max-w-[400px]',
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
                    <h1 className="font-heading text-[26px] leading-[1.08] font-medium tracking-[-0.03em] text-[#202022] dark:text-[#F5F4F0] lg:text-[32px]">
                      Buat akun Notara
                    </h1>
                    <p className="mt-1 text-caption text-[#66645E] dark:text-[#A09E97] lg:text-body-sm">
                      Daftar dengan email terlebih dahulu, lalu lengkapi data warung setelah masuk.
                    </p>
                  </div>
                  <div
                    className={cn(
                      'shrink-0 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]',
                      isRegister ? 'translate-x-0 scale-100 delay-300' : '-translate-x-5 scale-90',
                    )}
                  >
                    <JarvisMascot variant={mascotVariant} size="sm" />
                  </div>
                </div>

                {renderRegisterForm('reg-desktop')}

                <div className="mt-5">
                  <div className="relative flex items-center">
                    <div className="flex-1 border-t border-[#E5E2DC] dark:border-[#2E2E32]" />
                    <span className="px-3 text-caption text-[#66645E] dark:text-[#A09E97]">
                      Atau daftar dengan
                    </span>
                    <div className="flex-1 border-t border-[#E5E2DC] dark:border-[#2E2E32]" />
                  </div>
                  <div className="mt-3.5">
                    <GoogleAuthButton label="Lanjutkan dengan Google" disabled={anyBusy} />
                  </div>
                </div>

                <p className="mt-5 text-center text-body-sm text-[#66645E] dark:text-[#A09E97]">
                  Sudah punya akun?{' '}
                  <button
                    type="button"
                    onClick={() => switchAuthMode('login')}
                    className="auth-press-subtle font-bold text-[#F55814] underline decoration-[#F55814]/45 underline-offset-4 transition-colors hover:text-[#D9480A] hover:decoration-[#D9480A] dark:text-[#FF7338] dark:hover:text-[#FF8A54]"
                  >
                    Masuk
                  </button>
                </p>

                {isRegister ? pwaInstallBanner : null}
              </div>
            </section>

            {/* KOLOM KANAN: Halaman Masuk 2 Langkah (selalu Light Mode tanpa ThemeToggle) */}
            <section
              aria-label="Masuk ke akun warung"
              aria-hidden={isRegister}
              inert={isRegister ? true : undefined}
              className="relative flex min-h-dvh flex-col items-center justify-center bg-[#FFFFFF] py-6 pr-7 pl-10 lg:py-8 lg:pr-10 lg:pl-14 xl:pr-14 xl:pl-20"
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
                    'mb-6 flex items-center justify-between gap-3 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] lg:mb-7',
                    !isRegister ? 'translate-x-0 delay-[250ms]' : 'translate-x-6',
                  )}
                >
                  <div>
                    <h1 className="font-heading text-[26px] leading-[1.08] font-medium tracking-[-0.03em] text-[#202022] lg:text-[32px]">
                      Masuk ke toko
                    </h1>
                    <p className="mt-1 text-caption text-[#66645E] lg:text-body-sm">
                      Kelola transaksi &amp; stok warung Anda.
                    </p>
                  </div>
                  <div
                    className={cn(
                      'shrink-0 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]',
                      !isRegister ? 'translate-x-0 scale-100 delay-300' : 'translate-x-5 scale-90',
                    )}
                  >
                    <JarvisMascot
                      variant={mascotVariant}
                      size="sm"
                      forceLight={isLoginForceLight}
                    />
                  </div>
                </div>

                {loginStep === 'methods' ? (
                  <div key="login-step-methods" className="animate-auth-mobile-back">
                    {renderLoginMethodStep()}
                  </div>
                ) : (
                  <div key="login-step-email" className="animate-auth-mobile-forward space-y-4">
                    <button
                      type="button"
                      onClick={backToLoginMethods}
                      className="auth-press-subtle inline-flex min-h-10 items-center gap-1.5 text-body-sm font-semibold text-[#66645E] hover:text-[#202022]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Pilih metode masuk lain</span>
                    </button>

                    {renderLoginEmailForm(true)}
                  </div>
                )}

                <p className="mt-6 text-center text-body-sm text-[#66645E]">
                  Belum punya akun?{' '}
                  <button
                    type="button"
                    onClick={() => switchAuthMode('register')}
                    className="auth-press-subtle font-bold text-[#F55814] underline decoration-[#F55814]/45 underline-offset-4 transition-colors hover:text-[#D9480A] hover:decoration-[#D9480A]"
                  >
                    Daftar sekarang
                  </button>
                </p>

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
              {/* Brand Notara: Teknik dual-translate3d agar ikon & teks meluncur mulus Kiri <-> Kanan */}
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
                      N
                    </span>
                    <span className="font-heading text-[18px] font-semibold tracking-[-0.02em] text-white lg:text-[20px]">
                      Notara
                    </span>
                  </div>
                </div>
              </header>

              {/* Judul Dinamis Typewriter Satoshi: Meluncur Mulus Kiri <-> Kanan (Responsif iPad & Desktop) */}
              <div
                onMouseEnter={() => setIsTypewriterPaused(true)}
                onMouseLeave={() => setIsTypewriterPaused(false)}
                className="pointer-events-auto my-auto flex w-full flex-col gap-3 pb-10 lg:pb-14"
              >
                {/* Judul Typewriter Satoshi dengan tinggi minimum pas 2 baris (cegah layout shift) */}
                <div
                  style={{
                    transform: isRegister ? 'translate3d(55%, 0, 0)' : 'translate3d(0%, 0, 0)',
                  }}
                  className="w-full will-change-transform transition-transform duration-[900ms] ease-[cubic-bezier(0.65,0,0.35,1)]"
                >
                  <div className="w-full max-w-[310px] pr-2 text-left select-none lg:max-w-[430px] lg:pr-3 xl:max-w-[470px]">
                    <TypewriterHeadline
                      text={typewriterTitle}
                      fullText={typewriterFullTitle}
                      prefersReducedMotion={isReducedMotion}
                      cursorClassName="bg-white/95"
                      className="min-h-[2.45em] text-[24px] text-white drop-shadow-[0_2px_10px_rgba(160,44,0,0.16)] lg:text-[32px] xl:text-[36px]"
                    />
                  </div>
                </div>

                {/* Subjudul Pendamping (tinggi minimum tetap agar tidak bergeser) */}
                <div
                  style={{
                    transform: isRegister ? 'translate3d(55%, 0, 0)' : 'translate3d(0%, 0, 0)',
                  }}
                  className="w-full will-change-transform transition-transform delay-75 duration-[950ms] ease-[cubic-bezier(0.65,0,0.35,1)]"
                >
                  <div className="min-h-[56px] w-full max-w-[290px] pr-2 text-left select-none lg:min-h-[64px] lg:max-w-[390px] lg:pr-3">
                    <p className="text-[13.5px] leading-relaxed font-medium text-white/90 transition-opacity duration-300 lg:text-[15px] xl:text-[16px]">
                      {activePromoSubtitle}
                    </p>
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
        <SheetContent
          side="responsive"
          desktopWidth="md:w-[420px]"
          ariaLabel="Lupa kata sandi"
          className={cn(isLoginForceLight && 'auth-force-light')}
        >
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
                  className={cn(
                    isLoginForceLight &&
                      'border-[#E5E2DC] bg-[#FFFFFF] text-[#202022] placeholder:text-[#66645E] dark:border-[#E5E2DC] dark:bg-[#FFFFFF] dark:text-[#202022] dark:placeholder:text-[#66645E]',
                  )}
                />
              </div>
              {forgotStatus ? (
                <p role="status" className="rounded-sm bg-muted p-3 text-body-sm text-foreground">
                  {forgotStatus}
                </p>
              ) : null}
            </SheetBody>
            <SheetFooter>
              <Button
                type="submit"
                variant="default"
                loading={forgotLoading}
                className="w-full rounded-full"
              >
                Kirim Tautan Reset
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    </GoogleAuthProviderWrapper>
  );
}

export default LoginPage;
