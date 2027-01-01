import { haversineKm } from './geoHelpers.js';
import { evaluateOpeningHours } from './openingHours.js';

export const CHIP_GROUPS = ['Sights', 'Markets', 'Travel'];
export const ALL_FILTER = 'All';
export const FILTER_GROUPS = [ALL_FILTER, ...CHIP_GROUPS];
export const MAX_GLOW_PLACES_PER_CATEGORY = 40;

const LANDMARK_SOURCE_TYPES = new Set([
  'attraction',
  'museum',
  'beach',
  'park',
  'mall',
  'market',
  'marketplace',
  'airport',
  'station',
  'bus_station',
  'highway',
]);

export function isCrowdHub(spot) {
  if (!spot) return false;
  if (Boolean(spot.isHub)) return true;
  const srcType = String(spot.sourceType || spot.type || '').trim().toLowerCase();
  if (srcType === 'highway') return true;
  return Boolean(spot.isListed) && Number(spot.popularity) >= 3;
}

function getNextCalmerWindow(spot, selectedDate, selectedHour, openingHoursLib = null) {
  if (!spot || spot.megaEvent?.isSuperPacked) return null;
  const startHour = Math.max(6, Math.floor(Number(selectedHour) || 0));
  if (startHour >= 21) return null;

  const dayScore = Number(
    spot.dayScore ?? spot.crowd_score ?? spot.base_crowd_score ?? spot.timeScore ?? 40
  );
  const category = spot.category || spot.profileType;
  const currentScore = Number(spot.timeScore ?? computeTimeScore(dayScore, category, startHour));

  let laterMinScore = Infinity;
  for (let h = startHour + 1; h <= 21; h++) {
    if (
      openingHoursLib &&
      spot.opening_hours &&
      evaluateOpeningHours(spot.opening_hours, selectedDate, h, openingHoursLib) === 'closed'
    ) {
      continue;
    }
    const s = computeTimeScore(dayScore, category, h);
    if (s < laterMinScore) laterMinScore = s;
  }
  if (!Number.isFinite(laterMinScore) || laterMinScore >= currentScore) {
    return null;
  }

  const rawBestTime = computeBestTime({
    dayScore,
    category,
    selectedDate,
    todayStr: selectedDate,
    realCurrentHour: startHour,
    openingHours: spot.opening_hours,
    openingHoursLib,
  });
  const windowText = rawBestTime.includes(': ')
    ? rawBestTime.split(': ').slice(1).join(': ').trim()
    : '';
  if (
    !windowText ||
    windowText === 'any time' ||
    windowText === 'visit tomorrow' ||
    windowText.startsWith('now until')
  ) {
    return null;
  }
  return windowText.charAt(0).toUpperCase() + windowText.slice(1);
}

export const TIME_MULTIPLIERS = {
  temple: {
    '00-04': 0.10,
    '05-07': 0.80,
    '08-10': 1.00,
    '11-15': 0.70,
    '16-19': 1.00,
    '20-21': 0.70,
    '22-23': 0.20,
  },
  beach: {
    '00-04': 0.10,
    '05-07': 0.50,
    '08-10': 0.45,
    '11-15': 0.35,
    '16-19': 1.00,
    '20-21': 0.75,
    '22-23': 0.25,
  },
  market: {
    '00-04': 0.05,
    '05-07': 0.20,
    '08-10': 0.75,
    '11-15': 0.65,
    '16-19': 1.00,
    '20-21': 0.80,
    '22-23': 0.15,
  },
  transport: {
    '00-04': 0.25,
    '05-07': 0.70,
    '08-10': 1.00,
    '11-15': 0.70,
    '16-19': 0.95,
    '20-21': 0.65,
    '22-23': 0.40,
  },
  sight: {
    '00-04': 0.05,
    '05-07': 0.30,
    '08-10': 0.75,
    '11-15': 1.00,
    '16-19': 0.85,
    '20-21': 0.35,
    '22-23': 0.10,
  },
};

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const UNNAMED_FALLBACKS = {
  place_of_worship: 'Unnamed temple',
  temple: 'Unnamed temple',
  beach: 'Unnamed beach',
  attraction: 'Unnamed sight',
  museum: 'Unnamed museum',
  park: 'Unnamed park',
  sight: 'Unnamed sight',
  mall: 'Unnamed market',
  clothes: 'Unnamed shop',
  electronics: 'Unnamed shop',
  bakery: 'Unnamed bakery',
  confectionery: 'Unnamed shop',
  market: 'Unnamed market',
  station: 'Railway station',
  halt: 'Railway halt',
  bus_station: 'Bus station',
  bus_stop: 'Bus stop',
  highway: 'Unnamed highway',
  transit: 'Unnamed stop',
};

