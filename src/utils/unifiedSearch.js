import { normalizeSearchText } from './districtSearch.js';

export const MIN_SEARCH_CHARS = 2;
export const MAX_SEARCH_RESULTS = 8;

const KIND_TIE_ORDER = {
  metro: 0,
  district: 1,
  city: 2,
  place: 3,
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
  if (item.kind === 'metro') {
    const count = Array.isArray(item.districts) ? item.districts.length : 0;
    return `City · ${count} ${count === 1 ? 'district' : 'districts'} · ${item.state}`;
  }
  if (item.kind === 'district') {
    return `District · ${item.state}`;
  }
  if (item.kind === 'city') {
    const typeLabel = item.placeType === 'town' ? 'City' : 'City';
    return `${typeLabel} · ${item.district}, ${item.state}`;
  }
  return `Place · ${item.district}, ${item.state}`;
}

/**
 * Ranks unified search matches across metros, districts, cities, and popular places.
 * Order: exact -> starts-with -> contains -> all-tokens-match; higher popularity first.
 * Returns at most 8 results and only activates at 2+ characters.
 */
export function rankUnifiedResults(
  rawQuery,
  indexes = {},
  { limit = MAX_SEARCH_RESULTS, minChars = MIN_SEARCH_CHARS } = {}
) {
  const normQuery = normalizeUnifiedQuery(rawQuery);
  if (normQuery.length < minChars || limit <= 0) return [];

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

  if (Array.isArray(indexes.metros)) {
    for (const m of indexes.metros) {
      if (!m || !m.name) continue;
      pushCandidate({
        id: `metro:${normalizeUnifiedQuery(m.name)}`,
        kind: 'metro',
        name: m.name,
        state: m.state || 'India',
        districts: Array.isArray(m.districts) ? m.districts : [],
        popularity: Number(m.popularity) || 95,
        primaryNames: [m.name, ...(Array.isArray(m.altNames) ? m.altNames : [])],
        contextText: m.state || '',
      });
    }
  }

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
    if (b.popularity !== a.popularity) return b.popularity - a.popularity;
    const ka = KIND_TIE_ORDER[a.kind] ?? 9;
    const kb = KIND_TIE_ORDER[b.kind] ?? 9;
    if (ka !== kb) return ka - kb;
    return String(a.name).localeCompare(String(b.name));
  });

  return candidates.slice(0, limit).map(({ primaryNames, contextText, rank, ...item }) => item);
}
