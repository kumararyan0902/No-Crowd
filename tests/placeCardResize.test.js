import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  computeMobileCardPlacement,
  computePlaceCardLayout,
} from '../src/utils/placeCardLayout.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('phone 360x640 expanded card never covers top bar, suggest, legend/TomTom/theme toggle, or clips bottom', () => {
  const layout = computeMobileCardPlacement({
    spotPoint: { x: 180, y: 320 },
    viewport: { width: 360, height: 640 },
    cardHeight: 334,
    chipsBottom: 118,
    topObstacleRects: [{ left: 272.6, top: 126, right: 348, bottom: 166 }],
    obstacleRects: [
      { left: 12, top: 573, right: 348, bottom: 628 }, // legend + TomTom badge + theme toggle
    ],
  });

  assert.ok(layout.cardTop >= 174, `cardTop ${layout.cardTop} should clear Suggest bottom 166 + 8`);
  assert.ok(
    layout.cardTop + layout.cardHeight <= 565,
    `cardBottom ${layout.cardTop + layout.cardHeight} should clear bottom controls top 573 - 8`
  );
  assert.ok(layout.cardMaxHeight >= 334);
  assert.equal(layout.needsScroll, false);
});

test('landscape 640x360 expanded card caps maxHeight, enables internal scroll, and stays onscreen', () => {
  const layout = computeMobileCardPlacement({
    spotPoint: { x: 320, y: 180 },
    viewport: { width: 640, height: 360 },
    cardHeight: 322,
    chipsBottom: 112,
    topObstacleRects: [{ left: 552.6, top: 120, right: 628, bottom: 160 }],
    obstacleRects: [{ left: 12, top: 318, right: 68, bottom: 348 }],
  });

  assert.ok(layout.cardTop >= 120, `cardTop ${layout.cardTop} should clear top bar`);
  assert.ok(
    layout.cardTop + layout.cardHeight <= 348,
    `cardBottom ${layout.cardTop + layout.cardHeight} must fit in 360px height`
  );
  assert.equal(layout.needsScroll, true);
  assert.equal(layout.cardMaxHeight, 228);
});

test('desktop place card respects topBound, bottomBound, and enables scroll when shorter', () => {
  const layout = computePlaceCardLayout({
    spotPoint: { x: 720, y: 600 },
    viewport: { width: 1440, height: 900 },
    cardHeight: 340,
    cardWidth: 238,
    panelRect: { left: 1184, top: 83, right: 1422, bottom: 381 },
    topBound: 120,
    bottomBound: 820,
  });

  assert.ok(layout.cardTop >= 120);
  assert.ok(layout.cardTop + layout.cardHeight <= 820);
  assert.ok(layout.cardMaxHeight >= 340);
});

test('HotspotCard clears stale inline layout across breakpoints, listens to orientationchange, and uses updated legend selector', () => {
  const src = fs.readFileSync(path.join(rootDir, 'src/components/HotspotCard.jsx'), 'utf8');
  assert.match(src, /key="desktop-place-card"/);
  assert.match(src, /key="mobile-place-card"/);
  assert.match(src, /window\.addEventListener\('orientationchange'/);
  assert.match(src, /\.mobile-bottom-controls/);
  assert.match(src, /aria-label\^="Crowd level legend"/);
  assert.doesNotMatch(src, /\[aria-label="Crowd level legend"\]/);
  assert.match(src, /overflowY:\s*'auto'/);
  assert.match(src, /maxHeight:\s*`\$\{mobileLayout\.cardMaxHeight\}px`/);
});
