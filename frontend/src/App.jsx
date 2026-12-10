import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { AppShell } from '@/components/global/AppShell';
import { GlobalToast } from '@/components/global/GlobalToast';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { HomePage } from '@/pages/HomePage';
import { ProductsPage } from '@/pages/ProductsPage';
import { TransactionsPage } from '@/pages/TransactionsPage';
import { RestockPage } from '@/pages/RestockPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { AgentHistoryPage } from '@/pages/AgentHistoryPage';
import { SettingsPage } from '@/pages/SettingsPage';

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
    </>
  );
}

export default App;
