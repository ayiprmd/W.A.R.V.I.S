import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TUTORIAL_STORAGE_PREFIX,
  armTutorialForNewAccount,
  getTutorialState,
  getTutorialStorageKey,
  markSectionCompleted,
  resetTutorialProgress,
  setTutorialAutoEnabled,
  shouldAutoStartSection,
} from '../src/lib/tutorialStorage.js';
import {
  EDGE_MARGIN,
  computeFloatingCardPosition,
  computeSpotlightRect,
} from '../src/lib/tutorialPosition.js';
import {
  TUTORIAL_SECTIONS,
  TUTORIAL_SECTION_ORDER,
  getTutorialSection,
  resolveSectionFromPath,
} from '../src/data/tutorialSteps.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => map.set(key, String(val)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  };
}

test('tutorialStorage: isolates state per userId and handles missing/corrupt data', () => {
  const storage = createMemoryStorage();
  assert.equal(getTutorialStorageKey('user-1'), `${TUTORIAL_STORAGE_PREFIX}user-1`);
  assert.equal(getTutorialStorageKey(''), '');

  const fresh = getTutorialState('user-1', storage);
  assert.deepEqual(fresh, { autoEnabled: false, completedSections: [], updatedAt: 0 });

  // Corrupt JSON falls back safely
  storage.setItem(getTutorialStorageKey('user-1'), '{broken-json');
  assert.deepEqual(getTutorialState('user-1', storage), {
    autoEnabled: false,
    completedSections: [],
    updatedAt: 0,
  });
});

test('tutorialStorage: arming new account enables auto-start per section and excludes demo accounts', () => {
  const storage = createMemoryStorage();
  const userId = 'owner-new-123';

  assert.equal(shouldAutoStartSection(userId, 'home', { isDemo: false, storage }), false);

  armTutorialForNewAccount(userId, storage);
  assert.equal(shouldAutoStartSection(userId, 'home', { isDemo: false, storage }), true);
  assert.equal(shouldAutoStartSection(userId, 'products', { isDemo: false, storage }), true);

  // Demo account never auto-starts
  assert.equal(shouldAutoStartSection(userId, 'home', { isDemo: true, storage }), false);

  // Completing home keeps other sections eligible
  markSectionCompleted(userId, 'home', storage);
  assert.equal(shouldAutoStartSection(userId, 'home', { isDemo: false, storage }), false);
  assert.equal(shouldAutoStartSection(userId, 'products', { isDemo: false, storage }), true);

  // Disabling autoEnabled suppresses unvisited sections
  setTutorialAutoEnabled(userId, false, storage);
  assert.equal(shouldAutoStartSection(userId, 'products', { isDemo: false, storage }), false);

  // Resetting clears completedSections and re-enables auto
  resetTutorialProgress(userId, { autoEnabled: true }, storage);
  const resetState = getTutorialState(userId, storage);
  assert.equal(resetState.autoEnabled, true);
  assert.deepEqual(resetState.completedSections, []);
  assert.equal(shouldAutoStartSection(userId, 'home', { isDemo: false, storage }), true);
});

test('tutorialSteps: covers all 7 protected routes with valid step structure and chain order', () => {
  assert.equal(TUTORIAL_SECTION_ORDER.length, 7);

  const routeMap = [
    ['/', 'home'],
    ['/produk', 'products'],
    ['/produk?tab=opname', 'products'],
    ['/transaksi', 'transactions'],
    ['/restock', 'restock'],
    ['/laporan', 'reports'],
    ['/riwayat-agen', 'agent-history'],
    ['/pengaturan', 'settings'],
    ['/login', null],
  ];

  for (const [path, expected] of routeMap) {
    assert.equal(resolveSectionFromPath(path), expected, `Failed resolving ${path}`);
  }

  for (let i = 0; i < TUTORIAL_SECTION_ORDER.length; i += 1) {
    const id = TUTORIAL_SECTION_ORDER[i];
    const sec = getTutorialSection(id);
    assert.ok(sec, `Missing section ${id}`);
    assert.ok(Array.isArray(sec.steps) && sec.steps.length >= 4, `Section ${id} needs >= 4 steps`);

    const expectedNext = TUTORIAL_SECTION_ORDER[i + 1] || null;
    assert.equal(sec.nextSectionId, expectedNext);

    for (const step of sec.steps) {
      assert.ok(step.id, `Missing step.id in ${id}`);
      assert.ok(Array.isArray(step.targets) && step.targets.length > 0, `Missing targets in ${step.id}`);
      assert.ok(step.title && step.description, `Missing title/description in ${step.id}`);
    }
  }

  assert.equal(Object.keys(TUTORIAL_SECTIONS).length, 7);
});

