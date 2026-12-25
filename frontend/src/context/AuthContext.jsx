import * as React from 'react';
import {
  AUTH_ONBOARDING_REQUIRED_EVENT,
  AUTH_UNAUTHORIZED_EVENT,
  authService,
  dashboardService,
  getStoredSession,
  getStoredToken,
  setStoredSession,
  setStoredToken,
} from '@/services/api';
import { formatTimeWIB } from '@/lib/utils';
import { armTutorialForNewAccount } from '@/lib/tutorialStorage';

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_DURATION_MS = 5 * 60 * 1000; // 5 menit sesuai PRD v2.1 §4.2 Alur 4

const AuthContext = React.createContext(null);

function resolveNeedsStoreSetup(payload) {
  const rawUser = payload?.user;
  const isDemoAccount = Boolean(
    payload?.isDemo ||
      payload?.role === 'demo' ||
      rawUser?.isDemo ||
      rawUser?.role === 'demo' ||
      payload?.store?.isDemo,
  );
  if (isDemoAccount) return false;
  if (payload?.needsStoreSetup !== undefined) return Boolean(payload.needsStoreSetup);
  if (payload?.needsOnboarding !== undefined) return Boolean(payload.needsOnboarding);
  if (rawUser?.needsStoreSetup !== undefined) return Boolean(rawUser.needsStoreSetup);
  if (rawUser?.needsOnboarding !== undefined) return Boolean(rawUser.needsOnboarding);
  if (!rawUser) return false;
  const storeName = String(
    payload?.store?.name ?? payload?.storeName ?? rawUser?.storeName ?? '',
  ).trim();
  return storeName.length === 0;
}

