import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useJarvis } from '@/context/JarvisContext';
import {
  TUTORIAL_SECTION_ORDER,
  getTutorialSection,
  resolveSectionFromPath,
} from '@/data/tutorialSteps';
import {
  DEFAULT_TUTORIAL_STATE,
  getTutorialState,
  markSectionCompleted,
  resetTutorialProgress,
  setTutorialAutoEnabled,
  shouldAutoStartSection,
} from '@/lib/tutorialStorage';

const TutorialContext = React.createContext(null);

export function TutorialProvider({ children }) {
  const { user, isAuthenticated, isDemo } = useAuth();
  const { closeDrawer } = useJarvis();
  const location = useLocation();
  const navigate = useNavigate();

  const userId = user?.id || '';
  const currentSectionId = resolveSectionFromPath(location.pathname);

  const [storageVersion, setStorageVersion] = React.useState(0);
  const [activeSession, setActiveSession] = React.useState(null);
  const [pendingStart, setPendingStart] = React.useState(null);

  const persistedState = React.useMemo(() => {
    void storageVersion;
    if (!isAuthenticated || !userId) return DEFAULT_TUTORIAL_STATE;
    return getTutorialState(userId);
  }, [isAuthenticated, storageVersion, userId]);

  const effectiveSession = React.useMemo(() => {
    if (!isAuthenticated || !userId || !activeSession) return null;
    if (activeSession.userId !== userId) return null;
    if (currentSectionId && activeSession.sectionId !== currentSectionId) return null;
    return activeSession;
  }, [activeSession, currentSectionId, isAuthenticated, userId]);

  const effectivePendingSectionId =
    isAuthenticated && userId && pendingStart?.userId === userId
      ? pendingStart.sectionId
      : null;

  const startSectionTutorial = React.useCallback(
    (sectionId, { navigateIfNeeded = true } = {}) => {
      const section = getTutorialSection(sectionId);
      if (!section || section.steps.length === 0 || !userId) return;

      closeDrawer?.();

      const needsNavigation =
        navigateIfNeeded &&
        (location.pathname !== section.route || Boolean(location.search));

      if (needsNavigation) {
        setActiveSession(null);
        setPendingStart({ userId, sectionId: section.id });
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
        navigate(section.route);
        return;
      }

      setPendingStart(null);
      setActiveSession({
        userId,
        sectionId: section.id,
        stepIndex: 0,
      });
    },
    [closeDrawer, location.pathname, location.search, navigate, userId],
  );

  const startCurrentPageTutorial = React.useCallback(() => {
    if (!currentSectionId) return;
    startSectionTutorial(currentSectionId, { navigateIfNeeded: true });
  }, [currentSectionId, startSectionTutorial]);

  // Eksekusi tutorial yang tertunda setelah navigasi ke rute section tujuan selesai
  React.useEffect(() => {
    if (!effectivePendingSectionId || !userId) return undefined;
    if (currentSectionId !== effectivePendingSectionId) return undefined;

    const timer = window.setTimeout(() => {
      setActiveSession({
        userId,
        sectionId: effectivePendingSectionId,
        stepIndex: 0,
      });
      setPendingStart(null);
    }, 260);

    return () => window.clearTimeout(timer);
  }, [currentSectionId, effectivePendingSectionId, userId]);

  // Pemicu otomatis untuk akun baru (bukan Mode Demo) saat pertama kali mengunjungi tiap section
  React.useEffect(() => {
    if (!isAuthenticated || !userId || isDemo || !currentSectionId) return undefined;
    if (effectiveSession || effectivePendingSectionId) return undefined;

    if (!shouldAutoStartSection(userId, currentSectionId, { isDemo })) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      if (shouldAutoStartSection(userId, currentSectionId, { isDemo })) {
        closeDrawer?.();
        setActiveSession({
          userId,
          sectionId: currentSectionId,
          stepIndex: 0,
        });
      }
    }, 420);

    return () => window.clearTimeout(timer);
  }, [
    closeDrawer,
    currentSectionId,
    effectivePendingSectionId,
    effectiveSession,
    isAuthenticated,
    isDemo,
    storageVersion,
    userId,
  ]);

  const finishActiveSection = React.useCallback(
    (sectionIdToMark) => {
      if (userId && sectionIdToMark) {
        markSectionCompleted(userId, sectionIdToMark);
        setStorageVersion((v) => v + 1);
      }
      setActiveSession(null);
    },
    [userId],
  );

  const nextStep = React.useCallback(() => {
    if (!effectiveSession) return;
    const section = getTutorialSection(effectiveSession.sectionId);
    if (!section) {
      setActiveSession(null);
      return;
    }

    if (effectiveSession.stepIndex + 1 < section.steps.length) {
      setActiveSession({
        ...effectiveSession,
        stepIndex: effectiveSession.stepIndex + 1,
      });
    } else {
      finishActiveSection(section.id);
    }
  }, [effectiveSession, finishActiveSection]);

  const prevStep = React.useCallback(() => {
    if (!effectiveSession || effectiveSession.stepIndex <= 0) return;
    setActiveSession({
      ...effectiveSession,
      stepIndex: effectiveSession.stepIndex - 1,
    });
  }, [effectiveSession]);

  const skipTutorial = React.useCallback(() => {
    if (!effectiveSession) return;
    finishActiveSection(effectiveSession.sectionId);
  }, [effectiveSession, finishActiveSection]);

  const continueToNextSection = React.useCallback(() => {
    if (!effectiveSession) return;
    const section = getTutorialSection(effectiveSession.sectionId);
    if (!section) {
      setActiveSession(null);
      return;
    }

    if (userId) {
      markSectionCompleted(userId, section.id);
      setStorageVersion((v) => v + 1);
    }

    if (section.nextSectionId) {
      startSectionTutorial(section.nextSectionId, { navigateIfNeeded: true });
    } else {
      setActiveSession(null);
    }
  }, [effectiveSession, startSectionTutorial, userId]);

  const updateAutoEnabled = React.useCallback(
    (enabled) => {
      if (!userId) return;
      setTutorialAutoEnabled(userId, enabled);
      setStorageVersion((v) => v + 1);
    },
    [userId],
  );

  const resetAllTutorials = React.useCallback(
    ({ startFromHome = true } = {}) => {
      if (userId) {
        resetTutorialProgress(userId, { autoEnabled: !isDemo });
        setStorageVersion((v) => v + 1);
      }
      if (startFromHome) {
        startSectionTutorial('home', { navigateIfNeeded: true });
      }
    },
    [isDemo, startSectionTutorial, userId],
  );

  const activeSection = effectiveSession
    ? getTutorialSection(effectiveSession.sectionId)
    : null;
  const activeStep =
    activeSection && effectiveSession
      ? activeSection.steps[effectiveSession.stepIndex] || null
      : null;
  const nextSection = activeSection?.nextSectionId
    ? getTutorialSection(activeSection.nextSectionId)
    : null;

  const value = React.useMemo(
    () => ({
      isActive: Boolean(effectiveSession && activeSection && activeStep),
      activeSession: effectiveSession,
      activeSection,
      activeStep,
      nextSection,
      currentSectionId,
      completedSections: persistedState.completedSections,
      completedCount: persistedState.completedSections.filter((id) =>
        TUTORIAL_SECTION_ORDER.includes(id),
      ).length,
      totalSections: TUTORIAL_SECTION_ORDER.length,
      autoEnabled: persistedState.autoEnabled,
      startSectionTutorial,
      startCurrentPageTutorial,
      nextStep,
      prevStep,
      skipTutorial,
      continueToNextSection,
      setAutoEnabled: updateAutoEnabled,
      resetAllTutorials,
    }),
    [
      activeSection,
      activeStep,
      continueToNextSection,
      currentSectionId,
      effectiveSession,
      nextSection,
      nextStep,
      persistedState.autoEnabled,
      persistedState.completedSections,
      prevStep,
      resetAllTutorials,
      skipTutorial,
      startCurrentPageTutorial,
      startSectionTutorial,
      updateAutoEnabled,
    ],
  );

  return (
    <TutorialContext.Provider value={value}>{children}</TutorialContext.Provider>
  );
}

export function useTutorial() {
  const ctx = React.useContext(TutorialContext);
  if (!ctx) {
    throw new Error('useTutorial harus digunakan di dalam TutorialProvider.');
  }
  return ctx;
}
