import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildStatusLegendGradient,
  getStatusChipStyle,
  STATUS_CHIP_TEXT,
  STATUS_COLORS,
  STATUS_ORDER,
} from '../src/utils/statusColors.js';
import { TRAFFIC_COLORS } from '../src/utils/trafficLayer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function lin(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('Phase 9 status palette matches exact plan fills, edges, and order', () => {
  assert.deepEqual(STATUS_ORDER, ['Calm', 'Moderate', 'Busy', 'Super Packed']);
  assert.equal(STATUS_CHIP_TEXT, '#0A0A0A');

  assert.equal(STATUS_COLORS.minimal.Calm.fill, '#5EDDA8');
  assert.equal(STATUS_COLORS.brutalist.Calm.fill, '#86EFAC');
  assert.equal(STATUS_COLORS.brutalist.Calm.mapFill, '#22C55E');

  for (const theme of ['minimal', 'brutalist']) {
    assert.equal(STATUS_COLORS[theme].Moderate.fill, '#F5C400');
    assert.equal(STATUS_COLORS[theme].Moderate.edge, '#6B5200');
    assert.equal(STATUS_COLORS[theme].Busy.fill, '#9B4DFF');
    assert.equal(STATUS_COLORS[theme].Busy.edge, '#4B1D99');
    assert.equal(STATUS_COLORS[theme]['Super Packed'].fill, '#EF3340');
    assert.equal(STATUS_COLORS[theme]['Super Packed'].edge, '#8C0F18');
  }
});

test('Every status chip and report button colour passes WCAG AA (>= 4.5:1) in both themes', () => {
  for (const theme of ['minimal', 'brutalist']) {
    for (const status of [...STATUS_ORDER, 'Closed']) {
      const style = getStatusChipStyle(status, theme);
      const ratio = contrastRatio(style.background, style.color);
      assert.ok(
        ratio >= 4.5,
        `${theme} ${status}: ${style.color} on ${style.background} is ${ratio.toFixed(2)}:1 (< 4.5:1)`
      );
    }
  }
});

test('trafficLayer shares Minimal status colours and uses full-strength Brutalist traffic overrides', () => {
  assert.equal(TRAFFIC_COLORS.calmMinimal, STATUS_COLORS.minimal.Calm.fill);
  assert.equal(TRAFFIC_COLORS.minimalSlow, STATUS_COLORS.minimal.Moderate.fill);
  assert.equal(TRAFFIC_COLORS.minimalHeavy, STATUS_COLORS.minimal.Busy.fill);
  assert.equal(TRAFFIC_COLORS.minimalJammed, STATUS_COLORS.minimal['Super Packed'].fill);
  assert.equal(TRAFFIC_COLORS.calmBrutalist, '#16A34A');
  assert.equal(TRAFFIC_COLORS.slow, '#D99A00');
  assert.equal(TRAFFIC_COLORS.heavy, STATUS_COLORS.brutalist.Busy.fill);
  assert.equal(TRAFFIC_COLORS.jammed, STATUS_COLORS.brutalist['Super Packed'].fill);
});

test('legend gradient keeps exact Calm -> Moderate -> Busy -> Super Packed order', () => {
  const minGrad = buildStatusLegendGradient('minimal');
  const brutGrad = buildStatusLegendGradient('brutalist');
  assert.ok(minGrad.indexOf('#5EDDA8') < minGrad.indexOf('#F5C400'));
  assert.ok(minGrad.indexOf('#F5C400') < minGrad.indexOf('#9B4DFF'));
  assert.ok(minGrad.indexOf('#9B4DFF') < minGrad.indexOf('#EF3340'));
  assert.ok(brutGrad.indexOf('#22C55E') < brutGrad.indexOf('#F5C400'));
  assert.ok(brutGrad.indexOf('#F5C400') < brutGrad.indexOf('#9B4DFF'));
  assert.ok(brutGrad.indexOf('#9B4DFF') < brutGrad.indexOf('#EF3340'));
});

test('No old status colours remain in src/ (weather warning SachetAlertBanner untouched)', () => {
  const oldPattern =
    /#(?:EAB93A|FF6B86|C084FC|A5B4FC|E879F9|FF5C5C|D8B4FE)\b|rgba?\(\s*(?:234,\s*185,\s*58|255,\s*107,\s*134|192,\s*132,\s*252|165,\s*180,\s*252|232,\s*121,\s*249|255,\s*92,\s*92|244,\s*63,\s*94|234,\s*179,\s*8|52,\s*211,\s*153)/i;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(?:js|jsx|css)$/.test(entry.name)) {
        if (entry.name === 'SachetAlertBanner.jsx') continue; // weather warning stays untouched
        const content = fs.readFileSync(full, 'utf8');
        const match = content.match(oldPattern);
        assert.equal(match, null, `Old status colour ${match?.[0]} found in ${full}`);
      }
    }
  }

  walk(path.join(rootDir, 'src'));
  // Confirm SachetAlertBanner weather warning colour was NOT altered
  const sachet = fs.readFileSync(path.join(rootDir, 'src/components/SachetAlertBanner.jsx'), 'utf8');
  assert.ok(sachet.includes('#EAB93A'));
});
