import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { restoreSavedSuggestion } from '../src/utils/suggestionRestore.js';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('SuggestModal renders 2x2 type cards with exact icons, existing labels, hints, and tick', () => {
  const src = read('src/components/SuggestModal.jsx');

  assert.match(src, /data-suggest-type-grid="true"/);
  assert.match(src, /grid grid-cols-2 gap-2/);

  // Existing IDs and labels preserved with new lucide icons and short hints
  assert.match(src, /id: 'crowd_report', label: 'How busy is it now\?', hint: 'How busy is it\?', Icon: Users/);
  assert.match(src, /id: 'missing_place', label: 'Missing place', hint: 'We skipped a spot', Icon: MapPinPlus/);
  assert.match(src, /id: 'wrong_info', label: 'Wrong or missing information', hint: "Something's off", Icon: TriangleAlert/);
  assert.match(src, /id: 'sudden_event', label: 'Sudden event', hint: 'Something just happened', Icon: Zap/);

  // Selected card shows Check tick and radio accessibility
  assert.match(src, /role="radio"/);
  assert.match(src, /aria-checked=\{selected\}/);
  assert.match(src, /<Check[\s\S]*?choiceTickColor/);
});

test('SuggestModal animations use transform/opacity only and respect prefers-reduced-motion', () => {
  const css = read('src/index.css');
  const modal = read('src/components/SuggestModal.jsx');

  assert.match(modal, /suggest-backdrop/);
  assert.match(modal, /suggest-panel/);
  assert.match(modal, /data-state=\{animState\}/);
  assert.match(css, /transition:\s*transform 250ms/);
  assert.match(css, /transition:\s*transform 200ms/);
  assert.match(css, /scale\(0\.96\)/);
  assert.match(css, /transition:\s*transform 180ms/);
  assert.match(css, /\.suggest-type-card:active\s*\{\s*transform:\s*scale\(0\.97\);/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.suggest-panel/);
});

test('SuggestModal shows friendly signed-out message and full-width Continue with Google button only when signed out', () => {
  const src = read('src/components/SuggestModal.jsx');

  assert.match(
    src,
    /Almost there! Sign in so we can post your suggestion\. Your words will wait right here\./
  );
  assert.match(src, /data-continue-google-btn="true"/);
  assert.match(src, /Continue with Google/);
  assert.match(src, /onClick=\{handleContinueWithGoogle\}/);
  assert.match(src, /saveSuggestionDraft\(/);
  assert.match(src, /signInWithGoogle\(\)/);
  assert.match(src, /\(isSignedOut \|\| submitState\.status === 'auth_required'\)/);
});

test('suggestion draft persists and restores after sign-in without auto-submit', async () => {
  const authSrc = read('src/services/authService.js');
  assert.match(authSrc, /export function saveSuggestionDraft/);
  assert.match(authSrc, /export function loadSuggestionDraft/);
  assert.match(authSrc, /autoSubmit:\s*false/);

  let restoredDraft = null;
  let opened = false;
  const saved = {
    draft: { type: 'missing_place', title: 'New Park', category: 'Parks', details: 'Great morning spot' },
    district: { state_name: 'Odisha', district_name: 'Khordha', id: 'dist-1' },
    pickedPoint: { lat: 20.2961, lng: 85.8245 },
    view: 'district',
  };
  const dataIndex = {
    districts: {
      'odisha::khordha': { state: 'Odisha', district: 'Khordha', centroid: [20.2, 85.8], bbox: [85, 20, 86, 21] },
    },
  };

  const result = await restoreSavedSuggestion({
    saved,
    dataIndex,
    selectedDate: '2027-01-02',
    getStateDistrictKey: (s, d) => `${s.toLowerCase()}::${d.toLowerCase()}`,
    loadDistrictPipeline: async () => {},
    onRestoreDraft: (d) => {
      restoredDraft = d;
    },
    onOpenModal: () => {
      opened = true;
    },
    onClearDraft: () => {},
  });

  assert.equal(result.restored, true);
  assert.equal(opened, true);
  assert.equal(restoredDraft.title, 'New Park');
  assert.equal(restoredDraft.details, 'Great morning spot');
  assert.equal(restoredDraft.lat, 20.2961);
  assert.equal(restoredDraft.lng, 85.8245);
});
