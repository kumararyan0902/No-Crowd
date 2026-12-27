import { normalizeIndianState } from './holidaysLogic.ts';

export const MAX_REPORT_BODY_BYTES = 2048;
export const MAX_REPORT_DISTANCE_METERS = 500;
export const CURRENT_RULES_VERSION = 'v3';

export const ALLOWED_REPORT_FIELDS: readonly string[] = [
  'district_id',
  'place_key',
  'reported_level',
  'predicted_score',
  'predicted_level',
  'rules_version',
  'rain_mm',
  'temp_c',
  'holiday_name',
  'event_id',
  'device_id',
  'user_lat',
  'user_lng',
];

const ALLOWED_PREDICTED_LEVELS = new Set(['Calm', 'Moderate', 'Busy', 'Super Packed']);
// Append newer versions here and keep earlier ones so cached clients still work.
export const ALLOWED_RULES_VERSIONS: readonly string[] = ['v1', 'v2', 'v3'];
const ALLOWED_RULES_VERSION_SET = new Set<string>(ALLOWED_RULES_VERSIONS);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SYNTHETIC_ID_REGEX = /^(place|popularity-place|temp-spot)-\d+$/;

// Mirrors src/data/districtAliases.js (verified identical in tests/crowdReports.test.js).
export const REPORT_DISTRICT_ALIASES: Record<string, readonly string[]> = {
  bhubaneswar: ['odisha/khordha'],
  bbsr: ['odisha/khordha'],
  bangalore: ['karnataka/bengaluru-urban'],
  panjim: ['goa/north-goa'],
  guwahati: ['assam/kamrup-metropolitan'],
  bombay: ['maharashtra/mumbai-city', 'maharashtra/mumbai-suburban'],
  sonepur: ['odisha/subarnapur'],
  deogarh: ['odisha/debagarh'],
};

/**
 * Mirrors src/utils/dateTimeHelpers.js slugifySegment verbatim.
 */
