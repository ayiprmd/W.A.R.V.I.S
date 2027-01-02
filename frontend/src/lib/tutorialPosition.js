/**
 * Kalkulasi geometri murni untuk Spotlight Cutout dan Floating Tutorial Card.
 * Memastikan kartu tidak pernah terpotong di viewport mobile sempit (360px) maupun desktop (>=768px).
 */

export const EDGE_MARGIN = 16;
export const CARD_GAP = 14;
export const CARET_SIZE = 12;
export const CARET_SAFE_INSET = 24;

function clamp(val, min, max) {
  if (max < min) return min;
  return Math.min(Math.max(val, min), max);
}

/**
 * Menghitung kotak sorotan (spotlight cutout) dengan padding seragam yang ter-clamp ke viewport.
 */
export function computeSpotlightRect(
  targetRect,
  viewport,
  { padding = 8, radius = 16 } = {},
) {
  if (!targetRect || !viewport) return null;
  const vw = Math.max(0, Number(viewport.width) || 0);
  const vh = Math.max(0, Number(viewport.height) || 0);
  if (vw === 0 || vh === 0) return null;

  const rawLeft = Number(targetRect.left) - padding;
  const rawTop = Number(targetRect.top) - padding;
  const rawRight = Number(targetRect.left) + Number(targetRect.width) + padding;
  const rawBottom = Number(targetRect.top) + Number(targetRect.height) + padding;

  const left = clamp(rawLeft, 4, Math.max(4, vw - 4));
  const top = clamp(rawTop, 4, Math.max(4, vh - 4));
  const right = clamp(rawRight, left + 8, Math.max(left + 8, vw - 4));
  const bottom = clamp(rawBottom, top + 8, Math.max(top + 8, vh - 4));

  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);

  return {
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(width),
    height: Math.round(height),
    right: Math.round(left + width),
    bottom: Math.round(top + height),
    radius: Math.min(Number(radius) || 16, Math.floor(Math.min(width, height) / 2)),
  };
}

/**
 * Menghitung posisi optimal Floating Card beserta arah dan offset pointer caret.
 * Return: { placement, top, left, width, maxHeight, caret: { side, offset } | null }
 */
