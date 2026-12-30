import { DISTRICT_ALIASES, HIDDEN_DISTRICT_KEYS } from '../data/districtAliases.js';
import { getStateDistrictKey } from './dateTimeHelpers.js';

export const DEFAULT_DISTRICT_SUGGESTION_LIMIT = 12;

export function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function isHiddenEntry(key, entry) {
  if (HIDDEN_DISTRICT_KEYS.has(key)) return true;
  const normDistrict = normalizeSearchText(entry?.district);
  return (
    normDistrict.startsWith('alamkode grama panchayath') ||
    normDistrict === 'security men path way'
  );
}

/**
 * Builds searchable district entries strictly from public/data/index.json.
 */
export function buildDistrictCatalog(dataIndex) {
  const rawDistricts = dataIndex?.districts;
  if (!rawDistricts || typeof rawDistricts !== 'object') return [];

  const catalog = [];
  for (const [key, entry] of Object.entries(rawDistricts)) {
    if (!entry || !entry.district || !entry.state) continue;
    if (isHiddenEntry(key, entry)) continue;

    const district = String(entry.district).trim();
    const state = String(entry.state).trim();
    const stateSlug = String(entry.stateSlug || '').trim();
    const districtSlug = String(entry.districtSlug || '').trim();

    catalog.push({
      key,
      district,
      state,
      stateSlug,
      districtSlug,
      displayLabel: `${district}, ${state}`,
      normDistrict: normalizeSearchText(district),
      normState: normalizeSearchText(state),
    });
  }

  return catalog;
}

function getAliasMatchRanks(normQuery) {
  const ranks = new Map();
  if (!normQuery) return ranks;

  for (const [alias, keys] of Object.entries(DISTRICT_ALIASES)) {
    let rank = null;
    if (alias === normQuery) {
      rank = 0;
    } else if (alias.startsWith(normQuery)) {
      rank = 1;
    } else if (normQuery.length >= 2 && alias.includes(normQuery)) {
      rank = 2;
    }
    if (rank === null) continue;

    for (const targetKey of keys) {
      const prev = ranks.get(targetKey);
      if (prev === undefined || rank < prev) {
        ranks.set(targetKey, rank);
      }
    }
  }
  return ranks;
}

function compareMatches(a, b) {
  if (a.rank !== b.rank) return a.rank - b.rank;
  const aOdisha = a.entry.stateSlug === 'odisha' ? 0 : 1;
  const bOdisha = b.entry.stateSlug === 'odisha' ? 0 : 1;
  if (aOdisha !== bOdisha) return aOdisha - bOdisha;
  const nameCmp = a.entry.district.localeCompare(b.entry.district);
  if (nameCmp !== 0) return nameCmp;
  return a.entry.state.localeCompare(b.entry.state);
}

/**
 * Ranks districts matching query: exact -> starts with -> contains; Odisha first on ties.
 * Supports "District, State" filtering when a comma is present.
 */
export function searchDistricts(query, catalog = [], options = {}) {
  const limit = Number.isFinite(options.limit)
    ? Math.max(0, Math.floor(options.limit))
    : DEFAULT_DISTRICT_SUGGESTION_LIMIT;
  if (limit === 0 || !Array.isArray(catalog) || catalog.length === 0) return [];

  const raw = String(query || '').trim();
  if (!raw) return [];

  const commaIdx = raw.indexOf(',');
  const hasStatePart = commaIdx !== -1;
  const normDistrictQuery = normalizeSearchText(hasStatePart ? raw.slice(0, commaIdx) : raw);
  const normStateQuery = normalizeSearchText(hasStatePart ? raw.slice(commaIdx + 1) : '');
  if (!normDistrictQuery) return [];

  const aliasRanks = getAliasMatchRanks(normDistrictQuery);
  const matches = [];

  for (const entry of catalog) {
    if (hasStatePart && normStateQuery && !entry.normState.includes(normStateQuery)) {
      continue;
    }

    let rank = null;
    if (entry.normDistrict === normDistrictQuery) {
      rank = 0;
    } else if (entry.normDistrict.startsWith(normDistrictQuery)) {
      rank = 1;
    } else if (entry.normDistrict.includes(normDistrictQuery)) {
      rank = 2;
    }

    const aliasRank = aliasRanks.get(entry.key);
    if (aliasRank !== undefined && (rank === null || aliasRank < rank)) {
      rank = aliasRank;
    }

    if (rank === null) continue;
    matches.push({ entry, rank });
  }

  matches.sort(compareMatches);
  return matches.slice(0, limit).map((m) => m.entry);
}

/**
 * Returns exact-name matches when an unqualified query matches districts in 2+ states.
 * Empty array when unambiguous or when the user already specified a state.
 */
