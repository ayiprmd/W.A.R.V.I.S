import * as React from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { JarvisMascot } from '@/components/global/JarvisMascot';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { href: '#fitur', label: 'Fitur' },
  { href: '#cara-kerja', label: 'Cara Kerja' },
  { href: '#keamanan', label: 'Keamanan' },
  { href: '#faq', label: 'FAQ' },
];

const DARK_GRADIENT_PILL_CLASS =
  'border border-[#3D3D43]/90 bg-gradient-to-b from-[#45454C] via-[#28282C] to-[#151517] shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_4px_12px_rgba(20,20,22,0.22)] dark:border-[#52525A]/85 dark:from-[#4C4C54] dark:via-[#2C2C31] dark:to-[#18181B] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_14px_rgba(0,0,0,0.48)]';

export function LandingNavbar({ onNavigateAnchor }) {
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [activeNavHref, setActiveNavHref] = React.useState(null);
  const [hoverIndicator, setHoverIndicator] = React.useState({
    left: 0,
    width: 0,
    visible: false,
    glide: false,
  });
  const menuButtonRef = React.useRef(null);
  const navLinksRef = React.useRef(null);
  const indicatorVisibleRef = React.useRef(false);

  const showHoverIndicator = React.useCallback((href, targetEl) => {
    if (!targetEl) return;
    const shouldGlide = indicatorVisibleRef.current;
    indicatorVisibleRef.current = true;
    setActiveNavHref(href);
    setHoverIndicator({
      left: targetEl.offsetLeft,
      width: targetEl.offsetWidth,
      visible: true,
      glide: shouldGlide,
    });
  }, []);

  const hideHoverIndicator = React.useCallback(() => {
    indicatorVisibleRef.current = false;
    setActiveNavHref(null);
    setHoverIndicator((prev) => (prev.visible ? { ...prev, visible: false, glide: false } : prev));
  }, []);

  const handleNavBlur = React.useCallback(
    (event) => {
      if (!navLinksRef.current?.contains(event.relatedTarget)) {
        hideHoverIndicator();
      }
    },
    [hideHoverIndicator],
  );

  React.useEffect(() => {
    if (!isMenuOpen || typeof window === 'undefined') return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMenuOpen]);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const desktopQuery = window.matchMedia('(min-width: 768px)');
    const handleViewportChange = (event) => {
      if (event.matches) {
        setIsMenuOpen(false);
      }
    };

    if (typeof desktopQuery.addEventListener === 'function') {
      desktopQuery.addEventListener('change', handleViewportChange);
      return () => desktopQuery.removeEventListener('change', handleViewportChange);
    }

    desktopQuery.addListener(handleViewportChange);
    return () => desktopQuery.removeListener(handleViewportChange);
  }, []);

  const handleAnchorClick = (event, href, options) => {
    setIsMenuOpen(false);
    if (typeof onNavigateAnchor === 'function') {
      event.preventDefault();
      onNavigateAnchor(href, options);
    }
  };

  return (
    <>
      {isMenuOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setIsMenuOpen(false)}
          className="fixed inset-0 z-[45] bg-[#202022]/15 dark:bg-black/50 md:hidden"
        />
      ) : null}

      <header className="sticky top-3 z-50 px-4 sm:top-4">
        <div className="relative mx-auto max-w-5xl">
          <nav
            aria-label="Navigasi landing"
            className="flex items-center justify-between gap-2 rounded-full border border-[#E5E2DC] bg-[#FFFFFF]/90 px-3 py-2 shadow-[0_8px_24px_rgba(32,32,34,0.06)] backdrop-blur-md dark:border-[#2E2E32] dark:bg-[#1C1C1E]/90 dark:shadow-[0_8px_24px_rgba(0,0,0,0.38)] sm:px-5"
          >
            <a
              href="#top"
              onClick={(event) => handleAnchorClick(event, '#top')}
              className="flex min-w-0 items-center gap-2 rounded-full pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 dark:focus-visible:ring-[#F5F4F0] dark:focus-visible:ring-offset-[#1C1C1E]"
            >
              <JarvisMascot variant="idle" size="xs" />
              <span className="min-w-0 leading-none">
                <span className="block truncate font-heading text-sm font-semibold tracking-[-0.02em] text-[#202022] dark:text-[#F5F4F0] sm:text-[15px]">
                  Notara
                </span>
                <span className="block truncate text-[11px] leading-tight text-[#66645E] dark:text-[#A09E97]">
                  Asisten Usaha
                </span>
              </span>
            </a>

            <div
              ref={navLinksRef}
              onMouseLeave={hideHoverIndicator}
              onBlur={handleNavBlur}
              className="relative hidden items-center gap-1 md:flex lg:gap-1.5"
            >
              <span
                aria-hidden="true"
                style={{
                  transform: `translate3d(${hoverIndicator.left}px, 0, 0)`,
                  width: `${hoverIndicator.width}px`,
                }}
                className={cn(
                  'pointer-events-none absolute top-0 bottom-0 left-0 rounded-full will-change-[transform,width,opacity] motion-reduce:transition-none',
                  DARK_GRADIENT_PILL_CLASS,
                  hoverIndicator.glide
                    ? 'transition-[transform,width,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]'
                    : 'transition-opacity duration-150 ease-out',
                  hoverIndicator.visible ? 'opacity-100' : 'opacity-0',
                )}
              />

              {NAV_LINKS.map((link) => {
                const isHovered = activeNavHref === link.href;
                return (
                  <a
                    key={link.href}
                    href={link.href}
                    onMouseEnter={(event) => showHoverIndicator(link.href, event.currentTarget)}
                    onFocus={(event) => showHoverIndicator(link.href, event.currentTarget)}
                    onClick={(event) => handleAnchorClick(event, link.href)}
                    className={cn(
                      'relative z-10 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] dark:focus-visible:ring-[#F5F4F0]',
                      isHovered
                        ? 'text-[#FFFFFF]'
                        : 'text-[#202022]/80 dark:text-[#F5F4F0]/80',
                    )}
                  >
                    {link.label}
                  </a>
                );
              })}
            </div>

            <div className="hidden shrink-0 items-center gap-1.5 md:flex sm:gap-2">
              <ThemeToggle size="md" />
              <Link
                to="/login"
                className="inline-flex min-h-10 items-center rounded-full border border-transparent px-3.5 py-1.5 text-sm font-medium text-[#202022]/80 transition-[color,background,border-color,box-shadow] duration-200 hover:border-[#3D3D43]/90 hover:bg-gradient-to-b hover:from-[#45454C] hover:via-[#28282C] hover:to-[#151517] hover:text-[#FFFFFF] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_4px_12px_rgba(20,20,22,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] dark:text-[#F5F4F0]/80 dark:hover:border-[#52525A]/85 dark:hover:from-[#4C4C54] dark:hover:via-[#2C2C31] dark:hover:to-[#18181B] dark:hover:text-[#FFFFFF] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_14px_rgba(0,0,0,0.48)] dark:focus-visible:ring-[#F5F4F0]"
              >
                Masuk
              </Link>
              <Link
                to="/register"
                className="inline-flex min-h-10 items-center justify-center rounded-full bg-[#F55814] px-4 py-2 text-sm font-medium text-[#FFFFFF] transition-colors duration-200 hover:bg-[#202022] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 dark:hover:bg-[#F5F4F0] dark:hover:text-[#141415] dark:focus-visible:ring-[#F5F4F0]"
              >
                Daftar Toko
              </Link>
            </div>

            <div className="flex shrink-0 items-center gap-2 md:hidden">
              <ThemeToggle size="md" />
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setIsMenuOpen((prev) => !prev)}
                aria-label={isMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
                aria-expanded={isMenuOpen}
                aria-controls="landing-mobile-menu"
                className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E5E2DC] bg-[#FFFFFF] text-[#202022] transition-colors duration-200 hover:border-[#202022] hover:bg-[#202022] hover:text-[#FFFFFF] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#F5F4F0] dark:hover:border-[#F5F4F0] dark:hover:bg-[#F5F4F0] dark:hover:text-[#141415] dark:focus-visible:ring-[#F5F4F0]"
              >
                <Menu
                  className={cn(
                    'h-5 w-5 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none',
                    isMenuOpen ? 'scale-75 rotate-45 opacity-0' : 'scale-100 rotate-0 opacity-100',
                  )}
                  aria-hidden="true"
                />
                <X
                  className={cn(
                    'absolute h-5 w-5 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none',
                    isMenuOpen ? 'scale-100 rotate-0 opacity-100' : 'scale-75 -rotate-45 opacity-0',
                  )}
                  aria-hidden="true"
                />
              </button>
            </div>
          </nav>

          {/* Panel Menu Dropdown Melayang Khusus Mobile */}
          <div
            id="landing-mobile-menu"
            aria-hidden={!isMenuOpen}
            inert={!isMenuOpen ? true : undefined}
            className={cn(
              'absolute inset-x-0 top-full mt-2 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]/95 p-3 shadow-[0_16px_40px_rgba(32,32,34,0.10)] backdrop-blur-md transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none dark:border-[#2E2E32] dark:bg-[#1C1C1E]/95 dark:shadow-[0_16px_40px_rgba(0,0,0,0.45)] md:hidden',
              isMenuOpen
                ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
                : 'pointer-events-none -translate-y-2 scale-[0.98] opacity-0',
            )}
          >
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(event) => handleAnchorClick(event, link.href, { offset: -92 })}
                  className="flex min-h-[44px] items-center rounded-xl border border-transparent px-3.5 py-2 text-sm font-medium text-[#202022] transition-[color,background,border-color,box-shadow] duration-200 hover:border-[#3D3D43]/90 hover:bg-gradient-to-b hover:from-[#45454C] hover:via-[#28282C] hover:to-[#151517] hover:text-[#FFFFFF] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] active:bg-gradient-to-b active:from-[#3A3A40] active:to-[#151517] active:text-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] dark:text-[#F5F4F0] dark:hover:border-[#52525A]/85 dark:hover:from-[#4C4C54] dark:hover:via-[#2C2C31] dark:hover:to-[#18181B] dark:hover:text-[#FFFFFF] dark:active:from-[#4C4C54] dark:active:to-[#18181B] dark:focus-visible:ring-[#F5F4F0]"
                >
                  {link.label}
                </a>
              ))}
            </div>

            <div role="separator" className="my-2 border-t border-[#E5E2DC] dark:border-[#2E2E32]" />

            <div className="grid grid-cols-2 gap-2">
              <Link
                to="/login"
                onClick={() => setIsMenuOpen(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#E5E2DC] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#202022] transition-colors duration-200 hover:border-[#202022] hover:bg-[#202022] hover:text-[#FFFFFF] active:border-[#202022] active:bg-[#202022] active:text-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] dark:border-[#2E2E32] dark:bg-[#252528] dark:text-[#F5F4F0] dark:hover:border-[#F5F4F0] dark:hover:bg-[#F5F4F0] dark:hover:text-[#141415]"
              >
                Masuk
              </Link>
              <Link
                to="/register"
                onClick={() => setIsMenuOpen(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#F55814] px-4 py-2 text-sm font-medium text-[#FFFFFF] transition-colors duration-200 hover:bg-[#202022] active:bg-[#202022] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 dark:hover:bg-[#F5F4F0] dark:hover:text-[#141415]"
              >
                Daftar Toko
              </Link>
            </div>
          </div>
        </div>
      </header>
    </>
  );
}

export default LandingNavbar;