export function AuthProvider({ children }) {
  const [user, setUser] = React.useState(() => getStoredSession()?.user || null);
  const [store, setStore] = React.useState(() => getStoredSession()?.store || null);
  const [token, setToken] = React.useState(() => getStoredToken());
  const [isLoading, setIsLoading] = React.useState(() => Boolean(getStoredToken()));
  const [pinFailedAttempts, setPinFailedAttempts] = React.useState(0);
  const [pinLockUntil, setPinLockUntil] = React.useState(null);

  const isDemo = Boolean(user?.isDemo || user?.role === 'demo' || store?.isDemo);
  const needsStoreSetup = Boolean(
    user &&
      !isDemo &&
      (user.needsStoreSetup ||
        user.needsOnboarding ||
        !(store?.name || user.storeName || '').trim()),
  );
  const needsOnboarding = needsStoreSetup;
  const hasPendingStoreSetup = Boolean(token && user && needsStoreSetup);
  const isAuthenticated = Boolean(token && user && !needsStoreSetup);
  const isPinLocked = Boolean(!isDemo && pinLockUntil);
  const pinRemainingAttempts = Math.max(0, MAX_PIN_ATTEMPTS - pinFailedAttempts);

  // Lepaskan kunci PIN otomatis saat masa tunggu 5 menit selesai
  React.useEffect(() => {
    if (!pinLockUntil) return undefined;
    const remainingMs = Math.max(0, pinLockUntil - Date.now());
    const timer = setTimeout(() => {
      setPinLockUntil(null);
      setPinFailedAttempts(0);
    }, remainingMs);
    return () => clearTimeout(timer);
  }, [pinLockUntil]);

  const applySession = React.useCallback((payload) => {
    const nextToken = payload?.token || getStoredToken() || '';
    const nextNeedsStoreSetup = resolveNeedsStoreSetup(payload);
    const nextUser = payload?.user
      ? {
          ...payload.user,
          needsStoreSetup: nextNeedsStoreSetup,
          needsOnboarding: nextNeedsStoreSetup,
        }
      : null;
    const nextStore = nextNeedsStoreSetup ? null : payload?.store || null;

    setToken(nextToken);
    setUser(nextUser);
    setStore(nextStore);
    setPinFailedAttempts(0);
    setPinLockUntil(null);

    if (nextToken) {
      setStoredToken(nextToken);
    }
    if (nextUser) {
      setStoredSession({ token: nextToken, user: nextUser, store: nextStore });
    }
  }, []);

  // Dengarkan event 401 Unauthorized & 403 ONBOARDING_REQUIRED dari apiClient
  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleUnauthorized = () => {
      setToken('');
      setUser(null);
      setStore(null);
      setPinFailedAttempts(0);
      setPinLockUntil(null);
      setStoredToken('');
      setStoredSession(null);
    };
    const handleOnboardingRequired = () => {
      setStore(null);
      setUser((prev) => {
        if (!prev) return prev;
        const nextUser = {
          ...prev,
          storeId: null,
          storeName: '',
          needsStoreSetup: true,
          needsOnboarding: true,
        };
        const currentToken = getStoredToken();
        if (currentToken) {
          setStoredSession({ token: currentToken, user: nextUser, store: null });
        }
        return nextUser;
      });
    };
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    window.addEventListener(AUTH_ONBOARDING_REQUIRED_EVENT, handleOnboardingRequired);
    return () => {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
      window.removeEventListener(AUTH_ONBOARDING_REQUIRED_EVENT, handleOnboardingRequired);
    };
  }, []);

  const refreshSession = React.useCallback(async () => {
    const existingToken = getStoredToken();
    if (!existingToken) {
      setUser(null);
      setStore(null);
      setToken('');
      setIsLoading(false);
      return null;
    }

    try {
      const data = await authService.getMe();
      const nextNeedsStoreSetup = resolveNeedsStoreSetup(data);
      const nextUser = data?.user
        ? {
            ...data.user,
            needsStoreSetup: nextNeedsStoreSetup,
            needsOnboarding: nextNeedsStoreSetup,
          }
        : null;
      const nextStore = nextNeedsStoreSetup ? null : data?.store || null;
      setToken(existingToken);
      setUser(nextUser);
      setStore(nextStore);
      return data;
    } catch {
      setToken('');
      setUser(null);
      setStore(null);
      setStoredToken('');
      setStoredSession(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const existingToken = getStoredToken();
    if (!existingToken) return undefined;
    let active = true;
    authService
      .getMe()
      .then((data) => {
        if (!active) return;
        const nextNeedsStoreSetup = resolveNeedsStoreSetup(data);
        const nextUser = data?.user
          ? {
              ...data.user,
              needsStoreSetup: nextNeedsStoreSetup,
              needsOnboarding: nextNeedsStoreSetup,
            }
          : null;
        setToken(existingToken);
        setUser(nextUser);
        setStore(nextNeedsStoreSetup ? null : data?.store || null);
      })
      .catch(() => {
        if (!active) return;
        setToken('');
        setUser(null);
        setStore(null);
        setStoredToken('');
        setStoredSession(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loginManual = React.useCallback(
    async ({ email, password, website_url }) => {
      const result = await authService.login({ email, password, website_url });
      applySession(result);
      return result;
    },
    [applySession],
  );

  const registerManual = React.useCallback(
    async ({ ownerName, storeName, email, password, pin, website_url }) => {
      const result = await authService.register({
        ownerName,
        storeName,
        email,
        password,
        pin,
        website_url,
      });
      if (result?.token && result?.user) {
        if (
          !resolveNeedsStoreSetup(result) &&
          !result?.user?.isDemo &&
          !result?.store?.isDemo &&
          result?.user?.id
        ) {
          armTutorialForNewAccount(result.user.id);
        }
        applySession(result);
      }
      return result;
    },
    [applySession],
  );

  const loginWithGoogle = React.useCallback(
    async (options = {}) => {
      const result = await authService.loginWithGoogle(options);
      applySession(result);
      return result;
    },
    [applySession],
  );

  const completeStoreSetup = React.useCallback(
    async ({ storeName, pin }) => {
      const result = await authService.completeStoreSetup({ storeName, pin });
      if (result?.user?.id && !result?.user?.isDemo && !result?.store?.isDemo) {
        armTutorialForNewAccount(result.user.id);
      }
      applySession(result);
      return result;
    },
    [applySession],
  );

  const loginDemoMode = React.useCallback(async () => {
    const result = await authService.loginDemo();
    applySession(result);
    return result;
  }, [applySession]);

  const verifyPin = React.useCallback(
    async (pin) => {
      if (!/^\d{6}$/.test(String(pin || ''))) {
        const err = new Error('PIN harus terdiri dari 6 digit angka.');
        err.code = 'INVALID_FORMAT';
        throw err;
      }

      if (!isDemo && pinLockUntil) {
        if (Date.now() < pinLockUntil) {
          const err = new Error(
            `PIN dikunci 5 menit. Coba lagi pukul ${formatTimeWIB(pinLockUntil)}.`,
          );
          err.status = 429;
          err.lockedUntil = pinLockUntil;
          throw err;
        }
        setPinLockUntil(null);
        setPinFailedAttempts(0);
      }

      try {
        await authService.verifyPin(pin);
        setPinFailedAttempts(0);
        setPinLockUntil(null);
        return { valid: true };
      } catch (apiErr) {
        if (apiErr?.isNetworkError) {
          throw apiErr;
        }
        if (apiErr?.status === 429) {
          if (apiErr.lockedUntil) {
            setPinLockUntil(apiErr.lockedUntil);
          }
          throw apiErr;
        }
        if (isDemo) {
          const err = new Error('PIN salah. PIN demo adalah 123456.');
          err.status = 403;
          throw err;
        }

        const nextAttempts = pinFailedAttempts + 1;
        setPinFailedAttempts(nextAttempts);

        if (nextAttempts >= MAX_PIN_ATTEMPTS) {
          const lockUntil = Date.now() + PIN_LOCK_DURATION_MS;
          setPinLockUntil(lockUntil);
          const err = new Error(
            `PIN dikunci 5 menit. Coba lagi pukul ${formatTimeWIB(lockUntil)}.`,
          );
          err.status = 429;
          err.lockedUntil = lockUntil;
          throw err;
        }

        const remaining =
          apiErr?.remainingAttempts !== undefined
            ? apiErr.remainingAttempts
            : MAX_PIN_ATTEMPTS - nextAttempts;
        const err = new Error(`PIN salah (sisa percobaan: ${remaining})`);
        err.status = 403;
        err.remainingAttempts = remaining;
        throw err;
      }
    },
    [isDemo, pinFailedAttempts, pinLockUntil],
  );

  const resetPinLock = React.useCallback(() => {
    setPinFailedAttempts(0);
    setPinLockUntil(null);
  }, []);

  const resetDemoData = React.useCallback(async (pin = '') => {
    const res = await dashboardService.resetDemo({ pin });
    if (res?.store) {
      setStore(res.store);
      setUser((prev) => (prev ? { ...prev, storeName: res.store.name } : prev));
    }
    return res;
  }, []);

  const updateStoreState = React.useCallback((partial) => {
    setStore((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...partial };
      const session = getStoredSession();
      if (session) {
        setStoredSession({
          ...session,
          user: {
            ...session.user,
            ...(partial.name ? { storeName: partial.name } : {}),
            ...(partial.ownerName ? { name: partial.ownerName } : {}),
          },
          store: next,
        });
      }
      return next;
    });
    if (partial.name || partial.ownerName) {
      setUser((prev) =>
        prev
          ? {
              ...prev,
              ...(partial.name ? { storeName: partial.name } : {}),
              ...(partial.ownerName ? { name: partial.ownerName } : {}),
            }
          : prev,
      );
    }
  }, []);

  const logout = React.useCallback(async () => {
    await authService.logout();
    setToken('');
    setUser(null);
    setStore(null);
    setPinFailedAttempts(0);
    setPinLockUntil(null);
  }, []);

  const value = React.useMemo(
    () => ({
      user,
      store,
      token,
      isDemo,
      isLoading,
      isAuthenticated,
      needsStoreSetup,
      needsOnboarding,
      hasPendingStoreSetup,
      isPinLocked,
      pinLockUntil,
      pinRemainingAttempts,
      loginManual,
      registerManual,
      loginWithGoogle,
      loginWithGoogleMock: loginWithGoogle,
      completeStoreSetup,
      completeOnboarding: completeStoreSetup,
      loginDemoMode,
      verifyPin,
      resetPinLock,
      resetDemoData,
      updateStoreState,
      refreshSession,
      logout,
    }),
    [
      user,
      store,
      token,
      isDemo,
      isLoading,
      isAuthenticated,
      needsStoreSetup,
      needsOnboarding,
      hasPendingStoreSetup,
      isPinLocked,
      pinLockUntil,
      pinRemainingAttempts,
      loginManual,
      registerManual,
      loginWithGoogle,
      completeStoreSetup,
      loginDemoMode,
      verifyPin,
      resetPinLock,
      resetDemoData,
      updateStoreState,
      refreshSession,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
