import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  boxesIntersect,
  computeVisibleNeighbourLabelPoint,
  isLatLngInBounds,
  isValidPolygonClick,
} from '../src/utils/neighbourLabelPlacement.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const rectPoly = (s, w, n, e) => ({
  type: 'Polygon',
  coordinates: [
    [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [w, s],
    ],
  ],
});

test('neighbour label placement prefers labelPoint, falls back inside visible polygon, and omits when off-screen', () => {
  const nb = {
    districtKey: 'odisha/puri',
    district: 'Puri',
    bbox: [19.5, 85.2, 20.1, 86.2],
    labelPoint: [19.8, 85.7],
  };
  const geom = rectPoly(19.5, 85.2, 20.1, 86.2);

  // Label point visible -> returns [lng, lat]
  assert.deepEqual(
    computeVisibleNeighbourLabelPoint(nb, geom, { south: 19.6, west: 85.5, north: 20.0, east: 86.0 }),
    [85.7, 19.8]
  );

  // Label point off-screen, but NE corner visible -> picks point inside visible polygon
  const shifted = computeVisibleNeighbourLabelPoint(nb, geom, {
    south: 19.9,
    west: 85.9,
    north: 20.5,
    east: 86.6,
  });
  assert.ok(shifted, 'must place label inside visible corner');
  assert.ok(shifted[0] >= 85.9 && shifted[0] <= 86.2);
  assert.ok(shifted[1] >= 19.9 && shifted[1] <= 20.1);

  // Completely off-screen -> returns null (omit)
  assert.equal(
    computeVisibleNeighbourLabelPoint(nb, geom, { south: 21.0, west: 87.0, north: 22.0, east: 88.0 }),
    null
  );
  assert.equal(isLatLngInBounds(19.8, 85.7, { south: 19.0, west: 85.0, north: 20.0, east: 86.0 }), true);
  assert.equal(boxesIntersect(nb.bbox, { south: 21.0, west: 87.0, north: 22.0, east: 88.0 }), false);
});

test('isValidPolygonClick rejects drags and multi-touch pinch gestures', () => {
  assert.equal(isValidPolygonClick({ downX: 100, downY: 100, upX: 103, upY: 102, hadMultiTouch: false }), true);
  assert.equal(isValidPolygonClick({ downX: 100, downY: 100, upX: 120, upY: 100, hadMultiTouch: false }), false);
  assert.equal(isValidPolygonClick({ downX: 100, downY: 100, upX: 100, upY: 100, hadMultiTouch: true }), false);
});

test('Phase 3 invariants: NeighbourNavList keyboard route, 400ms delay, retry banner, easeTo 800ms, promoteId hover, dot priority', () => {
  const appSrc = fs.readFileSync(path.join(repoRoot, 'src/App.jsx'), 'utf8');
  const mapSrc = fs.readFileSync(path.join(repoRoot, 'src/components/CrowdMap.jsx'), 'utf8');
  const navSrc = fs.readFileSync(path.join(repoRoot, 'src/components/NeighbourNavList.jsx'), 'utf8');
  const camSrc = fs.readFileSync(path.join(repoRoot, 'src/utils/mapCamera.js'), 'utf8');

  assert.match(navSrc, /sr-only focus-within:not-sr-only/);
  assert.match(navSrc, /onFocus=/);
  assert.match(navSrc, /onBlur=/);
  assert.match(appSrc, /setShowSlowLoading\(true\)/);
  assert.match(appSrc, /400\);/);
  assert.match(appSrc, /Retry/);
  assert.match(mapSrc, /map\.easeTo\(/);
  assert.match(camSrc, /NEIGHBOUR_SLIDE_DURATION_MS = 800/);
  assert.match(mapSrc, /promoteId:\s*"districtKey"/);
  assert.match(mapSrc, /Math\.max\(currentZoom,\s*fitCam\.zoom\)/);
  assert.match(mapSrc, /Priority 1: place dot always wins/);
  assert.match(mapSrc, /prefers-reduced-motion: reduce/);
  assert.match(appSrc, /keepZoom:\s*true/);
});
