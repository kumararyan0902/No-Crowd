import test from 'node:test';
import assert from 'node:assert/strict';
import { computePlaceCardLayout } from '../src/utils/placeCardLayout.js';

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
