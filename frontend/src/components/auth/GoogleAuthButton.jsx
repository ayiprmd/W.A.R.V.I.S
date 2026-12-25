import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import { ChevronRight, UserCheck, UserPlus } from 'lucide-react';
import { USE_MOCK } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const GOOGLE_CLIENT_ID = String(import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
const HAS_REAL_GOOGLE_CLIENT =
  !USE_MOCK &&
  Boolean(GOOGLE_CLIENT_ID) &&
  !GOOGLE_CLIENT_ID.startsWith('your_') &&
  !GOOGLE_CLIENT_ID.startsWith('dummy');

const GoogleProviderMountedContext = React.createContext(false);

/**
 * Pembungkus GoogleOAuthProvider tunggal agar skrip Google Identity Services
 * hanya dimuat satu kali meskipun ada beberapa tombol GoogleAuthButton di halaman.
 */
export function GoogleAuthProviderWrapper({ children }) {
  if (!HAS_REAL_GOOGLE_CLIENT) {
    return children;
  }

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID} locale="id">
      <GoogleProviderMountedContext.Provider value={true}>
        {children}
      </GoogleProviderMountedContext.Provider>
    </GoogleOAuthProvider>
  );
}

function GoogleLogoSvg() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l3.99-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l3.99 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  );
}

/**
 * Tombol Lanjutkan dengan Google yang terukur penuh (pil & sejajar kiri-kanan):
 * - Mode Real Backend: memakai <GoogleLogin /> dari @react-oauth/google dengan
 *   ResizeObserver agar lebar tombol tepat mengikuti container (maks 400px) dan
 *   tetap menghasilkan ID Token credential untuk verifikasi backend.
 * - Mode Mock / Placeholder: menampilkan tombol pil identik dengan modal simulasi.
 */