/**
 * Maps an OSM/service raw category or type into an internal scoring category.
 * Returns null for hidden POI types.
 */
export function mapSourceTypeToCategory(rawType, rawName = '') {
  const t = String(rawType || '').trim().toLowerCase();
  if (!t) return null;

  if (t === 'place_of_worship' || t === 'temple') return 'temple';
  if (t === 'beach') return 'beach';
  if (t === 'attraction' || t === 'museum' || t === 'park' || t === 'sight') {
    return /\bbeach\b/i.test(String(rawName || '')) ? 'beach' : 'sight';
  }
  if (
    t === 'market' ||
    t === 'marketplace' ||
    t === 'mall' ||
    t === 'clothes' ||
    t === 'electronics' ||
    t === 'bakery' ||
    t === 'confectionery' ||
    t === 'shopping street' ||
    t === 'shopping_street'
  ) {
    return 'market';
  }
  if (
    t === 'station' ||
    t === 'halt' ||
    t === 'bus_station' ||
    t === 'bus_stop' ||
    t === 'transit' ||
    t === 'transport' ||
    t === 'rail' ||
    t === 'bus' ||
    t === 'ferry' ||
    t === 'airport'
  ) {
    return 'transit';
  }
  if (t === 'highway') return 'highway';
  return null;
}

/**
 * Returns the time-profile key ('temple' | 'beach' | 'market' | 'transport' | 'sight').
 */
export function getProfileType(categoryOrType) {
  const cat = String(categoryOrType || '').trim().toLowerCase();
  if (cat === 'transit' || cat === 'highway' || cat === 'transport') {
    return 'transport';
  }
  if (TIME_MULTIPLIERS[cat]) return cat;
  const mapped = mapSourceTypeToCategory(cat);
  if (mapped === 'transit' || mapped === 'highway') return 'transport';
  return TIME_MULTIPLIERS[mapped] ? mapped : null;
}

/**
 * Returns the UI filter chip group ('Sights' | 'Markets' | 'Travel') for a place category/type.
 */
export function getChipGroup(categoryOrType) {
  const profileType = getProfileType(categoryOrType);
  if (profileType === 'temple' || profileType === 'beach' || profileType === 'sight') {
    return 'Sights';
  }
  if (profileType === 'market') {
    return 'Markets';
  }
  if (profileType === 'transport') {
    return 'Travel';
  }
  return null;
}

export function getUnnamedFallbackLabel(rawType) {
  const key = String(rawType || '').trim().toLowerCase();
  if (UNNAMED_FALLBACKS[key]) return UNNAMED_FALLBACKS[key];
  return `Unnamed ${key.replace(/_/g, ' ') || 'place'}`;
}

export function popularityToBaseScore(popularity, hasPopularityFile = true) {
  if (!hasPopularityFile) return 40;
  const p = Number(popularity);
  if (p === 3) return 70;
  if (p === 2) return 40;
  return 18;
}

