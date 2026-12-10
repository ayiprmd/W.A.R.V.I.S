import * as React from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogOut, Mic } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { AppShell } from '@/components/global/AppShell';
import { GlobalToast } from '@/components/global/GlobalToast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { HomePage } from '@/pages/HomePage';
import { ProductsPage } from '@/pages/ProductsPage';
import { TransactionsPage } from '@/pages/TransactionsPage';
import { RestockPage } from '@/pages/RestockPage';

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background px-4 text-foreground">
      <Loader2 className="h-6 w-6 animate-spin text-foreground" aria-hidden="true" />
      <p className="text-body-sm text-muted-foreground">Memuat sesi warung...</p>
    </div>
  );
}

function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <AuthLoadingScreen />;
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function PublicAuthRoute() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) return <AuthLoadingScreen />;
  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}

function PagePlaceholder({ title, description, showLogout = false }) {
  const { openDrawer } = useJarvis();
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <section className="flex flex-col gap-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-title text-foreground">{title}</h1>
          <Badge variant="neutral">Siap Fase 3 Batch C</Badge>
        </div>
        <p className="text-body-sm text-muted-foreground">{description}</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Pusat Komando Suara Tetap Aktif</CardTitle>
          <CardDescription>
            Halaman ini akan dilengkapi pada batch berikutnya. Sementara itu, Jarvis Drawer tetap
            dapat dipakai untuk mencatat penjualan, kasbon, dan restock.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="brand" onClick={() => openDrawer()} className="w-full sm:w-auto">
            <Mic className="h-5 w-5" aria-hidden="true" />
            Buka Jarvis Drawer
          </Button>
        </CardContent>
      </Card>

      {showLogout ? (
        <Card>
          <CardHeader>
            <CardTitle>Sesi Akun</CardTitle>
            <CardDescription>
              Keluar untuk kembali ke halaman masuk atau menguji akun lain.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="destructive" onClick={handleLogout} className="w-full sm:w-auto">
              <LogOut className="h-5 w-5" aria-hidden="true" />
              Keluar dari Akun
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </section>
  );
}

export function App() {
  return (
    <>
      <GlobalToast />
      <Routes>
      {/* Rute Publik / Auth (Halaman 1) */}
      <Route element={<PublicAuthRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      {/* Rute Terproteksi (dibungkus AppShell) */}
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/produk" element={<ProductsPage />} />
        <Route path="/transaksi" element={<TransactionsPage />} />
        <Route path="/restock" element={<RestockPage />} />
        <Route
          path="/laporan"
          element={
            <PagePlaceholder
              title="Laporan & Analitik"
              description="Grafik omzet dan laba bersih, produk terlaris, serta barang jarang laku."
            />
          }
        />
        <Route
          path="/riwayat-agen"
          element={
            <PagePlaceholder
              title="Riwayat Aktivitas Agen"
              description="Catatan audit seluruh perintah suara, persetujuan HITL, dan verifikasi PIN."
            />
          }
        />
        <Route
          path="/pengaturan"
          element={
            <PagePlaceholder
              title="Pengaturan Toko & Integrasi"
              description="Profil warung, ubah PIN 6 digit, mode simulasi WhatsApp, dan preferensi suara."
              showLogout
            />
          }
        />
      </Route>

      {/* Fallback rute tidak dikenal */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}

export default App;
