import { normalizeSearchText } from './districtSearch.js';
import { getCrowdLevel, isCrowdHub } from './timeProfiles.js';

export const MAX_PLACE_SEARCH_RESULTS = 25;

const CATEGORY_LABELS = {
  temple: 'Temple',
  beach: 'Beach',
  sight: 'Sight',
  market: 'Market',
  transit: 'Transit',
  highway: 'Highway',
};

/**
 * Collects all distinct non-empty names associated with a place record.
 */
export function getPlaceSearchNames(spot) {
  if (!spot) return [];
  const candidates = [
    spot.place_name,
    ...(Array.isArray(spot.rawNames) ? spot.rawNames : []),
    spot.name,
    spot.name_en,
    spot.label,
  ];
  const seen = new Set();
  const names = [];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const norm = normalizeSearchText(trimmed);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    names.push(trimmed);
  }
  return names;
}

export function formatPlaceCategoryLabel(spot) {
  const key = String(spot?.category || spot?.profileType || '').trim().toLowerCase();
  return CATEGORY_LABELS[key] || spot?.chipGroup || 'Place';
}

/**
 * Searches all named places in the current district across every category
 * (including unlisted places and crowd hubs) by all their known names.
 */
export function searchPlaces(query, timeScoredHotspots = [], options = {}) {
  const limit = Number.isFinite(options.limit)
    ? Math.max(0, Math.floor(options.limit))
    : MAX_PLACE_SEARCH_RESULTS;
  if (limit === 0 || !Array.isArray(timeScoredHotspots) || timeScoredHotspots.length === 0) {
    return [];
  }

  const normQuery = normalizeSearchText(query);
  if (!normQuery) return [];

  const matches = [];
  for (const spot of timeScoredHotspots) {
    if (!spot || !spot.isNamed) continue;
    const lat = Number(spot.lat);
    const lng = Number(spot.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const names = getPlaceSearchNames(spot);
    if (names.length === 0) continue;

    let bestRank = null;
    let bestMatchedName = null;
    for (const candidate of names) {
      const normName = normalizeSearchText(candidate);
      let rank = null;
      if (normName === normQuery) {
        rank = 0;
      } else if (normName.startsWith(normQuery)) {
        rank = 1;
      } else if (normName.includes(normQuery)) {
        rank = 2;
      }
      if (rank !== null && (bestRank === null || rank < bestRank)) {
        bestRank = rank;
        bestMatchedName = candidate;
      }
    }

    if (bestRank === null) continue;

    const normDisplay = normalizeSearchText(spot.place_name);
    const matchedAltName =
      bestMatchedName && !normDisplay.includes(normQuery) && bestMatchedName !== spot.place_name
        ? bestMatchedName
        : '';

    const timeScore = Number(spot.timeScore ?? spot.crowd_score ?? 0);
    const level = spot.isClosed ? 'Closed' : spot.level || getCrowdLevel(timeScore);

    matches.push({
      spot,
      rank: bestRank,
      isListed: Boolean(spot.isListed),
      isHub: isCrowdHub(spot),
      popularity: Number(spot.popularity || 0),
      timeScore,
      categoryLabel: formatPlaceCategoryLabel(spot),
      level,
      matchedAltName,
    });
  }

  matches.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.isListed !== b.isListed) return Number(b.isListed) - Number(a.isListed);
    if (a.isHub !== b.isHub) return Number(b.isHub) - Number(a.isHub);
    if (b.popularity !== a.popularity) return b.popularity - a.popularity;
    if (b.timeScore !== a.timeScore) return b.timeScore - a.timeScore;
    return String(a.spot.place_name || '').localeCompare(String(b.spot.place_name || ''));
  });

  return matches.slice(0, limit).map(({ spot, categoryLabel, level, matchedAltName }) => ({
    key: String(spot.id ?? spot.place_name),
    spot,
    categoryLabel,
    level,
    matchedAltName,
  }));
}
