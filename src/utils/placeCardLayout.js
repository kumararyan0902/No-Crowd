export const PLACE_CARD_WIDTH = 264;
export const DEFAULT_PLACE_CARD_HEIGHT = 172;
export const LEADER_ELBOW_DX = 28;
export const LEADER_ELBOW_DY = 91;
export const LEADER_STEM_DX = 46;
export const CARD_OFFSET_Y = 8;
export const VIEWPORT_EDGE_PAD = 16;
export const PANEL_CLEARANCE = 12;

function clamp(val, min, max) {
  if (max < min) return min;
  return Math.max(min, Math.min(max, val));
}

function rectsOverlap(a, b, gap = 0) {
  if (!a || !b) return false;
  return (
    a.left < b.right + gap &&
    a.right + gap > b.left &&
    a.top < b.bottom + gap &&
    a.bottom + gap > b.top
  );
}

/**
 * Computes screen placement for the desktop Step 5 place card and SVG leader line
 * so the card defaults to (x + 46, y + 8), mirrors cleanly near edges or the side
 * panel, mirrors upward near the bottom, and always stays inside the viewport.
 */
export function computePlaceCardLayout({
  spotPoint,
  viewport,
  cardHeight = DEFAULT_PLACE_CARD_HEIGHT,
  cardWidth = PLACE_CARD_WIDTH,
  panelRect = null,
}) {
  const vw = Number(viewport?.width) || 1280;
  const vh = Number(viewport?.height) || 720;
  const x = Number(spotPoint?.x ?? vw / 2);
  const y = Number(spotPoint?.y ?? vh / 2);
  const w = Math.max(120, Number(cardWidth) || PLACE_CARD_WIDTH);
  const h = Math.max(100, Number(cardHeight) || DEFAULT_PLACE_CARD_HEIGHT);
  const pad = VIEWPORT_EDGE_PAD;

  // Vertical direction: default below spot (y + 8), mirror upward near bottom
  const rawBottomTop = y + CARD_OFFSET_Y;
  const rawBottomEdge = Math.max(rawBottomTop + h, y + LEADER_ELBOW_DY);
  const mirrorY = rawBottomEdge > vh - pad;

  const rawTop = mirrorY ? y - CARD_OFFSET_Y - h : rawBottomTop;
  const cardTop = clamp(rawTop, pad, vh - h - pad);
  const cardBottom = cardTop + h;

  // Horizontal direction: default right of spot (x + 46), mirror left if off-screen or covering panel
  const rightCandidateLeft = x + LEADER_STEM_DX;
  const rightCandidateRect = {
    left: rightCandidateLeft,
    right: rightCandidateLeft + w,
    top: cardTop,
    bottom: cardBottom,
  };

  const hitsRightEdge = rightCandidateRect.right > vw - pad;
  const hitsPanelOnRight = rectsOverlap(rightCandidateRect, panelRect, PANEL_CLEARANCE);

  const leftCandidateLeft = x - LEADER_STEM_DX - w;
  const leftCandidateRect = {
    left: leftCandidateLeft,
    right: leftCandidateLeft + w,
    top: cardTop,
    bottom: cardBottom,
  };
  const fitsOnLeftScreen = leftCandidateRect.left >= pad;

  const mirrorX = hitsRightEdge || hitsPanelOnRight;

  let rawLeft = mirrorX ? leftCandidateLeft : rightCandidateLeft;

  // If mirrored left next to top-right panel and still touching panel horizontally,
  // nudge clear of the panel's left edge if room exists.
  if (
    mirrorX &&
    panelRect &&
    cardTop < panelRect.bottom + PANEL_CLEARANCE &&
    cardBottom > panelRect.top - PANEL_CLEARANCE
  ) {
    const clearLeft = panelRect.left - PANEL_CLEARANCE - w;
    if (clearLeft >= pad) {
      rawLeft = Math.min(rawLeft, clearLeft);
    }
  } else if (mirrorX && !fitsOnLeftScreen && !hitsRightEdge && !hitsPanelOnRight) {
    rawLeft = rightCandidateLeft;
  }

  const cardLeft = clamp(rawLeft, pad, vw - w - pad);
  const cardRight = cardLeft + w;

  // Pick card side edge closest to the spot for the leader line junction
  const attachOnRightEdge = cardRight <= x || (mirrorX && cardLeft + w / 2 < x);
  const attachX = attachOnRightEdge ? cardRight : cardLeft;

  // Preferred elbow vertical coordinate: y + 91 (or y - 91 when mirrored upward),
  // clamped cleanly along the vertical edge of the card.
  const minAttachY = cardTop + 16;
  const maxAttachY = Math.max(minAttachY, cardBottom - 16);
  const preferredAttachY = y + (mirrorY ? -LEADER_ELBOW_DY : LEADER_ELBOW_DY);
  const attachY = clamp(preferredAttachY, minAttachY, maxAttachY);

  // Compute leader elbow X so the final segment always approaches horizontally cleanly
  let elbowX;
  if (attachOnRightEdge) {
    const preferredElbowX = x - LEADER_ELBOW_DX;
    elbowX = attachX < x ? Math.max(attachX + 12, Math.min(x, preferredElbowX)) : attachX + 12;
  } else {
    const preferredElbowX = x + LEADER_ELBOW_DX;
    elbowX = attachX > x ? Math.min(attachX - 12, Math.max(x, preferredElbowX)) : attachX - 12;
  }

  return {
    cardLeft,
    cardTop,
    cardWidth: w,
    cardHeight: h,
    mirrorX: attachOnRightEdge,
    mirrorY,
    dotX: x,
    dotY: y,
    elbowX,
    attachX,
    attachY,
  };
}

