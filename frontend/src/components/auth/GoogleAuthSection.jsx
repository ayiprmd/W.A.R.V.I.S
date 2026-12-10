import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, UserCheck, UserPlus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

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
 * Tombol Google OAuth 2.0 + modal pilihan simulasi mock untuk pengujian lokal:
 * - Akun Warung Terdaftar -> langsung masuk ke /
 * - Akun Google Baru -> memicu needsOnboarding: true untuk membuka OnboardingModal
 */
export function GoogleAuthSection({ label = 'Lanjutkan dengan Google', disabled = false }) {
  const { loginWithGoogleMock } = useAuth();
  const { showToast } = useJarvis();
  const navigate = useNavigate();

  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [loadingScenario, setLoadingScenario] = React.useState('');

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

      const result = await loginWithGoogleMock(options);
      setPickerOpen(false);

      if (!result?.needsOnboarding) {
        showToast('Berhasil masuk dengan akun Google.', 'success');
        navigate('/', { replace: true });
      }
    } catch (err) {
      showToast(err?.message || 'Gagal memproses akun Google. Silakan coba lagi.', 'danger');
    } finally {
      setLoadingScenario('');
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => setPickerOpen(true)}
        className="w-full bg-card text-foreground hover:bg-muted"
      >
        <GoogleLogoSvg />
        <span>{label}</span>
      </Button>

      <Dialog open={pickerOpen} onOpenChange={(next) => (!loadingScenario ? setPickerOpen(next) : undefined)}>
        <DialogContent ariaLabel="Simulasi akun Google" dismissible={!loadingScenario}>
          <DialogHeader>
            <DialogTitle>Pilih Simulasi Akun Google</DialogTitle>
            <DialogDescription>
              Mode lokal aktif. Pilih salah satu akun contoh untuk menguji alur login langsung atau
              onboarding toko baru.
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
                    Ibu Sari Wulandari · Lanjut ke Form Lengkapi Toko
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

export default GoogleAuthSection;