export function GoogleAuthButton({
  label = 'Lanjutkan dengan Google',
  disabled = false,
  active = true,
  forceLight = false,
  className,
  buttonClassName,
}) {
  const { loginWithGoogle } = useAuth();
  const { showToast } = useJarvis();
  const { isDark } = useTheme();
  const effectiveDark = !forceLight && isDark;
  const navigate = useNavigate();
  const hasParentProvider = React.useContext(GoogleProviderMountedContext);

  const containerRef = React.useRef(null);
  const [containerWidth, setContainerWidth] = React.useState(0);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [loadingScenario, setLoadingScenario] = React.useState('');

  React.useLayoutEffect(() => {
    if (!HAS_REAL_GOOGLE_CLIENT) return undefined;
    const node = containerRef.current;
    if (!node) return undefined;

    const measure = () => {
      const rectWidth = Math.floor(node.getBoundingClientRect().width);
      if (rectWidth > 0) {
        const clamped = Math.max(200, Math.min(rectWidth, 400));
        setContainerWidth((prev) => (prev === clamped ? prev : clamped));
      } else {
        setContainerWidth((prev) => (prev === 0 ? prev : 0));
      }
    };

    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(() => {
      measure();
    });
    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, []);

  const handleAuthResult = React.useCallback(
    (result) => {
      const storeName = String(result?.store?.name || result?.user?.storeName || '').trim();
      const shouldSetupStore = Boolean(
        result?.needsStoreSetup ?? result?.needsOnboarding ?? !storeName,
      );
      if (shouldSetupStore) {
        navigate('/lengkapi-toko', { replace: true });
        return;
      }
      showToast('Berhasil masuk dengan akun Google.', 'success');
      navigate('/', { replace: true });
    },
    [navigate, showToast],
  );

  const handleSelectScenario = async (scenario) => {
    setLoadingScenario(scenario);
    try {
      const options =
        scenario === 'new_user'
          ? {
              scenario: 'new_user',
              name: 'Ibu Sari Wulandari',
              email: `sari.warung.${Date.now().toString(36).slice(-4)}@gmail.com`,
            }
          : {
              scenario: 'existing',
              name: 'Pak Budi Santoso',
              email: 'budi@warungberkah.id',
            };

      const result = await loginWithGoogle(options);
      setPickerOpen(false);
      handleAuthResult(result);
    } catch (err) {
      showToast(err?.message || 'Gagal memproses akun Google. Silakan coba lagi.', 'danger');
    } finally {
      setLoadingScenario('');
    }
  };

  const handleRealGoogleSuccess = async (credentialResponse) => {
    const idToken = credentialResponse?.credential;
    if (!idToken) {
      showToast('Token Google tidak ditemukan. Silakan coba lagi.', 'danger');
      return;
    }
    setLoadingScenario('real');
    try {
      const result = await loginWithGoogle({ idToken });
      handleAuthResult(result);
    } catch (err) {
      showToast(err?.message || 'Gagal memproses akun Google. Silakan coba lagi.', 'danger');
    } finally {
      setLoadingScenario('');
    }
  };

  if (HAS_REAL_GOOGLE_CLIENT) {
    const googleContent = (
      <div
        ref={containerRef}
        className={cn(
          'flex min-h-10 w-full max-w-[400px] items-center justify-center',
          (disabled || loadingScenario) && 'pointer-events-none opacity-55',
          className,
        )}
      >
        {active && containerWidth > 0 ? (
          <div className="flex w-full justify-center">
            <GoogleLogin
              onSuccess={handleRealGoogleSuccess}
              onError={() => showToast('Proses Google dibatalkan.', 'neutral')}
              theme={effectiveDark ? 'filled_black' : 'outline'}
              size="large"
              shape="pill"
              text="continue_with"
              logo_alignment="center"
              width={containerWidth}
              locale="id"
            />
          </div>
        ) : (
          <div
            aria-hidden="true"
            className={cn(
              'h-10 w-full rounded-full border',
              forceLight ? 'border-[#E5E2DC] bg-[#FFFFFF]' : 'border-border bg-card',
            )}
          />
        )}
      </div>
    );

    if (hasParentProvider) {
      return googleContent;
    }

    return (
      <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID} locale="id">
        {googleContent}
      </GoogleOAuthProvider>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled || Boolean(loadingScenario)}
        onClick={() => {
          if (!USE_MOCK) {
            showToast(
              'Autentikasi Google belum aktif karena Google Client ID masih placeholder.',
              'neutral',
            );
            return;
          }
          setPickerOpen(true);
        }}
        className={cn(
          'mx-auto flex h-10 w-full max-w-[400px] items-center justify-center gap-2.5 rounded-full border border-[#DADCE0] bg-[#FFFFFF] px-4 text-[14px] font-medium text-[#202022] transition-colors duration-150 hover:border-[#D2D5DB] hover:bg-[#F8F9FA] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
          !forceLight &&
            'dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#F5F4F0] dark:hover:bg-[#2E2E32]',
          buttonClassName,
          className,
        )}
      >
        <GoogleLogoSvg />
        <span>{label}</span>
      </button>

      <Dialog
        open={pickerOpen}
        onOpenChange={(next) => (!loadingScenario ? setPickerOpen(next) : undefined)}
      >
        <DialogContent
          ariaLabel="Simulasi akun Google"
          dismissible={!loadingScenario}
          className={cn(forceLight && 'auth-force-light')}
        >
          <DialogHeader>
            <DialogTitle>Pilih Simulasi Akun Google</DialogTitle>
            <DialogDescription>
              Mode lokal aktif. Pilih akun untuk masuk langsung atau lanjut membuat profil warung
              baru.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={Boolean(loadingScenario)}
              onClick={() => handleSelectScenario('existing')}
              className="flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left transition-all duration-150 ease-out hover:bg-muted active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
                  <UserCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-card text-foreground">Akun Warung Terdaftar</p>
                  <p className="truncate text-caption text-muted-foreground">
                    Pak Budi Santoso · budi@warungberkah.id
                  </p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={Boolean(loadingScenario)}
              onClick={() => handleSelectScenario('new_user')}
              className="flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left transition-all duration-150 ease-out hover:bg-muted active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand">
                  <UserPlus className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-card text-foreground">Akun Google Baru</p>
                  <p className="truncate text-caption text-muted-foreground">
                    Ibu Sari Wulandari · Lanjut ke Lengkapi Data Toko
                  </p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={Boolean(loadingScenario)}
              onClick={() => setPickerOpen(false)}
              className="w-full sm:w-auto"
            >
              Batal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default GoogleAuthButton;
