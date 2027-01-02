import { getChipGroup } from './timeProfiles.js';

const LEVEL_RANK = {
  'Super Packed': 3,
  Busy: 2,
  Moderate: 1,
  Calm: 0,
};

/**
 * Resolves a place's tab/filter group using the exact same mapping as map dots (`getChipGroup`).
 */
export function resolvePlaceGroup(spot) {
  if (!spot) return null;
  if (spot.chipGroup) return spot.chipGroup;
  if (spot.group) return spot.group;
  return getChipGroup(spot.category || spot.type) || null;
}

export function normalizePlaceQuery(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Matches a place name against a normalized query (ignoring case and extra spaces).
 */
export function matchesPlaceQuery(spot, query) {
  const normQuery = normalizePlaceQuery(query);
  if (!normQuery) return true;
  const normName = normalizePlaceQuery(spot?.place_name || spot?.name || '');
  return normName.includes(normQuery);
}

/**
 * Filters places by the selected category (All, Sights, Markets, Travel)
 * and optional search query, sorting by highest current level first, then name A to Z.
 * No limit on row count.
 */
export function buildPlacesList(timeScoredHotspots = [], activeChip = 'All', query = '') {
  const list = Array.isArray(timeScoredHotspots) ? timeScoredHotspots : [];
  const byCategory =
    !activeChip || activeChip === 'All'
      ? list
      : list.filter((p) => resolvePlaceGroup(p) === activeChip || p?.category === activeChip);
  const filtered = normalizePlaceQuery(query)
    ? byCategory.filter((p) => matchesPlaceQuery(p, query))
    : byCategory;

  return filtered.slice().sort((a, b) => {
    const rankA = LEVEL_RANK[a?.level] ?? -1;
    const rankB = LEVEL_RANK[b?.level] ?? -1;
    if (rankB !== rankA) return rankB - rankA;
    const nameA = String(a?.place_name || a?.name || '');
    const nameB = String(b?.place_name || b?.name || '');
    return nameA.localeCompare(nameB);
  });
}

/**
 * Returns search match counts across Sights, Markets, and Travel.
 */
export function countPlacesByTab(timeScoredHotspots = [], tabs = ['Sights', 'Markets', 'Travel'], query = '') {
  const counts = {};
  for (const tab of tabs) {
    counts[tab] = buildPlacesList(timeScoredHotspots, tab, query).length;
  }
  return counts;
}
