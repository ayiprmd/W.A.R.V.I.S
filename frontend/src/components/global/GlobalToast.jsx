import { createPortal } from 'react-dom';
import { Check, CircleAlert, Info, X } from 'lucide-react';
import { useJarvis } from '@/context/JarvisContext';

/**
 * Notifikasi toast global yang selalu terkunci di tengah atas viewport penuh
 * (top-center pada mobile maupun desktop >= 768px tanpa tergeser sidebar).
 */
export function GlobalToast() {
  const { toast, dismissToast } = useJarvis();

  if (!toast || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[calc(1rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 w-full max-w-md px-4 pointer-events-none"
    >
      <div
        key={toast.id}
        className="pointer-events-auto flex w-full items-center gap-2.5 rounded-md border border-border bg-card px-3.5 py-3 font-sans text-foreground shadow-[var(--shadow-fab)] animate-toast-in"
      >
        {toast.tone === 'danger' ? (
          <CircleAlert
            className="h-5 w-5 shrink-0 text-status-critical-fg"
            aria-hidden="true"
          />
        ) : toast.tone === 'neutral' ? (
          <Info
            className="h-5 w-5 shrink-0 text-status-neutral-fg"
            aria-hidden="true"
          />
        ) : (
          <Check
            className="h-5 w-5 shrink-0 text-status-safe-fg"
            aria-hidden="true"
          />
        )}
        <p className="min-w-0 flex-1 text-body-sm text-foreground">{toast.message}</p>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Tutup notifikasi"
          className="-mr-2 inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>,
    document.body,
  );
}

export default GlobalToast;
