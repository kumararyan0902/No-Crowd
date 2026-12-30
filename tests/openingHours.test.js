import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import OpeningHours from 'opening_hours';

import {
  evaluateOpeningHours,
  evaluateOpeningHoursAtInstant,
  hasUnsupportedOpeningHoursRule,
} from '../src/utils/openingHours.js';
import {
  applyTimeProfile,
  buildPanelSections,
  computeBestTime,
  findCalmerOption,
  selectHeatmapGlowPlaces,
} from '../src/utils/timeProfiles.js';
import { searchPlaces } from '../src/utils/placeSearch.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

test('evaluateOpeningHours handles open, closed, seasonal, overnight, missing, invalid, and unsupported rules', () => {
  // Open / closed (2026-12-27 is Sunday; 2026-12-28 is Monday; 2026-12-29 is Tuesday)
  assert.equal(evaluateOpeningHours('24/7', '2026-12-28', 3, OpeningHours), 'open');
  assert.equal(evaluateOpeningHours('Tu-Su 10:00-17:30', '2026-12-28', 12, OpeningHours), 'closed');
  assert.equal(evaluateOpeningHours('Tu-Su 10:00-17:30', '2026-12-29', 9, OpeningHours), 'closed');
  assert.equal(evaluateOpeningHours('Tu-Su 10:00-17:30', '2026-12-29', 10, OpeningHours), 'open');
  assert.equal(evaluateOpeningHours('Tu-Su 10:00-17:30', '2026-12-29', 18, OpeningHours), 'closed');
  assert.equal(evaluateOpeningHours('06:00-22:30', '2026-12-27', 5, OpeningHours), 'closed');
  assert.equal(evaluateOpeningHours('06:00-22:30', '2026-12-27', 6, OpeningHours), 'open');
  assert.equal(evaluateOpeningHours('06:00-22:30', '2026-12-27', 23, OpeningHours), 'closed');
  // Real Puri museum closed Fridays (2026-12-25 is Friday)
  assert.equal(evaluateOpeningHours('Sa-Th 09:00-17:00', '2026-12-25', 12, OpeningHours), 'closed');
  assert.equal(evaluateOpeningHours('Sa-Th 09:00-17:00', '2026-12-26', 12, OpeningHours), 'open');
  // Real Khordha Nandankanan seasonal rule (Apr-Sep vs Oct-Mar, Mo off)
  const nandan = 'Apr-Sep: 07:30-17:30; Oct-Mar: 08:00-17:00; Mo off';
  assert.equal(evaluateOpeningHours(nandan, '2026-12-28', 12, OpeningHours), 'closed'); // Mon
  assert.equal(evaluateOpeningHours(nandan, '2026-12-29', 7, OpeningHours), 'closed'); // Dec before 08:00
  assert.equal(evaluateOpeningHours(nandan, '2026-12-29', 10, OpeningHours), 'open');
  assert.equal(evaluateOpeningHours(nandan, '2026-12-29', 17, OpeningHours), 'closed');

  // Overnight rules
  assert.equal(evaluateOpeningHours('22:00-04:00', '2026-12-27', 23, OpeningHours), 'open');
  assert.equal(evaluateOpeningHours('22:00-04:00', '2026-12-28', 2, OpeningHours), 'open');
  assert.equal(evaluateOpeningHours('22:00-04:00', '2026-12-28', 5, OpeningHours), 'closed');
  // Real Puri ISKCON overnight rule
  assert.equal(evaluateOpeningHours('Mo-Su 04:00-2:00', '2026-12-27', 1, OpeningHours), 'open');
  assert.equal(evaluateOpeningHours('Mo-Su 04:00-2:00', '2026-12-27', 3, OpeningHours), 'closed');
  assert.equal(evaluateOpeningHours('Mo-Su 04:00-2:00', '2026-12-27', 12, OpeningHours), 'open');

  // Missing / blank
  assert.equal(evaluateOpeningHours(null, '2026-12-27', 12, OpeningHours), 'unknown');
  assert.equal(evaluateOpeningHours(undefined, '2026-12-27', 12, OpeningHours), 'unknown');
  assert.equal(evaluateOpeningHours('', '2026-12-27', 12, OpeningHours), 'unknown');
  assert.equal(evaluateOpeningHours('   ', '2026-12-27', 12, OpeningHours), 'unknown');

  // Invalid / ambiguous free text
  assert.equal(evaluateOpeningHours('invalid nonsense !!!', '2026-12-27', 12, OpeningHours), 'unknown');
  assert.equal(
    evaluateOpeningHours('"everning. from 4 PM maybe"', '2026-12-27', 12, OpeningHours),
    'unknown'
  );

  // Unsupported rules (public/school holidays, solar times, Easter) -> unknown
  assert.equal(
    evaluateOpeningHours('Mo-Fr 09:00-18:30; Sa 09:00-17:00; PH closed', '2026-12-28', 11, OpeningHours),
    'unknown'
  );
  assert.equal(
    evaluateOpeningHours('Mo-Su,PH 12:00-22:00', '2026-12-27', 14, OpeningHours),
    'unknown'
  );
  assert.equal(
    evaluateOpeningHours('Mo-Fr 09:00-17:00; SH off', '2026-12-28', 11, OpeningHours),
    'unknown'
  );
  assert.equal(evaluateOpeningHours('sunrise-sunset', '2026-12-27', 12, OpeningHours), 'unknown');
  assert.equal(evaluateOpeningHours('easter 09:00-17:00', '2026-12-27', 12, OpeningHours), 'unknown');
  // Quoted text mentioning PH must not trigger unsupported-token detection
  assert.equal(hasUnsupportedOpeningHoursRule('Mo-Su 09:00-17:00 "PH desk open"'), false);

  // Missing library returns unknown (normal score)
  assert.equal(evaluateOpeningHours('Mo-Su 10:00-17:00', '2026-12-27', 12, null), 'unknown');
});

