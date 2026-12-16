import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMobileCardPlacement, computePlaceCardLayout } from '../src/utils/placeCardLayout.js';

const VIEWPORT_1080 = { width: 1920, height: 1080 };
const PANEL_RECT_1080 = { left: 1640, top: 16, right: 1904, bottom: 320 };

test('computePlaceCardLayout places card at (x+46, y+8) with exact leader coordinates by default', () => {
  const layout = computePlaceCardLayout({
    spotPoint: { x: 600, y: 500 },
    viewport: VIEWPORT_1080,
    cardHeight: 172,
    panelRect: PANEL_RECT_1080,
  });

  assert.equal(layout.mirrorX, false);
  assert.equal(layout.mirrorY, false);
  assert.equal(layout.cardLeft, 646);
  assert.equal(layout.cardTop, 508);
  assert.equal(layout.dotX, 600);
  assert.equal(layout.dotY, 500);
  assert.equal(layout.elbowX, 628);
  assert.equal(layout.attachX, 646);
  assert.equal(layout.attachY, 591);
});

test('computePlaceCardLayout mirrors sideways when near right edge or covering side panel', () => {
  // Near right edge
  const rightEdge = computePlaceCardLayout({
    spotPoint: { x: 1860, y: 500 },
    viewport: VIEWPORT_1080,
    cardHeight: 172,
    panelRect: PANEL_RECT_1080,
  });
  assert.equal(rightEdge.mirrorX, true);
  assert.equal(rightEdge.mirrorY, false);
  assert.equal(rightEdge.cardLeft, 1550);
  assert.equal(rightEdge.elbowX, 1832);
  assert.equal(rightEdge.attachX, 1814);
  assert.ok(rightEdge.cardLeft + rightEdge.cardWidth <= VIEWPORT_1080.width - 16);

  // Near top-right panel
  const nearPanel = computePlaceCardLayout({
    spotPoint: { x: 1450, y: 120 },
    viewport: VIEWPORT_1080,
    cardHeight: 172,
    panelRect: PANEL_RECT_1080,
  });
  assert.equal(nearPanel.mirrorX, true);
  assert.ok(nearPanel.cardLeft + nearPanel.cardWidth <= PANEL_RECT_1080.left - 12);
});

test('computePlaceCardLayout mirrors upward near bottom edge and clamps at top/left edges', () => {
  const bottomEdge = computePlaceCardLayout({
    spotPoint: { x: 800, y: 1020 },
    viewport: VIEWPORT_1080,
    cardHeight: 172,
    panelRect: PANEL_RECT_1080,
  });
  assert.equal(bottomEdge.mirrorX, false);
  assert.equal(bottomEdge.mirrorY, true);
  assert.equal(bottomEdge.cardLeft, 846);
  assert.equal(bottomEdge.cardTop, 840);
  assert.equal(bottomEdge.elbowX, 828);
  assert.equal(bottomEdge.attachY, 929);
  assert.ok(bottomEdge.cardTop + bottomEdge.cardHeight <= VIEWPORT_1080.height - 16);

  // Bottom-right corner mirrors both axes
  const bottomRight = computePlaceCardLayout({
    spotPoint: { x: 1860, y: 1030 },
    viewport: VIEWPORT_1080,
    cardHeight: 172,
    panelRect: PANEL_RECT_1080,
  });
  assert.equal(bottomRight.mirrorX, true);
  assert.equal(bottomRight.mirrorY, true);
  assert.ok(bottomRight.cardLeft >= 16);
  assert.ok(bottomRight.cardLeft + bottomRight.cardWidth <= VIEWPORT_1080.width - 16);
  assert.ok(bottomRight.cardTop >= 16);
  assert.ok(bottomRight.cardTop + bottomRight.cardHeight <= VIEWPORT_1080.height - 16);

  // Extreme top-left stays strictly on screen
  const topLeft = computePlaceCardLayout({
    spotPoint: { x: 4, y: 4 },
    viewport: VIEWPORT_1080,
    cardHeight: 172,
    panelRect: PANEL_RECT_1080,
  });
  assert.ok(topLeft.cardLeft >= 16);
  assert.ok(topLeft.cardTop >= 16);
});

test('computeMobileCardPlacement places card below dot by default, clamps edges, and connects nearest edge point', () => {
  const below = computeMobileCardPlacement({
    spotPoint: { x: 180, y: 256 },
    viewport: { width: 360, height: 640 },
    cardHeight: 78,
    chipsBottom: 155,
  });

  assert.equal(below.cardWidth, 260);
  assert.equal(below.cardLeft, 50); // 180 - 130
  assert.equal(below.placement, 'below');
  assert.equal(below.cardTop, 292); // 256 + 36
  assert.equal(below.attachX, 180);
  assert.equal(below.attachY, 292);
  assert.equal(below.panScreenOffsetY, 0);

  // Near left & right edges clamps horizontal margin >= 12px while keeping direct leader line
  const leftEdge = computeMobileCardPlacement({
    spotPoint: { x: 20, y: 256 },
    viewport: { width: 360, height: 640 },
    cardHeight: 78,
    chipsBottom: 155,
  });
  assert.equal(leftEdge.cardLeft, 12);
  assert.equal(leftEdge.attachX, 24); // clamped within cardLeft + 12

  const rightEdge = computeMobileCardPlacement({
    spotPoint: { x: 345, y: 256 },
    viewport: { width: 360, height: 640 },
    cardHeight: 78,
    chipsBottom: 155,
  });
  assert.equal(rightEdge.cardLeft, 88); // 360 - 260 - 12
  assert.equal(rightEdge.attachX, 336); // clamped within cardRight - 12
});

test('computeMobileCardPlacement flips above near bottom and returns minimal easeTo pan offset on tight landscape expand', () => {
  const nearBottom = computeMobileCardPlacement({
    spotPoint: { x: 180, y: 560 },
    viewport: { width: 360, height: 640 },
    cardHeight: 78,
    chipsBottom: 155,
  });
  assert.equal(nearBottom.placement, 'above');
  assert.equal(nearBottom.cardTop, 560 - 36 - 78);
  assert.equal(nearBottom.attachY, 560 - 36);
  assert.equal(nearBottom.panScreenOffsetY, 0);

  // Landscape 844x390 with dot near middle (y=260) and tall expanded card (190px) -> neither fits, requests minimal pan
  const tightLandscape = computeMobileCardPlacement({
    spotPoint: { x: 422, y: 260 },
    viewport: { width: 844, height: 390 },
    cardHeight: 190,
    chipsBottom: 145,
  });
  assert.equal(tightLandscape.fitsWithoutPan, false);
  assert.notEqual(tightLandscape.panScreenOffsetY, 0);
  // Spot moves up to fit card below: 390 - 12 - 190 - 36 = 152, so dot shifts by 152 - 260 = -108 -> pan south +108
  assert.equal(tightLandscape.panScreenOffsetY, 108);
});
