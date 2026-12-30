import { normalizeSearchText } from './districtSearch.js';

export const MIN_SEARCH_CHARS = 2;
export const MAX_SEARCH_RESULTS = 8;

// City before District when both exist for the same name/district.
const KIND_TIE_ORDER = {
  city: 0,
  district: 1,
  place: 2,
};

export function normalizeUnifiedQuery(value) {
  return normalizeSearchText(value);
}

export function getSearchTokens(normalizedQuery) {
  if (!normalizedQuery) return [];
  return normalizedQuery
    .split(/[^a-z0-9]+/i)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function getSearchBucketLetter(value) {
  const norm = normalizeUnifiedQuery(value);
  if (!norm) return 'other';
  const ch = norm[0];
  return ch >= 'a' && ch <= 'z' ? ch : 'other';
}

function matchRankForItem(normQuery, queryTokens, primaryNames, contextText) {
  let best = null;
  for (const raw of primaryNames) {
    const normName = normalizeUnifiedQuery(raw);
    if (!normName) continue;
    let rank = null;
    if (normName === normQuery) {
      rank = 0;
    } else if (normName.startsWith(normQuery)) {
      rank = 1;
    } else if (normName.includes(normQuery)) {
      rank = 2;
    }
    if (rank !== null && (best === null || rank < best)) {
      best = rank;
    }
  }
  if (best !== null) return best;

  if (queryTokens.length >= 2) {
    const haystack = normalizeUnifiedQuery(`${primaryNames.join(' ')} ${contextText}`);
    if (queryTokens.every((tok) => haystack.includes(tok))) {
      return 3;
    }
  }
  return null;
}

function formatSubtitle(item) {
  if (item.kind === 'district') {
    return `District · ${item.state}`;
  }
  if (item.kind === 'city') {
    return `City · ${item.district}, ${item.state}`;
  }
  return `Place · ${item.district}, ${item.state}`;
}

function toDistrictRow(d) {
  return {
    id: `district:${d.districtKey}`,
    kind: 'district',
    name: d.name,
    districtKey: d.districtKey,
    district: d.name,
    state: d.state,
    stateSlug: d.stateSlug,
    districtSlug: d.districtSlug,
    popularity: Number(d.popularity) || 50,
    subtitle: `District · ${d.state}`,
  };
}

function toCityRow(c) {
  return {
    id: `city:${c.districtKey}:${normalizeUnifiedQuery(c.name)}`,
    kind: 'city',
    placeType: c.kind || 'city',
    name: c.name,
    districtKey: c.districtKey,
    district: c.district,
    state: c.state,
    lat: Number(c.lat),
    lng: Number(c.lng),
    popularity: Number(c.popularity) || 35,
    subtitle: `City · ${c.district}, ${c.state}`,
  };
}

/**
 * Ranks unified search matches across districts, cities, and popular places.
 * Rules:
 * - No metro rows or metro dialogs.
 * - "delhi" lists the Delhi City row first, then every Delhi district as its own row (scrollable).
 * - Where a city and a district share a name or district match at the same rank, City comes first, District second.
 * - Otherwise exact -> starts-with -> contains -> all-tokens-match; higher popularity first; capped at 8 rows.
 */
export function rankUnifiedResults(
  rawQuery,
  indexes = {},
  { limit = MAX_SEARCH_RESULTS, minChars = MIN_SEARCH_CHARS } = {}
) {
  const normQuery = normalizeUnifiedQuery(rawQuery);
  if (normQuery.length < minChars || limit <= 0) return [];

  // Special Delhi ordering: Delhi City first, then each Delhi district as its own row.
  if (normQuery === 'delhi') {
    const delhiCity = Array.isArray(indexes.cities)
      ? indexes.cities.find(
          (c) =>
            c &&
            c.districtKey &&
            normalizeUnifiedQuery(c.name) === 'delhi' &&
            normalizeUnifiedQuery(c.state) === 'delhi'
        )
      : null;
    const delhiDistricts = (Array.isArray(indexes.districts) ? indexes.districts : [])
      .filter(
        (d) =>
          d &&
          d.districtKey &&
          normalizeUnifiedQuery(d.state) === 'delhi'
      )
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));

    if (delhiCity || delhiDistricts.length > 0) {
      const ordered = [];
      if (delhiCity) ordered.push(toCityRow(delhiCity));
      for (const d of delhiDistricts) ordered.push(toDistrictRow(d));
      return ordered;
    }
  }

  const tokens = getSearchTokens(normQuery);
  const candidates = [];
  const seen = new Set();

  const pushCandidate = (row) => {
    const rank = matchRankForItem(normQuery, tokens, row.primaryNames, row.contextText);
    if (rank === null) return;
    const dedupKey = `${row.kind}|${row.districtKey || row.name}|${normalizeUnifiedQuery(row.name)}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    candidates.push({
      ...row,
      rank,
      subtitle: formatSubtitle(row),
    });
  };

  if (Array.isArray(indexes.districts)) {
    for (const d of indexes.districts) {
      if (!d || !d.districtKey || !d.name) continue;
      pushCandidate({
        id: `district:${d.districtKey}`,
        kind: 'district',
        name: d.name,
        districtKey: d.districtKey,
        district: d.name,
        state: d.state,
        stateSlug: d.stateSlug,
        districtSlug: d.districtSlug,
        popularity: Number(d.popularity) || 50,
        primaryNames: [d.name, ...(Array.isArray(d.altNames) ? d.altNames : [])],
        contextText: d.state || '',
      });
    }
  }

  if (Array.isArray(indexes.cities)) {
    for (const c of indexes.cities) {
      if (!c || !c.districtKey || !c.name) continue;
      pushCandidate({
        id: `city:${c.districtKey}:${normalizeUnifiedQuery(c.name)}`,
        kind: 'city',
        placeType: c.kind || 'city',
        name: c.name,
        districtKey: c.districtKey,
        district: c.district,
        state: c.state,
        lat: Number(c.lat),
        lng: Number(c.lng),
        popularity: Number(c.popularity) || 35,
        primaryNames: [c.name, ...(Array.isArray(c.altNames) ? c.altNames : [])],
        contextText: `${c.district || ''} ${c.state || ''}`,
      });
    }
  }

  if (Array.isArray(indexes.places)) {
    for (const p of indexes.places) {
      if (!p || !p.districtKey || !p.name) continue;
      pushCandidate({
        id: `place:${p.districtKey}:${p.placeKey || normalizeUnifiedQuery(p.name)}`,
        kind: 'place',
        name: p.name,
        districtKey: p.districtKey,
        district: p.district,
        state: p.state,
        lat: Number(p.lat),
        lng: Number(p.lng),
        placeKey: p.placeKey || null,
        popularity: Number(p.popularity) || 1,
        primaryNames: [p.name, ...(Array.isArray(p.altNames) ? p.altNames : [])],
        contextText: `${p.district || ''} ${p.state || ''}`,
      });
    }
  }

  candidates.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;

    // Where a city and a district share the same district/name at the same rank,
    // list City first and District second regardless of popularity tie-breaking.
    const aIsCityOrDist = a.kind === 'city' || a.kind === 'district';
    const bIsCityOrDist = b.kind === 'city' || b.kind === 'district';
    if (aIsCityOrDist && bIsCityOrDist && a.kind !== b.kind) {
      const sameDistrict = a.districtKey && a.districtKey === b.districtKey;
      const sameNormName = normalizeUnifiedQuery(a.name) === normalizeUnifiedQuery(b.name);
      if (sameDistrict || sameNormName) {
        return a.kind === 'city' ? -1 : 1;
      }
      // Keep City rows before District rows when both are exact matches (rank 0).
      if (a.rank === 0) {
        return a.kind === 'city' ? -1 : 1;
      }
    }

    if (b.popularity !== a.popularity) return b.popularity - a.popularity;
    const ka = KIND_TIE_ORDER[a.kind] ?? 9;
    const kb = KIND_TIE_ORDER[b.kind] ?? 9;
    if (ka !== kb) return ka - kb;
    return String(a.name).localeCompare(String(b.name));
  });

  return candidates.slice(0, limit).map(({ primaryNames, contextText, rank, ...item }) => item);
}
