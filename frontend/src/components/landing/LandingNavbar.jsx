import * as React from 'react';
import { Link } from 'react-router-dom';
import { JarvisMascot } from '@/components/global/JarvisMascot';

const NAV_LINKS = [
  { href: '#fitur', label: 'Fitur' },
  { href: '#cara-kerja', label: 'Cara Kerja' },
  { href: '#keamanan', label: 'Keamanan' },
  { href: '#faq', label: 'FAQ' },
];

export function LandingNavbar({ onNavigateAnchor }) {
  const handleAnchorClick = (event, href) => {
    if (typeof onNavigateAnchor === 'function') {
      event.preventDefault();
      onNavigateAnchor(href);
    }
  };

  return (
    <header className="sticky top-3 z-40 px-4 sm:top-4">
      <nav
        aria-label="Navigasi landing"
        className="mx-auto flex max-w-5xl items-center justify-between gap-2 rounded-full border border-[#E5E2DC] bg-[#FFFFFF]/90 px-3 py-2 shadow-[0_8px_24px_rgba(32,32,34,0.06)] backdrop-blur-md sm:px-5"
      >
        <a
          href="#top"
          onClick={(event) => handleAnchorClick(event, '#top')}
          className="flex min-w-0 items-center gap-2 rounded-full pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2"
        >
          <JarvisMascot variant="idle" size="xs" />
          <span className="min-w-0 leading-none">
            <span className="block truncate text-sm font-bold tracking-tight text-[#202022] sm:text-[15px]">
              W.A.R.V.I.S
            </span>
            <span className="block truncate text-[11px] leading-tight text-[#66645E]">
              Warung Jarvis
            </span>
          </span>
        </a>

        <div className="hidden items-center gap-6 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(event) => handleAnchorClick(event, link.href)}
              className="rounded-full px-1 py-1 text-sm font-medium text-[#66645E] transition-colors duration-150 hover:text-[#202022] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022]"
            >
              {link.label}
            </a>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link
            to="/login"
            className="inline-flex min-h-10 items-center rounded-full px-2.5 py-2 text-xs font-medium text-[#202022] transition-colors duration-150 hover:text-[#F55814] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] sm:px-3 sm:text-sm"
          >
            Masuk
          </Link>
          <Link
            to="/register"
            className="inline-flex min-h-10 items-center justify-center rounded-full bg-[#F55814] px-3.5 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-[#D9480A] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 sm:px-4 sm:text-sm"
          >
            Daftar Toko
          </Link>
        </div>
      </nav>
    </header>
  );
}

export default LandingNavbar;