test('tutorialPosition: computeSpotlightRect clamps cleanly inside narrow mobile & desktop viewports', () => {
  const rect = computeSpotlightRect(
    { left: 2, top: 10, width: 356, height: 120 },
    { width: 360, height: 800 },
    { padding: 8, radius: 16 },
  );
  assert.ok(rect);
  assert.ok(rect.left >= 4);
  assert.ok(rect.right <= 356);
  assert.ok(rect.top >= 2);
  assert.equal(rect.radius, 16);
});

test('tutorialPosition: mobile floating card never overflows 360px or 390px viewport', () => {
  const viewport = { width: 360, height: 800 };
  const spotlightTop = computeSpotlightRect(
    { left: 16, top: 96, width: 328, height: 180 },
    viewport,
  );
  const posBelow = computeFloatingCardPosition({
    spotlightRect: spotlightTop,
    cardSize: { width: 328, height: 240 },
    viewport,
    isMobile: true,
    preferredPlacement: 'bottom',
    safeAreaBottom: 20,
  });

  assert.equal(posBelow.placement, 'bottom');
  assert.equal(posBelow.left, EDGE_MARGIN);
  assert.ok(posBelow.left + posBelow.width <= viewport.width - EDGE_MARGIN);
  assert.ok(posBelow.top >= spotlightTop.bottom);
  assert.equal(posBelow.caret?.side, 'top');

  // Target near bottom (e.g., mobile Mic FAB) flips cleanly above
  const spotlightBottom = computeSpotlightRect(
    { left: 152, top: 710, width: 56, height: 56 },
    viewport,
    { padding: 10, radius: 36 },
  );
  const posAbove = computeFloatingCardPosition({
    spotlightRect: spotlightBottom,
    cardSize: { width: 328, height: 240 },
    viewport,
    isMobile: true,
    preferredPlacement: 'top',
    safeAreaBottom: 20,
  });

  assert.equal(posAbove.placement, 'top');
  assert.ok(posAbove.top >= EDGE_MARGIN);
  assert.ok(posAbove.top + 240 <= spotlightBottom.top);
  assert.equal(posAbove.caret?.side, 'bottom');
});

test('tutorialPosition: desktop card places beside target with caret and centers safely when target is null', () => {
  const viewport = { width: 1280, height: 800 };
  const spotlightLeftCard = computeSpotlightRect(
    { left: 288, top: 240, width: 520, height: 280 },
    viewport,
  );
  const posRight = computeFloatingCardPosition({
    spotlightRect: spotlightLeftCard,
    cardSize: { width: 368, height: 260 },
    viewport,
    isMobile: false,
    preferredPlacement: 'right',
  });

  assert.equal(posRight.placement, 'right');
  assert.ok(posRight.left > spotlightLeftCard.right);
  assert.ok(posRight.left + posRight.width <= viewport.width - EDGE_MARGIN);
  assert.equal(posRight.caret?.side, 'left');

  // Null target centers card safely
  const centered = computeFloatingCardPosition({
    spotlightRect: null,
    cardSize: { width: 368, height: 240 },
    viewport,
    isMobile: false,
  });
  assert.equal(centered.placement, 'center');
  assert.equal(centered.caret, null);
  assert.ok(centered.left > 0 && centered.top > 0);
});

test('tutorialSteps: every data-tour selector exists in frontend page or AppShell source', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const srcRoot = path.resolve(__dirname, '../src');
  const filesToScan = [
    path.join(srcRoot, 'components/global/AppShell.jsx'),
    ...fs
      .readdirSync(path.join(srcRoot, 'pages'))
      .filter((name) => name.endsWith('.jsx'))
      .map((name) => path.join(srcRoot, 'pages', name)),
  ];

  const combinedSource = filesToScan
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');

  const missingSelectors = [];
  for (const sectionId of TUTORIAL_SECTION_ORDER) {
    const sec = TUTORIAL_SECTIONS[sectionId];
    for (const step of sec.steps) {
      for (const selector of step.targets) {
        const match = selector.match(/^\[data-tour="([^"]+)"\]$/);
        assert.ok(match, `Unexpected selector syntax: ${selector}`);
        const tourValue = match[1];
        const hasAttr =
          combinedSource.includes(`data-tour="${tourValue}"`) ||
          combinedSource.includes(`'${tourValue}'`) ||
          combinedSource.includes(`tourId="${tourValue}"`);
        if (!hasAttr) {
          missingSelectors.push(`${sectionId}:${step.id} -> ${selector}`);
        }
      }
    }
  }

  assert.deepEqual(missingSelectors, [], `Missing data-tour anchors: ${missingSelectors.join(', ')}`);
});