export function slugifySegment(value: unknown): string {
  const normalized = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:nct of|union territory of|state of|district)\s+/, '')
    .replace(/\s+district$/, '');

  return normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeAliasLookup(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DistrictDataPathCandidate {
  stateSlug: string;
  districtSlug: string;
  key: string;
}

/**
 * Resolves candidate {stateSlug}/{districtSlug} static data paths from DB state_name
 * and district_name using the app's exact slug rules and state-scoped aliases.
 */
export function resolveDistrictDataCandidates(
  stateName: unknown,
  districtName: unknown
): DistrictDataPathCandidate[] {
  const rawDistrict = String(districtName ?? '').trim();
  const rawState = String(stateName ?? '').trim();
  if (!rawDistrict || !rawState) return [];

  const canonicalState = normalizeIndianState(rawState) || rawState;
  const canonicalStateSlug = slugifySegment(canonicalState);
  const rawStateSlug = slugifySegment(rawState);
  const districtSlug = slugifySegment(rawDistrict);

  const candidates: DistrictDataPathCandidate[] = [];
  const seen = new Set<string>();
  const addCandidate = (sSlug: string, dSlug: string) => {
    if (!sSlug || !dSlug) return;
    if (!/^[a-z0-9-]+$/.test(sSlug) || !/^[a-z0-9-]+$/.test(dSlug)) return;
    const key = `${sSlug}/${dSlug}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ stateSlug: sSlug, districtSlug: dSlug, key });
  };

  addCandidate(canonicalStateSlug, districtSlug);
  if (rawStateSlug !== canonicalStateSlug) {
    addCandidate(rawStateSlug, districtSlug);
  }

  const cleanedDistrict = rawDistrict
    .replace(/\s+district$/i, '')
    .replace(/^district\s+/i, '')
    .trim();

  const aliasKeys = new Set<string>([
    normalizeAliasLookup(rawDistrict),
    normalizeAliasLookup(cleanedDistrict),
  ]);

  const allowedStates = new Set([canonicalStateSlug, rawStateSlug].filter(Boolean));
  for (const aliasKey of aliasKeys) {
    const targets = REPORT_DISTRICT_ALIASES[aliasKey];
    if (!targets) continue;
    for (const target of targets) {
      const parts = target.split('/');
      if (parts.length !== 2) continue;
      const [targetState, targetDistrict] = parts;
      if (allowedStates.has(targetState)) {
        addCandidate(targetState, targetDistrict);
      }
    }
  }

  return candidates;
}

export function formatCoordPlaceKey(lat: number, lng: number): string {
  return `${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`;
}

export function hasFiniteCoords(entry: unknown): entry is { lat: unknown; lng: unknown } {
  if (!entry || typeof entry !== 'object') return false;
  const rec = entry as Record<string, unknown>;
  if (rec.lat === null || rec.lat === undefined || rec.lat === '') return false;
  if (rec.lng === null || rec.lng === undefined || rec.lng === '') return false;
  const lat = Number(rec.lat);
  const lng = Number(rec.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function getPlaceKeyFromRecord(entry: Record<string, unknown>): string | null {
  const rawId =
    typeof entry.id === 'string' && entry.id.trim()
      ? entry.id.trim()
      : typeof entry.osm === 'string' && entry.osm.trim()
      ? entry.osm.trim()
      : '';
  if (rawId && !SYNTHETIC_ID_REGEX.test(rawId)) {
    return rawId;
  }
  if (!hasFiniteCoords(entry)) return null;
  return formatCoordPlaceKey(Number(entry.lat), Number(entry.lng));
}

export interface MatchedPlaceCoords {
  placeKey: string;
  lat: number;
  lng: number;
  source: 'places' | 'popularity';
}

/**
 * Matches place_key against deployed district places JSON first, then popularity entries
 * that carry their own valid coordinates.
 */
export function findPlaceInDistrictData(
  placeKey: string,
  places: unknown,
  popularityEntries: unknown
): MatchedPlaceCoords | null {
  const target = String(placeKey || '').trim();
  if (!target) return null;

  if (Array.isArray(places)) {
    for (const item of places) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (!hasFiniteCoords(rec)) continue;
      const key = getPlaceKeyFromRecord(rec);
      if (key === target) {
        return {
          placeKey: target,
          lat: Number(rec.lat),
          lng: Number(rec.lng),
          source: 'places',
        };
      }
    }
  }

  if (Array.isArray(popularityEntries)) {
    for (const item of popularityEntries) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (!hasFiniteCoords(rec)) continue;
      const key = getPlaceKeyFromRecord(rec);
      if (key === target) {
        return {
          placeKey: target,
          lat: Number(rec.lat),
          lng: Number(rec.lng),
          source: 'popularity',
        };
      }
    }
  }

  return null;
}

/**
 * Great-circle Haversine distance in meters between two lat/lng coordinates.
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

export function scoreToExpectedLevel(score: number): 'Calm' | 'Moderate' | 'Busy' {
  if (score >= 60) return 'Busy';
  if (score >= 35) return 'Moderate';
  return 'Calm';
}

export interface ValidatedReportPayload {
  district_id: string;
  place_key: string;
  reported_level: 0 | 1 | 2;
  predicted_score: number;
  predicted_level: 'Calm' | 'Moderate' | 'Busy' | 'Super Packed';
  rules_version: string;
  rain_mm: number | null;
  temp_c: number | null;
  holiday_name: string | null;
  event_id: string | null;
  device_id: string;
  user_lat: number;
  user_lng: number;
}

export type ValidationResult =
  | { ok: true; value: ValidatedReportPayload }
  | { ok: false; error: string };

function readNullableNumber(
  raw: unknown,
  field: string,
  min: number,
  max: number
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min || raw > max) {
    return { ok: false, error: `Invalid ${field}` };
  }
  return { ok: true, value: raw };
}

function readNullableText(
  raw: unknown,
  field: string,
  maxLen: number
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') {
    return { ok: false, error: `Invalid ${field}` };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > maxLen) {
    return { ok: false, error: `Invalid ${field}` };
  }
  return { ok: true, value: trimmed };
}

export function validateReportPayload(data: Record<string, unknown>): ValidationResult {
  const districtId = typeof data.district_id === 'string' ? data.district_id.trim() : '';
  if (!UUID_REGEX.test(districtId)) {
    return { ok: false, error: 'Invalid district_id' };
  }

  const placeKey = typeof data.place_key === 'string' ? data.place_key.trim() : '';
  if (!placeKey || placeKey.length > 200 || SYNTHETIC_ID_REGEX.test(placeKey)) {
    return { ok: false, error: 'Invalid place_key' };
  }

  const reportedLevel = data.reported_level;
  if (
    typeof reportedLevel !== 'number' ||
    !Number.isInteger(reportedLevel) ||
    reportedLevel < 0 ||
    reportedLevel > 2
  ) {
    return { ok: false, error: 'Invalid reported_level' };
  }

  const predictedScore = data.predicted_score;
  if (
    typeof predictedScore !== 'number' ||
    !Number.isFinite(predictedScore) ||
    predictedScore < 0 ||
    predictedScore > 100
  ) {
    return { ok: false, error: 'Invalid predicted_score' };
  }

  const predictedLevel =
    typeof data.predicted_level === 'string' ? data.predicted_level.trim() : '';
  if (!ALLOWED_PREDICTED_LEVELS.has(predictedLevel)) {
    return { ok: false, error: 'Invalid predicted_level' };
  }

  const rulesVersion =
    typeof data.rules_version === 'string' ? data.rules_version.trim() : '';
  if (!ALLOWED_RULES_VERSION_SET.has(rulesVersion)) {
    return { ok: false, error: 'Invalid rules_version' };
  }

  const eventResult = readNullableText(data.event_id, 'event_id', 100);
  if (!eventResult.ok) return eventResult;

  if (rulesVersion === 'v1') {
    if (predictedLevel === 'Super Packed' || scoreToExpectedLevel(predictedScore) !== predictedLevel) {
      return { ok: false, error: 'predicted_level does not match predicted_score' };
    }
  } else if (rulesVersion === 'v2' || rulesVersion === 'v3') {
    if (predictedLevel === 'Super Packed') {
      if (predictedScore !== 100 || !eventResult.value) {
        return { ok: false, error: 'Super Packed requires predicted_score 100 and event_id' };
      }
    } else if (scoreToExpectedLevel(predictedScore) !== predictedLevel) {
      return { ok: false, error: 'predicted_level does not match predicted_score' };
    }
  }

  const rainResult = readNullableNumber(data.rain_mm, 'rain_mm', 0, 1000);
  if (!rainResult.ok) return rainResult;

  const tempResult = readNullableNumber(data.temp_c, 'temp_c', -50, 70);
  if (!tempResult.ok) return tempResult;

  const holidayResult = readNullableText(data.holiday_name, 'holiday_name', 200);
  if (!holidayResult.ok) return holidayResult;

  const deviceId = typeof data.device_id === 'string' ? data.device_id.trim().toLowerCase() : '';
  if (!UUID_REGEX.test(deviceId)) {
    return { ok: false, error: 'Invalid device_id' };
  }

  const userLat = data.user_lat;
  const userLng = data.user_lng;
  if (
    typeof userLat !== 'number' ||
    !Number.isFinite(userLat) ||
    userLat < -90 ||
    userLat > 90
  ) {
    return { ok: false, error: 'Invalid user_lat' };
  }
  if (
    typeof userLng !== 'number' ||
    !Number.isFinite(userLng) ||
    userLng < -180 ||
    userLng > 180
  ) {
    return { ok: false, error: 'Invalid user_lng' };
  }

  return {
    ok: true,
    value: {
      district_id: districtId,
      place_key: placeKey,
      reported_level: reportedLevel as 0 | 1 | 2,
      predicted_score: predictedScore,
      predicted_level: predictedLevel as 'Calm' | 'Moderate' | 'Busy' | 'Super Packed',
      rules_version: rulesVersion,
      rain_mm: rainResult.value,
      temp_c: tempResult.value,
      holiday_name: holidayResult.value,
      event_id: eventResult.value,
      device_id: deviceId,
      user_lat: userLat,
      user_lng: userLng,
    },
  };
}

/**
 * Computes lowercase hex SHA-256 hash of `${salt}:${deviceId}` using Web Crypto.
 */
export async function hashDeviceId(deviceId: string, salt: string): Promise<string> {
  const normalizedId = String(deviceId || '').trim().toLowerCase();
  const data = new TextEncoder().encode(`${salt}:${normalizedId}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}