test('evaluateOpeningHoursAtInstant evaluates strictly in Asia/Kolkata regardless of UTC instant offset', () => {
  // 2026-12-27T00:00:00Z == 05:30 IST (closed for 06:00-22:30)
  assert.equal(
    evaluateOpeningHoursAtInstant('06:00-22:30', new Date('2026-12-27T00:00:00Z'), OpeningHours),
    'closed'
  );
  // 2026-12-27T00:30:00Z == 06:00 IST (open)
  assert.equal(
    evaluateOpeningHoursAtInstant('06:00-22:30', new Date('2026-12-27T00:30:00Z'), OpeningHours),
    'open'
  );
  // 2026-12-27T17:00:00Z == 22:30 IST (closed)
  assert.equal(
    evaluateOpeningHoursAtInstant('06:00-22:30', new Date('2026-12-27T17:00:00Z'), OpeningHours),
    'closed'
  );
  // Monday midnight rollover: 2026-12-27T18:30:00Z == Mon 2026-12-28 00:00 IST -> Tu-Su closed
  assert.equal(
    evaluateOpeningHoursAtInstant('Tu-Su 10:00-17:30', new Date('2026-12-27T18:30:00Z'), OpeningHours),
    'closed'
  );
});

test('closed places are excluded from Busiest, Calm, Go later, Alternative, Best time, heat glows, and marked Closed in PlaceSearch', () => {
  const spots = [
    {
      id: 'museum-closed',
      place_name: 'Closed Museum',
      category: 'sight',
      profileType: 'sight',
      chipGroup: 'Sights',
      lat: 20.252,
      lng: 85.807,
      isNamed: true,
      isListed: true,
      isHub: true,
      popularity: 3,
      crowd_score: 70,
      base_crowd_score: 70,
      opening_hours: 'Tu-Su 10:00-17:30',
    },
    {
      id: 'temple-open',
      place_name: 'Open Sight',
      category: 'sight',
      profileType: 'sight',
      chipGroup: 'Sights',
      lat: 20.255,
      lng: 85.81,
      isNamed: true,
      isListed: true,
      popularity: 2,
      crowd_score: 85,
      base_crowd_score: 85,
      opening_hours: '24/7',
    },
    {
      id: 'park-closed-calm',
      place_name: 'Quiet Closed Park',
      category: 'sight',
      profileType: 'sight',
      chipGroup: 'Sights',
      lat: 20.256,
      lng: 85.812,
      isNamed: true,
      isListed: true,
      popularity: 1,
      crowd_score: 18,
      base_crowd_score: 18,
      opening_hours: 'Mo-Fr 09:00-17:00',
    },
  ];

  // Sunday 2026-12-27 at 08:00: Closed Museum is closed (opens 10:00), Quiet Closed Park is closed (Su off), Open Sight is open
  const scored = applyTimeProfile(spots, '08:00', {
    selectedDate: '2026-12-27',
    openingHoursLib: OpeningHours,
  });
  const byId = new Map(scored.map((s) => [s.id, s]));
  assert.equal(byId.get('museum-closed').isClosed, true);
  assert.equal(byId.get('museum-closed').openingStatus, 'closed');
  assert.equal(byId.get('park-closed-calm').isClosed, true);
  assert.equal(byId.get('temple-open').isClosed, false);
  assert.equal(byId.get('temple-open').openingStatus, 'open');

  // Panel excludes closed places from Busiest, Calm, and Go later
  const sections = buildPanelSections({
    timeScoredHotspots: scored,
    activeChip: 'Sights',
    hasPopularityData: true,
    selectedDate: '2026-12-27',
    selectedTime: '08:00',
    todayStr: '2026-12-27',
    currentHour: 8,
    openingHoursLib: OpeningHours,
  });
  const panelIds = [
    ...sections.busiestRows.map((r) => r.id),
    ...sections.calmRows.map((r) => r.id),
  ];
  assert.ok(!panelIds.includes('museum-closed'));
  assert.ok(!panelIds.includes('park-closed-calm'));
  assert.ok(panelIds.includes('temple-open'));

  // Calmer alternative excludes closed places
  assert.equal(
    findCalmerOption(byId.get('temple-open'), scored, true),
    'Calmer option: none nearby'
  );
  assert.equal(
    findCalmerOption(byId.get('museum-closed'), scored, true),
    'Closed at this time'
  );

  // Heat glows exclude closed places even if they are hubs or selected
  const glow = selectHeatmapGlowPlaces(scored, 40, { selectedId: 'museum-closed' });
  assert.deepEqual(glow.map((g) => g.id), ['temple-open']);

  // Best time skips closed hours (museum closed Mon; on Tue opens 10:00-17:30)
  assert.equal(
    computeBestTime({
      dayScore: 70,
      category: 'sight',
      selectedDate: '2026-12-28',
      todayStr: '2026-12-27',
      realCurrentHour: 8,
      openingHours: 'Tu-Su 10:00-17:30',
      openingHoursLib: OpeningHours,
    }),
    'Best time on Mon: closed'
  );
  const tueBest = computeBestTime({
    dayScore: 40,
    category: 'sight',
    selectedDate: '2026-12-29',
    todayStr: '2026-12-27',
    realCurrentHour: 8,
    openingHours: 'Tu-Su 10:00-17:30',
    openingHoursLib: OpeningHours,
  });
  assert.ok(!tueBest.includes('before'), `Should not suggest closed morning hours: ${tueBest}`);

  // PlaceSearch displays Closed pill
  const searchRes = searchPlaces('Closed Museum', scored);
  assert.equal(searchRes[0]?.level, 'Closed');
});

