import * as React from 'react';
import { flushSync } from 'react-dom';

const THEME_STORAGE_KEY = 'notara-theme';
const THEME_BUBBLE_CLASS = 'theme-bubble-transition';
const THEME_BUBBLE_REVERSE_CLASS = 'theme-bubble-reverse';

const ThemeContext = React.createContext({
  theme: 'light',
  isDark: false,
  setTheme: () => {},
  toggleTheme: () => {},
});

function readStoredTheme() {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyThemeToDocument(theme) {
  if (typeof document === 'undefined') return;
  const isDark = theme === 'dark';
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', isDark ? '#141415' : '#FBFAF6');
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = React.useState(readStoredTheme);
  const themeRef = React.useRef(theme);
  const transitionIdRef = React.useRef(0);

  React.useLayoutEffect(() => {
    themeRef.current = theme;
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Abaikan jika penyimpanan lokal dibatasi browser
    }
  }, [theme]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleStorage = (event) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next = event.newValue === 'dark' ? 'dark' : 'light';
      setThemeState(next);
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const setTheme = React.useCallback((nextTheme) => {
    setThemeState((prev) => {
      const resolved = typeof nextTheme === 'function' ? nextTheme(prev) : nextTheme;
      return resolved === 'dark' ? 'dark' : 'light';
    });
  }, []);

  const toggleTheme = React.useCallback((origin) => {
    const switchTheme = () => {
      setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
    };

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const canAnimateBubble =
      origin &&
      typeof origin.x === 'number' &&
      typeof origin.y === 'number' &&
      typeof document !== 'undefined' &&
      typeof document.startViewTransition === 'function' &&
      !prefersReducedMotion;

    if (!canAnimateBubble) {
      switchTheme();
      return;
    }

    const isReversingToLight = themeRef.current === 'dark';
    const { x, y } = origin;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const root = document.documentElement;
    const currentId = transitionIdRef.current + 1;
    transitionIdRef.current = currentId;

    root.style.setProperty('--theme-bubble-x', `${x}px`);
    root.style.setProperty('--theme-bubble-y', `${y}px`);
    root.style.setProperty('--theme-bubble-r', `${Math.ceil(endRadius)}px`);
    root.classList.add(THEME_BUBBLE_CLASS);
    root.classList.toggle(THEME_BUBBLE_REVERSE_CLASS, isReversingToLight);

    const clearBubbleClasses = () => {
      if (transitionIdRef.current === currentId) {
        root.classList.remove(THEME_BUBBLE_CLASS, THEME_BUBBLE_REVERSE_CLASS);
        root.style.removeProperty('--theme-bubble-x');
        root.style.removeProperty('--theme-bubble-y');
        root.style.removeProperty('--theme-bubble-r');
      }
    };

    let transition;
    try {
      transition = document.startViewTransition(() => {
        flushSync(() => {
          switchTheme();
        });
      });
    } catch {
      clearBubbleClasses();
      switchTheme();
      return;
    }

    transition.finished.catch(() => {}).finally(clearBubbleClasses);
  }, []);

  const value = React.useMemo(
    () => ({
      theme,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return React.useContext(ThemeContext);
}

export { THEME_STORAGE_KEY };
export default ThemeContext;
