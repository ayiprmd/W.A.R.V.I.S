/**
 * Persistensi progres "Tutorial Penggunaan" di localStorage terisolasi per user.id.
 * Tidak memerlukan perubahan skema database dan aman bila storage tidak tersedia/korup.
 */

export const TUTORIAL_STORAGE_PREFIX = 'notara_tutorial_v1:';

export const DEFAULT_TUTORIAL_STATE = Object.freeze({
  autoEnabled: false,
  completedSections: [],
  updatedAt: 0,
});

function resolveStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function getTutorialStorageKey(userId) {
  const cleanId = String(userId || '').trim();
  return cleanId ? `${TUTORIAL_STORAGE_PREFIX}${cleanId}` : '';
}

function sanitizeState(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      autoEnabled: false,
      completedSections: [],
      updatedAt: 0,
    };
  }

  const completed = Array.isArray(raw.completedSections)
    ? Array.from(
        new Set(
          raw.completedSections
            .map((item) => String(item || '').trim())
            .filter(Boolean),
        ),
      )
    : [];

  return {
    autoEnabled: Boolean(raw.autoEnabled),
    completedSections: completed,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0,
  };
}

export function getTutorialState(userId, storageOverride) {
  const key = getTutorialStorageKey(userId);
  const storage = resolveStorage(storageOverride);
  if (!key || !storage) {
    return sanitizeState(null);
  }

  try {
    const raw = storage.getItem(key);
    if (!raw) return sanitizeState(null);
    return sanitizeState(JSON.parse(raw));
  } catch {
    return sanitizeState(null);
  }
}

function saveTutorialState(userId, nextState, storageOverride) {
  const key = getTutorialStorageKey(userId);
  const storage = resolveStorage(storageOverride);
  const normalized = sanitizeState({
    ...nextState,
    updatedAt: Date.now(),
  });

  if (key && storage) {
    try {
      storage.setItem(key, JSON.stringify(normalized));
    } catch {
      // Abaikan kegagalan kuota/private mode
    }
  }
  return normalized;
}

/**
 * Dipanggil tepat saat akun baru selesai dibuat (register / lengkapi-toko).
 * Mengaktifkan tutorial otomatis per section tanpa menimpa progres bila sudah ada.
 */
export function armTutorialForNewAccount(userId, storageOverride) {
  const current = getTutorialState(userId, storageOverride);
  return saveTutorialState(
    userId,
    {
      ...current,
      autoEnabled: true,
    },
    storageOverride,
  );
}

export function markSectionCompleted(userId, sectionId, storageOverride) {
  const cleanSection = String(sectionId || '').trim();
  const current = getTutorialState(userId, storageOverride);
  if (!cleanSection) return current;

  const completedSections = current.completedSections.includes(cleanSection)
    ? current.completedSections
    : [...current.completedSections, cleanSection];

  return saveTutorialState(
    userId,
    {
      ...current,
      completedSections,
    },
    storageOverride,
  );
}

export function setTutorialAutoEnabled(userId, enabled, storageOverride) {
  const current = getTutorialState(userId, storageOverride);
  return saveTutorialState(
    userId,
    {
      ...current,
      autoEnabled: Boolean(enabled),
    },
    storageOverride,
  );
}

export function resetTutorialProgress(
  userId,
  { autoEnabled = true } = {},
  storageOverride,
) {
  return saveTutorialState(
    userId,
    {
      autoEnabled: Boolean(autoEnabled),
      completedSections: [],
    },
    storageOverride,
  );
}

export function shouldAutoStartSection(
  userId,
  sectionId,
  { isDemo = false, storage } = {},
) {
  if (isDemo || !userId || !sectionId) return false;
  const state = getTutorialState(userId, storage);
  if (!state.autoEnabled) return false;
  return !state.completedSections.includes(sectionId);
}
