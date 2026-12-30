export const RECENT_SEARCHES_STORAGE_KEY = 'nocrowd.recentSearches.v1';
export const MAX_RECENT_SEARCHES = 5;
export const MAX_LANDING_RECENT_CHIPS = 3;

const ALLOWED_TYPES = new Set(['district', 'city', 'place', 'temp_place']);
const COMPOSITE_KEY_REGEX = /^[a-z0-9-]+\/[a-z0-9-]+$/;

function normalizeText(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function getStorage(storageOverride) {
  if (storageOverride !== undefined) return storageOverride;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

export function buildRecentSubtitle({ type, district, state }) {
  const safeDistrict = String(district || '').trim();
  const safeState = String(state || '').trim();
  const typeLabel = type === 'district' ? 'District' : type === 'city' ? 'City' : 'Place';

  if (type === 'district') {
    return safeState ? `${typeLabel} · ${safeState}` : typeLabel;
  }
  const location = [safeDistrict, safeState].filter(Boolean).join(', ');
  return location ? `${typeLabel} · ${location}` : typeLabel;
}

export function normalizeRecentEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const rawType = String(raw.type ?? raw.kind ?? '').trim().toLowerCase();
  if (!ALLOWED_TYPES.has(rawType)) return null; // Rejects 'metro' and unknown/old types

  const label = String(raw.label ?? raw.name ?? '').trim();
  if (!label) return null;

  // Identify every saved district by state AND district together ({stateSlug}/{districtSlug}).
  const rawKey = String(raw.districtKey ?? raw.districtSlug ?? '').trim().toLowerCase();
  if (!COMPOSITE_KEY_REGEX.test(rawKey)) return null; // Rejects old single-slug entries

  const district = String(raw.district || '').trim();
  const state = String(raw.state || '').trim();

  const needsCoords = rawType === 'city' || rawType === 'place' || rawType === 'temp_place';
  const hasLat = raw.lat !== null && raw.lat !== undefined && raw.lat !== '';
  const hasLng = raw.lng !== null && raw.lng !== undefined && raw.lng !== '';
  const latNum = hasLat ? Number(raw.lat) : null;
  const lngNum = hasLng ? Number(raw.lng) : null;

  if (needsCoords) {
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return null;
    if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) return null;
  }

  const placeKey =
    raw.placeKey !== null && raw.placeKey !== undefined && String(raw.placeKey).trim()
      ? String(raw.placeKey).trim()
      : null;

  return {
    type: rawType,
    label,
    districtSlug: rawKey,
    districtKey: rawKey,
    district,
    state,
    lat: latNum !== null && Number.isFinite(latNum) ? latNum : null,
    lng: lngNum !== null && Number.isFinite(lngNum) ? lngNum : null,
    placeKey,
  };
}

export function getRecentDedupKey(entry) {
  if (!entry) return '';
  if (entry.type === 'district') {
    return `district|${entry.districtKey}`;
  }
  if (entry.type === 'place' && entry.placeKey) {
    return `place|${entry.districtKey}|${entry.placeKey}`;
  }
  return `${entry.type}|${entry.districtKey}|${normalizeText(entry.label)}`;
}

export function dedupeAndCapRecents(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of items) {
    const entry = normalizeRecentEntry(raw);
    if (!entry) continue;
    const key = getRecentDedupKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
    if (out.length >= MAX_RECENT_SEARCHES) break;
  }
  return out;
}

export function loadRecentSearches(storageOverride) {
  const storage = getStorage(storageOverride);
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return dedupeAndCapRecents(parsed);
  } catch {
    return [];
  }
}

function persistRecentSearches(entries, storageOverride) {
  const storage = getStorage(storageOverride);
  if (!storage) return false;
  try {
    if (entries.length === 0) {
      storage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
    } else {
      storage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(entries));
    }
    return true;
  } catch {
    return false;
  }
}

export function saveRecentSearch(rawEntry, fallbackCurrent = [], storageOverride) {
  const normalized = normalizeRecentEntry(rawEntry);
  const baseList = (() => {
    const storage = getStorage(storageOverride);
    if (!storage) return dedupeAndCapRecents(fallbackCurrent);
    try {
      const raw = storage.getItem(RECENT_SEARCHES_STORAGE_KEY);
      if (!raw) return dedupeAndCapRecents(fallbackCurrent);
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? dedupeAndCapRecents(parsed) : [];
    } catch {
      return dedupeAndCapRecents(fallbackCurrent);
    }
  })();

  if (!normalized) return baseList;

  const dedupKey = getRecentDedupKey(normalized);
  const next = [
    normalized,
    ...baseList.filter((item) => getRecentDedupKey(item) !== dedupKey),
  ].slice(0, MAX_RECENT_SEARCHES);

  persistRecentSearches(next, storageOverride);
  return next;
}

export function removeRecentSearch(targetEntryOrKey, fallbackCurrent = [], storageOverride) {
  const targetKey =
    typeof targetEntryOrKey === 'string'
      ? targetEntryOrKey
      : getRecentDedupKey(normalizeRecentEntry(targetEntryOrKey));

  const baseList = (() => {
    const storage = getStorage(storageOverride);
    if (!storage) return dedupeAndCapRecents(fallbackCurrent);
    try {
      const raw = storage.getItem(RECENT_SEARCHES_STORAGE_KEY);
      if (!raw) return dedupeAndCapRecents(fallbackCurrent);
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? dedupeAndCapRecents(parsed) : [];
    } catch {
      return dedupeAndCapRecents(fallbackCurrent);
    }
  })();

  if (!targetKey) return baseList;
  const next = baseList.filter((item) => getRecentDedupKey(item) !== targetKey);
  persistRecentSearches(next, storageOverride);
  return next;
}

export function buildLandingRecentChips(items) {
  const list = dedupeAndCapRecents(items).slice(0, MAX_LANDING_RECENT_CHIPS);
  const labelCounts = new Map();
  const labelTypeCounts = new Map();
  for (const entry of list) {
    const norm = normalizeText(entry.label);
    labelCounts.set(norm, (labelCounts.get(norm) || 0) + 1);
    const normType = `${norm}|${entry.type}`;
    labelTypeCounts.set(normType, (labelTypeCounts.get(normType) || 0) + 1);
  }
  return list.map((entry) => {
    const norm = normalizeText(entry.label);
    const normType = `${norm}|${entry.type}`;
    const hasDuplicateName = (labelCounts.get(norm) || 0) > 1;
    const hasDuplicateNameAndType = (labelTypeCounts.get(normType) || 0) > 1;
    const typeTag = entry.type === 'district' ? 'District' : entry.type === 'city' ? 'City' : 'Place';
    const qualifier = hasDuplicateName
      ? hasDuplicateNameAndType && entry.state
        ? `${typeTag} · ${entry.state}`
        : typeTag
      : '';
    return {
      entry,
      key: getRecentDedupKey(entry),
      label: entry.label,
      qualifier,
      subtitle: buildRecentSubtitle(entry),
      removeLabel: qualifier
        ? `Remove ${entry.label} (${qualifier})`
        : `Remove ${entry.label}`,
    };
  });
}

export function recentEntryToSearchItem(rawEntry) {
  const entry = normalizeRecentEntry(rawEntry);
  if (!entry) return null;
  return {
    kind: entry.type,
    name: entry.label,
    districtKey: entry.districtKey,
    district: entry.district,
    state: entry.state,
    lat: entry.lat,
    lng: entry.lng,
    placeKey: entry.placeKey,
    subtitle: buildRecentSubtitle(entry),
  };
}