export const MOBILE_CARD_MAX_WIDTH = 260;
export const MOBILE_CARD_EDGE_GAP = 12;
export const MOBILE_CARD_SPOT_OFFSET = 36;
export const MOBILE_CHIPS_CLEARANCE = 8;

/**
 * Computes mobile/tablet (< 1024px) compact card position, direct 1px leader line
 * to the nearest point on the card's near edge, and minimal map pan offset when
 * neither below nor above fits cleanly.
 */
export function computeMobileCardPlacement({
  spotPoint,
  viewport,
  cardHeight = 78,
  chipsBottom = 155,
  safeInsets = { top: 0, right: 0, bottom: 0, left: 0 },
  obstacleRects = [],
}) {
  const vw = Number(viewport?.width) || 360;
  const vh = Number(viewport?.height) || 640;
  const x = Number(spotPoint?.x ?? vw / 2);
  const y = Number(spotPoint?.y ?? vh * 0.4);
  const h = Math.max(44, Number(cardHeight) || 78);

  const safeLeft = Math.max(0, Number(safeInsets?.left || 0));
  const safeRight = Math.max(0, Number(safeInsets?.right || 0));
  const safeBottom = Math.max(0, Number(safeInsets?.bottom || 0));

  const cardWidth = Math.min(MOBILE_CARD_MAX_WIDTH, Math.max(120, vw - MOBILE_CARD_EDGE_GAP * 2));
  const minLeft = MOBILE_CARD_EDGE_GAP + safeLeft;
  const maxLeft = Math.max(minLeft, vw - cardWidth - MOBILE_CARD_EDGE_GAP - safeRight);
  const cardLeft = clamp(x - cardWidth / 2, minLeft, maxLeft);
  const cardRight = cardLeft + cardWidth;

  const minTop = Math.max(12, Number(chipsBottom) + MOBILE_CHIPS_CLEARANCE);
  let maxBottom = vh - MOBILE_CARD_EDGE_GAP - safeBottom;

  for (const obs of obstacleRects || []) {
    if (!obs) continue;
    const overlapsHoriz = obs.left < cardRight && obs.right > cardLeft;
    if (overlapsHoriz && obs.top > minTop + 40) {
      maxBottom = Math.min(maxBottom, obs.top - 8);
    }
  }

  const belowTop = y + MOBILE_CARD_SPOT_OFFSET;
  const belowBottom = belowTop + h;
  const aboveBottom = y - MOBILE_CARD_SPOT_OFFSET;
  const aboveTop = aboveBottom - h;

  const fitsBelow = belowTop >= minTop && belowBottom <= maxBottom;
  const fitsAbove = aboveTop >= minTop && aboveBottom <= maxBottom;

  let placement = 'below';
  let cardTop = belowTop;
  let panScreenOffsetY = 0;

  if (fitsBelow) {
    placement = 'below';
    cardTop = belowTop;
  } else if (fitsAbove) {
    placement = 'above';
    cardTop = aboveTop;
  } else {
    const belowYMin = minTop - MOBILE_CARD_SPOT_OFFSET;
    const belowYMax = maxBottom - h - MOBILE_CARD_SPOT_OFFSET;
    const canPanBelow = belowYMin <= belowYMax;

    const aboveYMin = minTop + h + MOBILE_CARD_SPOT_OFFSET;
    const aboveYMax = vh - MOBILE_CARD_EDGE_GAP - safeBottom - 4;
    const canPanAbove = aboveYMin <= aboveYMax;

    let dotDeltaBelow = null;
    if (canPanBelow) {
      const targetY = clamp(y, belowYMin, belowYMax);
      dotDeltaBelow = targetY - y;
    }

    let dotDeltaAbove = null;
    if (canPanAbove) {
      const targetY = clamp(y, aboveYMin, aboveYMax);
      dotDeltaAbove = targetY - y;
    }

    if (dotDeltaBelow !== null && dotDeltaAbove !== null) {
      if (Math.abs(dotDeltaBelow) <= Math.abs(dotDeltaAbove)) {
        placement = 'below';
        panScreenOffsetY = Math.round(-dotDeltaBelow);
        cardTop = Math.max(minTop, belowTop);
      } else {
        placement = 'above';
        panScreenOffsetY = Math.round(-dotDeltaAbove);
        cardTop = Math.min(maxBottom - h, aboveTop);
      }
    } else if (dotDeltaBelow !== null) {
      placement = 'below';
      panScreenOffsetY = Math.round(-dotDeltaBelow);
      cardTop = Math.max(minTop, belowTop);
    } else if (dotDeltaAbove !== null) {
      placement = 'above';
      panScreenOffsetY = Math.round(-dotDeltaAbove);
      cardTop = Math.min(maxBottom - h, aboveTop);
    } else {
      placement = y <= vh / 2 ? 'below' : 'above';
      cardTop =
        placement === 'below'
          ? Math.max(minTop, belowTop)
          : Math.min(maxBottom - h, aboveTop);
    }
  }

  const nearEdgeY = placement === 'below' ? cardTop : cardTop + h;
  const nearEdgeX = clamp(x, cardLeft + 12, cardLeft + cardWidth - 12);

  return {
    cardLeft,
    cardTop,
    cardWidth,
    cardHeight: h,
    placement,
    dotX: x,
    dotY: y,
    attachX: nearEdgeX,
    attachY: nearEdgeY,
    panScreenOffsetY,
    fitsWithoutPan: fitsBelow || fitsAbove,
  };
}
