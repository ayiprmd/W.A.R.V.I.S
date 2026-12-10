import * as React from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogOut, Mic } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { AppShell } from '@/components/global/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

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

function AuthPlaceholderPage({ mode = 'login' }) {
  const { loginDemoMode } = useAuth();
  const navigate = useNavigate();
  const [isEnteringDemo, setIsEnteringDemo] = React.useState(false);

  const isRegister = mode === 'register';

  const handleDemoLogin = async () => {
    setIsEnteringDemo(true);
    try {
      await loginDemoMode();
      navigate('/', { replace: true });
    } finally {
      setIsEnteringDemo(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col justify-center bg-background px-4 py-8 text-foreground">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <header className="space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-primary font-mono-code text-section font-semibold text-primary-foreground">
              W
            </span>
            <div>
              <h1 className="text-title text-foreground">Warung Jarvis</h1>
              <p className="text-caption text-muted-foreground">W.A.R.V.I.S</p>
            </div>
          </div>
          <p className="text-body-sm text-muted-foreground">
            Catat penjualan, stok, kasbon, dan restock warung lewat suara.
          </p>
        </header>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <Badge variant="selected">Mode Demo</Badge>
              <span className="font-mono-code text-caption text-muted-foreground">
                PIN: 123456
              </span>
            </div>
            <CardTitle className="mt-2">Coba langsung dengan data warung contoh</CardTitle>
            <CardDescription>
              Masuk tanpa daftar untuk menguji navigasi, Jarvis Voice Drawer, kartu HITL 3 tingkat,
              dan verifikasi PIN 6 digit.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="brand"
              loading={isEnteringDemo}
              onClick={handleDemoLogin}
              className="w-full"
            >
              Masuk Mode Demo
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{isRegister ? 'Daftar Toko' : 'Masuk ke Toko'}</CardTitle>
            <CardDescription>
              Form {isRegister ? 'pendaftaran toko' : 'login email dan Google OAuth'} akan
              dilengkapi pada Fase 3.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-2 text-body-sm">
            <span className="text-muted-foreground">
              {isRegister ? 'Sudah punya akun?' : 'Belum punya akun?'}
            </span>
            <Link
              to={isRegister ? '/login' : '/register'}
              className="inline-flex min-h-12 items-center px-2 font-semibold text-foreground underline underline-offset-4"
            >
              {isRegister ? 'Halaman Masuk' : 'Daftar Toko'}
            </Link>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

function PagePlaceholder({ title, description, showVoiceTests = false, showLogout = false }) {
  const { openDrawer, simulateVoiceCommand } = useJarvis();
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
          <Badge variant="neutral">Kerangka Fase 2</Badge>
        </div>
        <p className="text-body-sm text-muted-foreground">{description}</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Uji Komponen Global Jarvis</CardTitle>
          <CardDescription>
            Buka Jarvis Voice Drawer untuk mencoba simulasi suara, kartu HITL 3 tingkat risiko,
            dan verifikasi PIN 6 digit.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button variant="brand" onClick={() => openDrawer()} className="w-full sm:w-auto">
            <Mic className="h-5 w-5" aria-hidden="true" />
            Buka Jarvis Drawer
          </Button>

          {showVoiceTests ? (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button
                variant="secondary"
                onClick={() => simulateVoiceCommand('Catat Aqua 600ml laku 5')}
              >
                Tes Risiko Rendah
              </Button>
              <Button
                variant="secondary"
                onClick={() => simulateVoiceCommand('Koreksi transaksi terakhir')}
              >
                Tes Risiko Sedang
              </Button>
              <Button
                variant="secondary"
                onClick={() => simulateVoiceCommand('Buat pesanan restock')}
              >
                Tes Risiko Tinggi · PIN
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {showLogout ? (
        <Card>
          <CardHeader>
            <CardTitle>Sesi Akun</CardTitle>
            <CardDescription>
              Keluar untuk menguji pengalihan rute terproteksi ke halaman login.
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
    <Routes>
      {/* Rute Publik / Auth */}
      <Route element={<PublicAuthRoute />}>
        <Route path="/login" element={<AuthPlaceholderPage mode="login" />} />
        <Route path="/register" element={<AuthPlaceholderPage mode="register" />} />
      </Route>

      {/* Rute Terproteksi (dibungkus AppShell) */}
      <Route element={<ProtectedRoute />}>
        <Route
          path="/"
          element={
            <PagePlaceholder
              title="Beranda"
              description="Ringkasan omzet harian, peringatan stok dan kasbon, serta pusat komando Jarvis."
              showVoiceTests
            />
          }
        />
        <Route
          path="/produk"
          element={
            <PagePlaceholder
              title="Produk, Supplier & Stok Opname"
              description="Kelola katalog barang, daftar supplier, dan pengecekan stok fisik warung."
            />
          }
        />
        <Route
          path="/transaksi"
          element={
            <PagePlaceholder
              title="Riwayat Transaksi & Kasbon"
              description="Pantau penjualan tunai, koreksi transaksi, dan buku piutang pelanggan."
            />
          }
        />
        <Route
          path="/restock"
          element={
            <PagePlaceholder
              title="Restock Proaktif & Pesanan Supplier"
              description="Rekomendasi restock otomatis, draf PO WhatsApp, dan penerimaan barang."
            />
          }
        />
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
  );
}

export default App;
