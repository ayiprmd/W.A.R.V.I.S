import * as React from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { CircleAlert } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { authService } from '@/services/api';
import { AppShell } from '@/components/global/AppShell';
import { GlobalToast } from '@/components/global/GlobalToast';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { AppShellSkeleton, PageContentSkeleton } from '@/components/ui/PageSkeleton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { LoginPage } from '@/pages/LoginPage';
import { CompleteStoreSetupPage } from '@/pages/CompleteStoreSetupPage';
import { HomePage } from '@/pages/HomePage';

const LandingPage = React.lazy(() => import('@/pages/LandingPage'));

const ProductsPage = React.lazy(() =>
  import('@/pages/ProductsPage').then((mod) => ({ default: mod.ProductsPage })),
);
const TransactionsPage = React.lazy(() =>
  import('@/pages/TransactionsPage').then((mod) => ({ default: mod.TransactionsPage })),
);
const RestockPage = React.lazy(() =>
  import('@/pages/RestockPage').then((mod) => ({ default: mod.RestockPage })),
);
const ReportsPage = React.lazy(() =>
  import('@/pages/ReportsPage').then((mod) => ({ default: mod.ReportsPage })),
);
const AgentHistoryPage = React.lazy(() =>
  import('@/pages/AgentHistoryPage').then((mod) => ({ default: mod.AgentHistoryPage })),
);
const SettingsPage = React.lazy(() =>
  import('@/pages/SettingsPage').then((mod) => ({ default: mod.SettingsPage })),
);

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-dvh items-center justify-center bg-background px-4 text-foreground">
          <Card className="w-full max-w-md p-6 text-center">
            <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-status-critical-bg text-status-critical-fg">
              <CircleAlert className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-section text-foreground">Halaman gagal dimuat</h1>
            <p className="mt-1.5 text-body-sm text-muted-foreground">
              Terjadi kendala sementara di tampilan aplikasi. Muat ulang halaman untuk melanjutkan.
            </p>
            <Button
              type="button"
              variant="default"
              onClick={() => window.location.reload()}
              className="mt-5 w-full"
            >
              Muat Ulang Halaman
            </Button>
          </Card>
        </main>
      );
    }
    return this.props.children;
  }
}

function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useJarvis();
  const resetToken = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    if (!resetToken) {
      setErrorMsg('Tautan reset tidak valid atau sudah kedaluwarsa.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi tidak sama.');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.resetPassword({ token: resetToken, newPassword });
      showToast('Kata sandi berhasil diubah, silakan masuk.', 'success');
      navigate('/login', { replace: true });
    } catch (err) {
      setErrorMsg(err?.message || 'Tautan reset kedaluwarsa atau sudah digunakan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-dvh bg-background px-4 py-8 text-foreground">
      <div className="mx-auto flex w-full max-w-[420px] flex-col gap-5">
        <header className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary font-mono-code text-section font-semibold text-primary-foreground">
              N
            </span>
            <div>
              <h1 className="text-title font-bold text-foreground">Notara</h1>
              <p className="text-caption text-muted-foreground">Asisten Usaha</p>
            </div>
          </div>
          <ThemeToggle size="sm" />
        </header>

        <Card>
          <CardHeader>
            <CardTitle>Buat Kata Sandi Baru</CardTitle>
            <CardDescription>
              Masukkan kata sandi baru minimal 8 karakter untuk akun warung Anda.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="reset-new-password">Kata Sandi Baru</Label>
                <Input
                  id="reset-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder="Minimal 8 karakter"
                  autoComplete="new-password"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reset-confirm-password">Konfirmasi Kata Sandi Baru</Label>
                <Input
                  id="reset-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder="Ulangi kata sandi baru"
                  autoComplete="new-password"
                />
              </div>
              {errorMsg ? (
                <p role="alert" className="text-body-sm font-medium text-destructive">
                  {errorMsg}
                </p>
              ) : null}
              <Button type="submit" variant="default" loading={isSubmitting} className="w-full">
                Simpan Kata Sandi
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-body-sm text-muted-foreground">
          <Link
            to="/login"
            className="inline-flex min-h-12 items-center font-semibold text-foreground underline underline-offset-4"
          >
            Kembali ke halaman masuk
          </Link>
        </p>
      </div>
    </main>
  );
}

function AuthLoadingScreen() {
  return <AppShellSkeleton label="Memuat sesi warung" />;
}

function LandingLoadingScreen() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Memuat halaman utama"
      className="min-h-dvh bg-background"
    />
  );
}

function ProtectedRoute() {
  const { isAuthenticated, hasPendingStoreSetup, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <AuthLoadingScreen />;
  if (hasPendingStoreSetup) {
    return <Navigate to="/lengkapi-toko" replace />;
  }
  if (!isAuthenticated) {
    if (location.pathname === '/') {
      return (
        <React.Suspense fallback={<LandingLoadingScreen />}>
          <LandingPage />
        </React.Suspense>
      );
    }
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return (
    <AppShell>
      <React.Suspense
        fallback={<PageContentSkeleton label="Memuat halaman warung" />}
      >
        <Outlet />
      </React.Suspense>
    </AppShell>
  );
}

function PublicAuthRoute() {
  const { isAuthenticated, hasPendingStoreSetup, isLoading } = useAuth();

  if (isLoading) return <AuthLoadingScreen />;
  if (hasPendingStoreSetup) {
    return <Navigate to="/lengkapi-toko" replace />;
  }
  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}

function StoreSetupRoute() {
  const { isAuthenticated, hasPendingStoreSetup, isLoading } = useAuth();

  if (isLoading) return <AuthLoadingScreen />;
  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }
  if (!hasPendingStoreSetup) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

export function App() {
  return (
    <AppErrorBoundary>
      <GlobalToast />
      <Routes>
        {/* Rute Landing Publik (selalu dapat diakses saat guest maupun sudah login) */}
        <Route
          path="/landing"
          element={
            <React.Suspense fallback={<LandingLoadingScreen />}>
              <LandingPage />
            </React.Suspense>
          }
        />

        {/* Rute Publik / Auth (Halaman 1) */}
        <Route element={<PublicAuthRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<LoginPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>

        {/* Rute Lengkapi Data Toko (khusus akun Google baru sebelum akses aplikasi) */}
        <Route element={<StoreSetupRoute />}>
          <Route path="/lengkapi-toko" element={<CompleteStoreSetupPage />} />
        </Route>

        {/* Rute Terproteksi (Halaman 2 sampai 8, dibungkus AppShell) */}
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/produk" element={<ProductsPage />} />
          <Route path="/transaksi" element={<TransactionsPage />} />
          <Route path="/restock" element={<RestockPage />} />
          <Route path="/laporan" element={<ReportsPage />} />
          <Route path="/riwayat-agen" element={<AgentHistoryPage />} />
          <Route path="/pengaturan" element={<SettingsPage />} />
        </Route>

        {/* Fallback rute tidak dikenal */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppErrorBoundary>
  );
}

export default App;