export function getHourBandKey(hour24) {
  const h = Math.max(0, Math.min(23, Math.floor(Number(hour24) || 0)));
  if (h <= 4) return '00-04';
  if (h <= 7) return '05-07';
  if (h <= 10) return '08-10';
  if (h <= 15) return '11-15';
  if (h <= 19) return '16-19';
  if (h <= 21) return '20-21';
  return '22-23';
}

export function parseHour24(selectedTime) {
  if (typeof selectedTime === 'number' && Number.isFinite(selectedTime)) {
    return Math.max(0, Math.min(23, Math.floor(selectedTime)));
  }
  const match = /^(\d{1,2})(?::\d{2})?$/.exec(String(selectedTime || '').trim());
  if (!match) return 12;
  return Math.max(0, Math.min(23, Number(match[1])));
}

export function formatHour12(hour24) {
  const h = ((Math.round(Number(hour24)) % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
}

export function formatWeekdayShort(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return 'Today';
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return WEEKDAY_SHORT[dt.getDay()];
}

export function getTimeMultiplier(categoryOrType, hour24) {
  const profileType = getProfileType(categoryOrType);
  if (!profileType) return 1;
  const band = getHourBandKey(hour24);
  return TIME_MULTIPLIERS[profileType][band] ?? 1;
}

export function computeTimeScore(dayScore, categoryOrType, hour24) {
  const mult = getTimeMultiplier(categoryOrType, hour24);
  const raw = Math.round(Number(dayScore || 0) * mult);
  return Math.max(0, Math.min(100, raw));
}

export function getCrowdLevel(timeScore) {
  const score = Number(timeScore || 0);
  if (score >= 60) return 'Busy';
  if (score >= 35) return 'Moderate';
  return 'Calm';
}

/**
 * Normalizes places from either {slug}-places.json or rawHotspots, filters hidden types,
 * and applies popularity/{slug}.json overrides before scoreHotspots runs.
 */
export function prepareDistrictPlaces(rawPlaces = [], popularityEntries = null) {
  const hasPopularityData = Array.isArray(popularityEntries) && popularityEntries.length > 0;

  const normalized = [];
  for (let i = 0; i < rawPlaces.length; i++) {
    const p = rawPlaces[i];
    if (!p) continue;
    const lat = Number(p.lat);
    const lng = Number(p.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const rawType = p.type || p.category || '';
    const explicitName = String(p.name_en || p.name || p.place_name || '').trim();
    const isNamed = explicitName.length > 0;
    const category = mapSourceTypeToCategory(rawType, explicitName);
    if (!category) continue;

    const profileType = getProfileType(category);
    const chipGroup = getChipGroup(category);
    if (!profileType || !chipGroup) continue;

    normalized.push({
      ...p,
      id: p.id ?? `place-${i}`,
      lat,
      lng,
      sourceType: String(rawType),
      rawNames: [p.name, p.name_en, p.place_name]
        .map((n) => (typeof n === 'string' ? n.trim() : ''))
        .filter(Boolean),
      place_name: isNamed ? explicitName : getUnnamedFallbackLabel(rawType),
      category,
      profileType,
      chipGroup,
      isNamed,
      isListed: false,
      popularity: hasPopularityData ? 1 : null,
      base_crowd_score: popularityToBaseScore(1, hasPopularityData),
    });
  }

  if (!hasPopularityData) {
    return {
      places: normalized,
      hasPopularityData: false,
      ambiguousMatches: [],
    };
  }

  const ambiguousMatches = [];

  for (let idx = 0; idx < popularityEntries.length; idx++) {
    const entry = popularityEntries[idx];
    if (!entry || !entry.name || !entry.type) continue;

    const entryName = String(entry.name).trim();
    const entryType = String(entry.type).trim();
    const popValue = Number(entry.popularity);
    const baseScore = popularityToBaseScore(popValue, true);
    const displayName = String(entry.label || entry.name).trim();

    const matches = normalized.filter(
      (place) =>
        place.sourceType === entryType &&
        place.rawNames.some((n) => n === entryName)
    );

    if (matches.length > 1) {
      ambiguousMatches.push({
        name: entryName,
        type: entryType,
        count: matches.length,
      });
    }

    if (matches.length > 0) {
      for (const match of matches) {
        match.place_name = displayName;
        match.popularity = popValue;
        match.base_crowd_score = baseScore;
        match.isListed = true;
        match.isNamed = true;
      }
      continue;
    }

    const eLat = Number(entry.lat);
    const eLng = Number(entry.lng);
    if (Number.isFinite(eLat) && Number.isFinite(eLng)) {
      const category = mapSourceTypeToCategory(entryType, displayName);
      const profileType = getProfileType(category);
      const chipGroup = getChipGroup(category);
      if (!category || !profileType || !chipGroup) continue;

      normalized.push({
        id: `popularity-place-${idx}`,
        lat: eLat,
        lng: eLng,
        sourceType: entryType,
        rawNames: [entryName, displayName],
        place_name: displayName,
        category,
        profileType,
        chipGroup,
        isNamed: true,
        isListed: true,
        popularity: popValue,
        base_crowd_score: baseScore,
      });
    }
  }

  return {
    places: normalized,
    hasPopularityData: true,
    ambiguousMatches,
  };
}

/**
 * Applies selected hour multiplier (and optional Asia/Kolkata opening_hours status)
 * to dayScoredPlaces (output of scoreHotspots).
 */
export function applyTimeProfile(dayScoredPlaces = [], selectedTime = '12:00', options = {}) {
  const hour24 = parseHour24(selectedTime);
  const selectedDate = options?.selectedDate || null;
  const openingHoursLib = options?.openingHoursLib || null;

  return dayScoredPlaces.map((spot) => {
    const dayScore = Number(spot.crowd_score ?? spot.base_crowd_score ?? 40);
    const profileType = spot.profileType || getProfileType(spot.category);
    const chipGroup = spot.chipGroup || getChipGroup(spot.category);
    const isSuperPacked = Boolean(spot.megaEvent?.isSuperPacked);
    const timeScore = isSuperPacked
      ? 100
      : computeTimeScore(dayScore, spot.category || profileType, hour24);
    const level = isSuperPacked ? 'Super Packed' : getCrowdLevel(timeScore);
    const openingStatus =
      openingHoursLib && selectedDate && spot.opening_hours
        ? evaluateOpeningHours(spot.opening_hours, selectedDate, hour24, openingHoursLib)
        : 'unknown';
    const isClosed = openingStatus === 'closed';

    return {
      ...spot,
      dayScore,
      timeScore,
      level,
      profileType,
      chipGroup,
      openingStatus,
      isClosed,
    };
  });
}

/**
 * Computes the Best time recommendation string for a hotspot on selectedDate.
 */
export function computeBestTime({
  dayScore,
  category,
  selectedDate,
  todayStr,
  realCurrentHour = new Date().getHours(),
  openingHours = null,
  openingHoursLib = null,
  isMegaEventVenue = false,
}) {
  const isToday = Boolean(selectedDate && todayStr && selectedDate === todayStr);
  const labelPrefix = isToday
    ? 'Best time today:'
    : `Best time on ${formatWeekdayShort(selectedDate)}:`;

  if (isMegaEventVenue) {
    return `${labelPrefix} peak crowds all day`;
  }

  const startHour = isToday ? Math.max(6, Math.floor(Number(realCurrentHour))) : 6;
  const endLimit = 21;

  if (startHour > endLimit) {
    return `${labelPrefix} visit tomorrow`;
  }

  const candidates = [];
  let minScore = Infinity;
  let sawClosedHour = false;
  for (let h = startHour; h <= endLimit; h++) {
    if (
      openingHoursLib &&
      openingHours &&
      selectedDate &&
      evaluateOpeningHours(openingHours, selectedDate, h, openingHoursLib) === 'closed'
    ) {
      sawClosedHour = true;
      continue;
    }
    const s = computeTimeScore(dayScore, category, h);
    if (s < minScore) minScore = s;
    candidates.push({ hour: h, score: s });
  }

  if (candidates.length === 0) {
    return `${labelPrefix} closed`;
  }

  const goodThreshold = minScore + 10;
  const goodHours = candidates.filter((c) => c.score <= goodThreshold).map((c) => c.hour);

  if (goodHours.length === candidates.length && !sawClosedHour) {
    return `${labelPrefix} any time`;
  }

  // Group into continuous runs and pick longest (earliest on tie)
  const runs = [];
  let runStart = goodHours[0];
  let runEnd = goodHours[0];

  for (let i = 1; i < goodHours.length; i++) {
    if (goodHours[i] === runEnd + 1) {
      runEnd = goodHours[i];
    } else {
      runs.push({ start: runStart, end: runEnd, len: runEnd - runStart + 1 });
      runStart = goodHours[i];
      runEnd = goodHours[i];
    }
  }
  runs.push({ start: runStart, end: runEnd, len: runEnd - runStart + 1 });

  let bestRun = runs[0];
  for (let i = 1; i < runs.length; i++) {
    if (runs[i].len > bestRun.len) {
      bestRun = runs[i];
    }
  }

  let windowText;
  if (isToday && bestRun.start === realCurrentHour) {
    windowText = `now until ${formatHour12(bestRun.end + 1)}`;
  } else if (bestRun.start === 6) {
    windowText = `before ${formatHour12(bestRun.end + 1)}`;
  } else if (bestRun.end === 21) {
    windowText = `after ${formatHour12(bestRun.start)}`;
  } else {
    windowText = `${formatHour12(bestRun.start)} – ${formatHour12(bestRun.end + 1)}`;
  }

  return `${labelPrefix} ${windowText}`;
}

/**
 * Finds the best calmer alternative for a Busy or Moderate hotspot.
 */
export function findCalmerOption(targetSpot, allTimeScoredPlaces = [], hasPopularityData = true) {
  if (!hasPopularityData) {
    return 'Calmer option: not available yet';
  }
  if (!targetSpot || targetSpot.isClosed) {
    return 'Closed at this time';
  }
  if (targetSpot.level === 'Calm') {
    return 'Already a calm choice';
  }

  const targetProfile = targetSpot.profileType || getProfileType(targetSpot.category);
  const maxAllowedScore = Number(targetSpot.timeScore) - 15;

  const candidates = [];
  for (const candidate of allTimeScoredPlaces) {
    if (!candidate || candidate.id === targetSpot.id) continue;
    if (candidate.isClosed) continue;
    if (!candidate.isListed || !candidate.isNamed) continue;

    const candProfile = candidate.profileType || getProfileType(candidate.category);
    if (candProfile !== targetProfile) continue;
    if (candidate.timeScore >= 60) continue; // must not be Busy
    if (candidate.timeScore > maxAllowedScore) continue;

    const distKm = haversineKm(targetSpot.lat, targetSpot.lng, candidate.lat, candidate.lng);
    if (!Number.isFinite(distKm) || distKm > 40) continue;

    candidates.push({ spot: candidate, distKm });
  }

  if (candidates.length === 0) {
    return 'Calmer option: none nearby';
  }

  candidates.sort((a, b) => {
    if (a.spot.timeScore !== b.spot.timeScore) {
      return a.spot.timeScore - b.spot.timeScore;
    }
    return a.distKm - b.distKm;
  });

  return `Calmer option: ${candidates[0].spot.place_name}`;
}

/**
 * Builds panel sections (Busiest top 3 + Calm top 2) from time-scored hotspots.
 */
export function buildPanelSections({
  timeScoredHotspots = [],
  activeChip,
  hasPopularityData,
  selectedDate,
  selectedTime,
  todayStr,
  currentHour = new Date().getHours(),
  openingHoursLib = null,
}) {
  if (!hasPopularityData) {
    return {
      mode: 'no_popularity',
      busiestHeading: '',
      calmHeading: '',
      busiestRows: [],
      calmRows: [],
      calmEmptyText: '',
      hideCalmSection: false,
      isGoLaterFallback: false,
    };
  }

  const selectedHour = parseHour24(selectedTime);
  const isNow = Boolean(todayStr && selectedDate === todayStr && selectedHour === currentHour);
  const suffix = isNow ? 'now' : `at ${formatHour12(selectedHour)}`;
  const busiestHeading = `Busiest ${suffix}`;
  const calmHeading = `Calm ${suffix}`;

  const groupListedNamed = (timeScoredHotspots || []).filter(
    (spot) =>
      (activeChip === ALL_FILTER || spot.chipGroup === activeChip) &&
      Boolean(spot.isListed) &&
      Boolean(spot.isNamed) &&
      !spot.isClosed
  );

  if (groupListedNamed.length === 0) {
    return {
      mode: 'empty_group',
      busiestHeading,
      calmHeading,
      busiestRows: [],
      calmRows: [],
      calmEmptyText: '',
      hideCalmSection: false,
      isGoLaterFallback: false,
    };
  }

  const busiestRows = [...groupListedNamed]
    .filter(
      (spot) =>
        spot.level === 'Super Packed' ||
        spot.level === 'Busy' ||
        spot.level === 'Moderate'
    )
    .sort((a, b) => {
      if (b.timeScore !== a.timeScore) return b.timeScore - a.timeScore;
      return String(a.place_name).localeCompare(String(b.place_name));
    })
    .slice(0, 3);

  const busiestEmptyText =
    busiestRows.length === 0
      ? isNow
        ? 'Nothing busy right now'
        : `Nothing busy at ${formatHour12(selectedHour)}`
      : '';

  const isLateNight = selectedHour >= 22 || selectedHour <= 4;
  if (isLateNight) {
    return {
      mode: 'ready',
      busiestHeading,
      calmHeading,
      busiestRows,
      busiestEmptyText,
      calmRows: [],
      calmEmptyText: 'Most places are closed or quiet now',
      hideCalmSection: false,
      isGoLaterFallback: false,
    };
  }

  const busiestIds = new Set(busiestRows.map((s) => s.id));
  const calmRows = groupListedNamed
    .filter((spot) => spot.level === 'Calm' && !busiestIds.has(spot.id))
    .sort((a, b) => {
      const popDiff = Number(b.popularity || 0) - Number(a.popularity || 0);
      if (popDiff !== 0) return popDiff;
      return String(a.place_name).localeCompare(String(b.place_name));
    })
    .slice(0, 2);

  if (calmRows.length > 0) {
    return {
      mode: 'ready',
      busiestHeading,
      calmHeading,
      busiestRows,
      busiestEmptyText,
      calmRows,
      calmEmptyText: '',
      hideCalmSection: false,
      isGoLaterFallback: false,
    };
  }

  // Nothing is truly calm: replace with "Go later" showing up to 3 well-known places
  // with their next calmer window using the existing Best time logic; hide if none has one.
  const goLaterRows = [...groupListedNamed]
    .sort((a, b) => {
      const popDiff = Number(b.popularity || 0) - Number(a.popularity || 0);
      if (popDiff !== 0) return popDiff;
      if (b.timeScore !== a.timeScore) return b.timeScore - a.timeScore;
      return String(a.place_name).localeCompare(String(b.place_name));
    })
    .map((spot) => ({
      ...spot,
      nextCalmerTime: getNextCalmerWindow(spot, selectedDate, selectedHour, openingHoursLib),
    }))
    .filter((spot) => Boolean(spot.nextCalmerTime))
    .slice(0, 3);

  if (goLaterRows.length > 0) {
    return {
      mode: 'ready',
      busiestHeading,
      calmHeading: 'Go later',
      busiestRows,
      busiestEmptyText,
      calmRows: goLaterRows,
      calmEmptyText: '',
      hideCalmSection: false,
      isGoLaterFallback: true,
    };
  }

  return {
    mode: 'ready',
    busiestHeading,
    calmHeading: '',
    busiestRows,
    busiestEmptyText,
    calmRows: [],
    calmEmptyText: '',
    hideCalmSection: true,
    isGoLaterFallback: false,
  };
}

/**
 * Selects up to maxCount best-known places in a category for heatmap glow rendering,
 * always including Super Packed venues and an optional selectedId.
 * Other crowd hubs are prioritized in ranked order up to maxCount.
 */
export function selectHeatmapGlowPlaces(
  spots = [],
  maxCount = MAX_GLOW_PLACES_PER_CATEGORY,
  options = {}
) {
  const limit = Math.max(0, Math.floor(Number(maxCount) || 0));
  if (!Array.isArray(spots) || spots.length === 0) return [];

  const valid = spots.filter(
    (spot) =>
      spot &&
      !spot.isClosed &&
      Number.isFinite(Number(spot.lat)) &&
      Number.isFinite(Number(spot.lng))
  );
  if (valid.length === 0) return [];

  const getKey = (spot) => String(spot.id ?? spot.place_name ?? '');
  const selectedId =
    options?.selectedId != null && options.selectedId !== ''
      ? String(options.selectedId)
      : null;

  const isLandmark = (spot) => {
    const srcType = String(spot.sourceType || spot.type || '').trim().toLowerCase();
    return LANDMARK_SOURCE_TYPES.has(srcType);
  };

  const ranked = [...valid].sort((a, b) => {
    const listedDiff = Number(Boolean(b.isListed)) - Number(Boolean(a.isListed));
    if (listedDiff !== 0) return listedDiff;
    const popDiff = Number(b.popularity || 0) - Number(a.popularity || 0);
    if (popDiff !== 0) return popDiff;
    const namedDiff = Number(Boolean(b.isNamed)) - Number(Boolean(a.isNamed));
    if (namedDiff !== 0) return namedDiff;
    const landmarkDiff = Number(isLandmark(b)) - Number(isLandmark(a));
    if (landmarkDiff !== 0) return landmarkDiff;
    const scoreDiff =
      Number(b.timeScore ?? b.crowd_score ?? 0) - Number(a.timeScore ?? a.crowd_score ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return String(a.place_name || '').localeCompare(String(b.place_name || ''));
  });

  const picked = [];
  const pickedKeys = new Set();

  // Always include Super Packed mega-event venues
  for (const spot of ranked) {
    if (spot.level !== 'Super Packed') continue;
    const key = getKey(spot);
    if (pickedKeys.has(key)) continue;
    pickedKeys.add(key);
    picked.push(spot);
  }

  // Add other crowd hubs in ranked order only while under the limit
  for (const spot of ranked) {
    if (picked.length >= limit) break;
    if (!isCrowdHub(spot)) continue;
    const key = getKey(spot);
    if (pickedKeys.has(key)) continue;
    pickedKeys.add(key);
    picked.push(spot);
  }

  // Fill remaining slots up to limit with best-known places
  for (const spot of ranked) {
    if (picked.length >= limit) break;
    const key = getKey(spot);
    if (pickedKeys.has(key)) continue;
    pickedKeys.add(key);
    picked.push(spot);
  }

  // Always include selected place even if outside the top limit
  if (selectedId && !pickedKeys.has(selectedId)) {
    const selectedSpot = valid.find((spot) => getKey(spot) === selectedId);
    if (selectedSpot) {
      picked.push(selectedSpot);
    }
  }

  return picked;
}