export function getMultiStateExactMatches(query, catalog = []) {
  const raw = String(query || '').trim();
  if (!raw || raw.includes(',') || !Array.isArray(catalog) || catalog.length === 0) {
    return [];
  }

  const normQuery = normalizeSearchText(raw);
  if (!normQuery) return [];

  const exact = catalog.filter((entry) => entry.normDistrict === normQuery);
  const distinctStates = new Set(exact.map((entry) => entry.stateSlug || entry.normState));
  if (distinctStates.size < 2) return [];

  return exact
    .map((entry) => ({ entry, rank: 0 }))
    .sort(compareMatches)
    .map((m) => m.entry);
}

/**
 * Resolves a single-target alias (e.g., BBSR -> odisha/khordha) for unqualified Enter submits.
 * Returns null if the user included a state, if not an alias, or if an alias maps to multiple entries.
 */
export function resolveSingleTargetAlias(query, dataIndex) {
  const raw = String(query || '').trim();
  if (!raw || raw.includes(',')) return null;

  const normQuery = normalizeSearchText(raw);
  const targets = DISTRICT_ALIASES[normQuery];
  if (!Array.isArray(targets) || targets.length !== 1) return null;

  const key = targets[0];
  if (HIDDEN_DISTRICT_KEYS.has(key)) return null;
  const entry = dataIndex?.districts?.[key];
  if (!entry || !entry.district || !entry.state) return null;
  return { key, district: entry.district, state: entry.state };
}

function cleanDistrictLookup(raw) {
  return String(raw || '')
    .replace(/\s+district$/i, '')
    .replace(/^district\s+/i, '')
    .trim();
}

/**
 * Resolves an unambiguous district entry from public/data/index.json so the map
 * can render from static files immediately without blocking on Supabase.
 */
export function findDistrictInIndex(query, stateOverride = '', dataIndex = null) {
  const districts = dataIndex?.districts;
  if (!districts || typeof districts !== 'object') return null;

  const raw = String(query || '').trim();
  if (!raw) return null;

  const commaIdx = raw.indexOf(',');
  const districtPart = cleanDistrictLookup(commaIdx !== -1 ? raw.slice(0, commaIdx) : raw);
  const statePart = String(stateOverride || (commaIdx !== -1 ? raw.slice(commaIdx + 1) : '')).trim();
  if (!districtPart) return null;

  if (statePart) {
    const key = getStateDistrictKey(statePart, districtPart);
    if (key && !HIDDEN_DISTRICT_KEYS.has(key) && districts[key]) {
      return { key, ...districts[key] };
    }
    const normDistrict = normalizeSearchText(districtPart);
    const normState = normalizeSearchText(statePart);
    for (const [k, entry] of Object.entries(districts)) {
      if (isHiddenEntry(k, entry)) continue;
      if (
        normalizeSearchText(entry.district) === normDistrict &&
        normalizeSearchText(entry.state).includes(normState)
      ) {
        return { key: k, ...entry };
      }
    }
    return null;
  }

  const aliasTarget = resolveSingleTargetAlias(districtPart, dataIndex);
  if (aliasTarget && districts[aliasTarget.key]) {
    return { key: aliasTarget.key, ...districts[aliasTarget.key] };
  }

  const normDistrict = normalizeSearchText(districtPart);
  const exact = [];
  for (const [k, entry] of Object.entries(districts)) {
    if (isHiddenEntry(k, entry)) continue;
    if (normalizeSearchText(entry.district) === normDistrict) {
      exact.push({ key: k, ...entry });
    }
  }
  return exact.length === 1 ? exact[0] : null;
}

/**
 * Builds a provisional district object from an index.json entry so static map,
 * outline, and dots display instantly while the Supabase UUID loads in the background.
 */
export function buildProvisionalDistrict(indexEntry, boundaryGeoJson = null) {
  if (!indexEntry || !indexEntry.stateSlug || !indexEntry.districtSlug) return null;
  const centroid = Array.isArray(indexEntry.centroid) ? indexEntry.centroid : null;
  const bbox = Array.isArray(indexEntry.bbox) ? indexEntry.bbox : null;
  const centerLat = centroid ? Number(centroid[0]) : bbox ? (bbox[0] + bbox[2]) / 2 : 20.5;
  const centerLng = centroid ? Number(centroid[1]) : bbox ? (bbox[1] + bbox[3]) / 2 : 78.9;
  return {
    id: `local-${indexEntry.stateSlug}--${indexEntry.districtSlug}`,
    district_name: indexEntry.district,
    state_name: indexEntry.state,
    center_lat: centerLat,
    center_lng: centerLng,
    boundary_geojson: boundaryGeoJson,
    isProvisional: true,
  };
}