export function computeFloatingCardPosition({
  spotlightRect,
  cardSize,
  viewport,
  isMobile = false,
  preferredPlacement = 'auto',
  safeAreaBottom = 0,
}) {
  const vw = Math.max(280, Number(viewport?.width) || 390);
  const vh = Math.max(240, Number(viewport?.height) || 844);
  const edgeMargin = vw < 360 ? 12 : EDGE_MARGIN;
  const verticalMargin = vh < 500 ? 10 : EDGE_MARGIN;
  const effectiveSafeBottom =
    vh < 500 ? Math.min(Number(safeAreaBottom) || 0, 10) : Number(safeAreaBottom) || 0;

  const topLimit = verticalMargin;
  const bottomLimit = Math.max(topLimit + 160, vh - verticalMargin - effectiveSafeBottom);
  const maxHeight = Math.max(160, bottomLimit - topLimit);

  const defaultCardWidth = isMobile
    ? Math.min(vw - edgeMargin * 2, 392)
    : Math.min(vw - edgeMargin * 2, 408);
  const cardWidth = Math.min(
    Number(cardSize?.width) || defaultCardWidth,
    vw - edgeMargin * 2,
  );
  const cardHeight = Math.min(
    Number(cardSize?.height) || 260,
    maxHeight,
  );

  // Fallback jika target belum ada di DOM: posisikan terpusat rapi di layar
  if (!spotlightRect) {
    return {
      placement: 'center',
      left: Math.round((vw - cardWidth) / 2),
      top: Math.round(clamp((vh - cardHeight) / 2, topLimit, bottomLimit - cardHeight)),
      width: Math.round(cardWidth),
      maxHeight: Math.round(maxHeight),
      caret: null,
    };
  }

  const spaceTop = spotlightRect.top - topLimit - CARD_GAP;
  const spaceBottom = bottomLimit - spotlightRect.bottom - CARD_GAP;
  const spaceLeft = spotlightRect.left - edgeMargin - CARD_GAP;
  const spaceRight = vw - edgeMargin - spotlightRect.right - CARD_GAP;

  const targetCenterX = spotlightRect.left + spotlightRect.width / 2;
  const targetCenterY = spotlightRect.top + spotlightRect.height / 2;

  const fits = {
    bottom: spaceBottom >= cardHeight,
    top: spaceTop >= cardHeight,
    right: !isMobile && spaceRight >= cardWidth,
    left: !isMobile && spaceLeft >= cardWidth,
  };

  let chosen = null;

  // 1. Hormati preferensi eksplisit jika cukup ruang
  if (preferredPlacement && preferredPlacement !== 'auto' && fits[preferredPlacement]) {
    chosen = preferredPlacement;
  }

  // 2. Urutan pemilihan alami sesuai breakpoint
  if (!chosen) {
    const order = isMobile
      ? ['bottom', 'top']
      : ['right', 'bottom', 'left', 'top'];
    chosen = order.find((dir) => fits[dir]) || null;
  }

  // 3. Jika target terlalu tinggi/besar sehingga tak ada sisi yang muat penuh, dock di sisi terluas
  if (!chosen) {
    if (!isMobile && Math.max(spaceRight, spaceLeft) >= cardWidth * 0.9) {
      chosen = spaceRight >= spaceLeft ? 'right' : 'left';
    } else if (spaceBottom >= spaceTop) {
      chosen = 'docked-bottom';
    } else {
      chosen = 'docked-top';
    }
  }

  let top = topLimit;
  let left = Math.round((vw - cardWidth) / 2);
  let caret = null;

  if (chosen === 'bottom') {
    top = clamp(spotlightRect.bottom + CARD_GAP, topLimit, bottomLimit - cardHeight);
    left = isMobile
      ? Math.round((vw - cardWidth) / 2)
      : clamp(targetCenterX - cardWidth / 2, edgeMargin, vw - edgeMargin - cardWidth);
    caret = {
      side: 'top',
      offset: Math.round(
        clamp(targetCenterX - left, CARET_SAFE_INSET, cardWidth - CARET_SAFE_INSET),
      ),
    };
  } else if (chosen === 'top') {
    top = clamp(spotlightRect.top - CARD_GAP - cardHeight, topLimit, bottomLimit - cardHeight);
    left = isMobile
      ? Math.round((vw - cardWidth) / 2)
      : clamp(targetCenterX - cardWidth / 2, edgeMargin, vw - edgeMargin - cardWidth);
    caret = {
      side: 'bottom',
      offset: Math.round(
        clamp(targetCenterX - left, CARET_SAFE_INSET, cardWidth - CARET_SAFE_INSET),
      ),
    };
  } else if (chosen === 'right') {
    left = clamp(spotlightRect.right + CARD_GAP, edgeMargin, vw - edgeMargin - cardWidth);
    top = clamp(targetCenterY - cardHeight / 2, topLimit, bottomLimit - cardHeight);
    caret = {
      side: 'left',
      offset: Math.round(
        clamp(targetCenterY - top, CARET_SAFE_INSET, cardHeight - CARET_SAFE_INSET),
      ),
    };
  } else if (chosen === 'left') {
    left = clamp(spotlightRect.left - CARD_GAP - cardWidth, edgeMargin, vw - edgeMargin - cardWidth);
    top = clamp(targetCenterY - cardHeight / 2, topLimit, bottomLimit - cardHeight);
    caret = {
      side: 'right',
      offset: Math.round(
        clamp(targetCenterY - top, CARET_SAFE_INSET, cardHeight - CARET_SAFE_INSET),
      ),
    };
  } else if (chosen === 'docked-bottom') {
    left = Math.round((vw - cardWidth) / 2);
    top = Math.round(clamp(bottomLimit - cardHeight, topLimit, bottomLimit - cardHeight));
    caret = null;
  } else {
    left = Math.round((vw - cardWidth) / 2);
    top = topLimit;
    caret = null;
  }

  return {
    placement: chosen,
    top: Math.round(top),
    left: Math.round(left),
    width: Math.round(cardWidth),
    maxHeight: Math.round(maxHeight),
    caret,
  };
}
