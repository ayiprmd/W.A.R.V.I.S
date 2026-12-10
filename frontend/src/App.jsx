import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { formatRupiah } from '@/lib/utils';

export function App() {
  const { isAuthenticated, isDemo, store, loginDemoMode, logout } = useAuth();
  const { voiceState, isOnline } = useJarvis();

  return (
    <main className="min-h-dvh bg-background px-4 py-6 text-foreground">
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <header className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-title text-foreground">W.A.R.V.I.S</h1>
            <p className="text-body-sm text-muted-foreground">
              Fondasi Fase 1 siap digunakan
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isDemo ? <Badge variant="demo">DEMO</Badge> : null}
            <Badge variant={isOnline ? 'low' : 'neutral'} dot>
              {isOnline ? 'Online' : 'Offline'}
            </Badge>
          </div>
        </header>

        <Card>
          <CardHeader>
            <CardTitle>{store?.name || 'Warung Berkah Jaya'}</CardTitle>
            <CardDescription>
              Status suara: <span className="font-mono-code">{voiceState}</span>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-muted-foreground">Contoh nominal tabular</span>
              <span className="text-card font-bold tabular-nums">{formatRupiah(1245000)}</span>
            </div>
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-muted-foreground">PIN default demo</span>
              <span className="font-mono-code font-semibold text-foreground">123456</span>
            </div>
            {isAuthenticated ? (
              <Button variant="outline" className="w-full" onClick={logout}>
                Keluar dari Sesi
              </Button>
            ) : (
              <Button variant="brand" className="w-full" onClick={loginDemoMode}>
                Masuk Mode Demo
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default App;