test('opening_hours library is lazy-loaded and never statically imported in src/', () => {
  const walk = (dir) => {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walk(full));
      else if (/\.(js|jsx)$/.test(ent.name)) out.push(full);
    }
    return out;
  };
  for (const file of walk(path.join(repoRoot, 'src'))) {
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      src,
      /^\s*import\s+[^;]*from\s+['"]opening_hours['"]/m,
      `Static opening_hours import found in ${path.relative(repoRoot, file)}`
    );
  }
  const helperSrc = fs.readFileSync(path.join(repoRoot, 'src/utils/openingHours.js'), 'utf8');
  assert.match(helperSrc, /import\(['"]opening_hours['"]\)/);

  const cardSrc = fs.readFileSync(path.join(repoRoot, 'src/components/HotspotCard.jsx'), 'utf8');
  const modalSrc = fs.readFileSync(path.join(repoRoot, 'src/components/SuggestModal.jsx'), 'utf8');
  assert.match(cardSrc, /Closed at this time/);
  assert.match(modalSrc, /evaluateOpeningHoursAtInstant/);
  assert.match(modalSrc, /!isSpotClosedNow/);
  assert.match(cardSrc, /!\(hotspot\.opening_hours && openingHoursLib\)/);
  assert.match(helperSrc, /typeof ctor !== 'function'/);
});

test('when opening_hours library fails to load, places behave as Normal with report buttons available', () => {
  const spotsWithHours = [
    {
      id: 'museum-1',
      place_name: 'Closed On Monday Museum',
      category: 'sight',
      profileType: 'sight',
      chipGroup: 'Sights',
      isListed: true,
      isNamed: true,
      popularity: 2,
      lat: 20.25,
      lng: 85.82,
      crowd_score: 50,
      opening_hours: 'Tu-Su 10:00-17:30',
    },
  ];

  // openingHoursLib = null simulates failed lazy chunk load on Monday 12 PM (normally closed)
  const scored = applyTimeProfile(spotsWithHours, '12:00', {
    selectedDate: '2026-12-28',
    openingHoursLib: null,
  });
  assert.equal(scored[0].openingStatus, 'unknown');
  assert.equal(scored[0].isClosed, false);
  assert.equal(scored[0].timeScore, 50);
  assert.equal(scored[0].level, 'Moderate');

  // Best time behaves identically to missing hours when library fails to load
  assert.equal(
    computeBestTime({
      dayScore: 40,
      category: 'temple',
      selectedDate: '2026-12-28',
      todayStr: '2026-12-27',
      realCurrentHour: 8,
      openingHours: 'Tu-Su 10:00-17:30',
      openingHoursLib: null,
    }),
    computeBestTime({
      dayScore: 40,
      category: 'temple',
      selectedDate: '2026-12-28',
      todayStr: '2026-12-27',
      realCurrentHour: 8,
      openingHours: null,
      openingHoursLib: null,
    })
  );

  // App sets openingHoursState='error' on null or rejected load so openingHoursPending becomes false
  const appSrc = fs.readFileSync(path.join(repoRoot, 'src/App.jsx'), 'utf8');
  assert.match(appSrc, /setOpeningHoursState\('error'\)/);
  assert.match(appSrc, /\.catch\(\(\) => \{\s*if \(active\) setOpeningHoursState\('error'\);/);
  assert.match(appSrc, /openingHoursState !== 'error'/);

  // SuggestModal keeps canSubmitCrowdReport true when openingHoursLib=null and openingHoursPending=false
  const modalSrc = fs.readFileSync(path.join(repoRoot, 'src/components/SuggestModal.jsx'), 'utf8');
  assert.match(modalSrc, /const isHoursPendingForSpot = hasPlaceHours && openingHoursPending;/);
  assert.match(modalSrc, /openingHoursLib &&\s*evaluateOpeningHoursAtInstant/);
});
