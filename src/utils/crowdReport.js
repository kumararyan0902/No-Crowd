import { scoreHotspots } from './crowdScoring.js';
import { MEGA_EVENTS } from './megaEvents.js';
import { applyTimeProfile } from './timeProfiles.js';
import { getHourlyWeather } from './weatherTypes.js';

export const REPORT_RULES_VERSION = 'v3';
export const DEVICE_ID_STORAGE_KEY = 'nocrowd_device_id';

export function mapPredictedLevelToReportLevel(level) {
  if (level === 'Super Packed' || level === 'Busy') return 2;
  if (level === 'Moderate') return 1;
  return 0;
}

export const REPORT_LEVEL_OPTIONS = [
  { level: 0, label: 'Calm' },
  { level: 1, label: 'Moderate' },
  { level: 2, label: 'Busy' },
];

export const REPORT_MESSAGES = {
  saved: 'Thanks! Report saved.',
  location_denied: 'Allow location to report.',
  too_far: 'You need to be near this place to report.',
  rate_limited: 'You have already reported. Try again later.',
  error: 'Could not save. Please try again.',
};

const SYNTHETIC_ID_REGEX = /^(place|popularity-place|temp-spot)-\d+$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const kolkataFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

let memoryFallbackDeviceId = null;

/**
 * Returns the current date and hour strictly in Asia/Kolkata (IST), independent of browser TZ.
 */
export function getCurrentKolkataDateTime(now = new Date()) {
  const parts = kolkataFormatter.formatToParts(now);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const year = Number(map.year);
  const month = String(map.month || '01').padStart(2, '0');
  const day = String(map.day || '01').padStart(2, '0');
  const rawHour = Number(map.hour);
  const hour24 = Number.isFinite(rawHour) ? rawHour % 24 : 0;
  const hourStr = String(hour24).padStart(2, '0');
  return {
    dateStr: `${year}-${month}-${day}`,
    year,
    hour24,
    timeStr: `${hourStr}:00`,
  };
}

/**
 * Returns genuine stable place ID if present, otherwise `{lat},{lng}` formatted to 5 decimals.
 * Synthetic runtime IDs (`place-*`, `popularity-place-*`, `temp-spot-*`) are ignored.
 */
export function getPlaceKey(spot) {
  if (!spot || typeof spot !== 'object') return null;
  const rawId =
    typeof spot.id === 'string' && spot.id.trim()
      ? spot.id.trim()
      : typeof spot.osm === 'string' && spot.osm.trim()
      ? spot.osm.trim()
      : '';
  if (rawId && !SYNTHETIC_ID_REGEX.test(rawId)) {
    return rawId;
  }
  if (spot.lat === null || spot.lat === undefined || spot.lat === '') return null;
  if (spot.lng === null || spot.lng === undefined || spot.lng === '') return null;
  const lat = Number(spot.lat);
  const lng = Number(spot.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

/**
 * Checks whether crowd reporting should be displayed for this district and spot.
 * Hidden when Supabase is unconfigured, district ID is missing or `local-*`,
 * district lacks static bundled places (`hasRichPlaces === false`, which excludes
 * cached `hotspots` table rows, Overpass spots, and synthetic fallback spots),
 * or the spot carries synthetic/fallback markers or a `temp-spot-*` ID.
 */
export function canReportAtSpot(
  district,
  spot,
  isSupabaseConfigured = true,
  hasRichPlaces = true
) {
  if (!isSupabaseConfigured || !hasRichPlaces) return false;
  const districtId = district?.id ? String(district.id).trim() : '';
  if (!districtId || districtId.startsWith('local-')) return false;
  if (!spot || spot.isSynthetic === true || spot.isFallback === true) return false;
  const spotId = spot.id != null ? String(spot.id).trim() : '';
  if (spotId.startsWith('temp-spot-')) return false;
  return getPlaceKey(spot) !== null;
}

/**
 * Computes predicted timeScore (0-100), level (Calm/Moderate/Busy), and matching holiday
 * name for the current Asia/Kolkata date and hour, independent of the date/time picker.
 */
export function computeCurrentKolkataPrediction({
  spot,
  holidays = [],
  liveAlerts = null,
  districtName = '',
  megaEvents = MEGA_EVENTS,
  now = new Date(),
}) {
  const ist = getCurrentKolkataDateTime(now);
  const currentWeather = getHourlyWeather(liveAlerts, ist.dateStr, ist.hour24);
  const { scoredHotspots, activeHolidays } = scoreHotspots({
    hotspots: [spot],
    holidays,
    liveAlerts,
    selectedDate: ist.dateStr,
    selectedHour: ist.hour24,
    districtName,
    todayStr: ist.dateStr,
    megaEvents,
  });

  const [timeScored] = applyTimeProfile(scoredHotspots, ist.timeStr);
  const category = String(spot?.category || 'market').toLowerCase();
  const hasMegaEvent = Boolean(timeScored?.megaEvent);
  const matchedHoliday = hasMegaEvent
    ? null
    : (activeHolidays || []).find((h) => {
        const cats = Array.isArray(h?.affected_categories)
          ? h.affected_categories.map((c) => String(c).toLowerCase())
          : [];
        return cats.length === 0 || cats.includes(category);
      });

  return {
    predicted_score: Number(timeScored?.timeScore ?? 0),
    predicted_level: timeScored?.level || 'Calm',
    holiday_name: matchedHoliday?.holiday_name ? String(matchedHoliday.holiday_name) : null,
    event_id: timeScored?.event_id ?? null,
    rules_version: REPORT_RULES_VERSION,
    rain_mm: currentWeather.rain_mm,
    temp_c: currentWeather.temp_c,
    ist,
  };
}

/**
 * Builds the exact submit-report POST payload (no client slug).
 */
export function buildReportPayload({
  districtId,
  spot,
  reportedLevel,
  prediction,
  deviceId,
  userLat,
  userLng,
}) {
  const placeKey = getPlaceKey(spot);
  return {
    district_id: String(districtId || '').trim(),
    place_key: placeKey,
    reported_level: reportedLevel,
    predicted_score: prediction.predicted_score,
    predicted_level: prediction.predicted_level,
    rules_version: prediction.rules_version || REPORT_RULES_VERSION,
    rain_mm:
      typeof prediction.rain_mm === 'number' && Number.isFinite(prediction.rain_mm)
        ? prediction.rain_mm
        : null,
    temp_c:
      typeof prediction.temp_c === 'number' && Number.isFinite(prediction.temp_c)
        ? prediction.temp_c
        : null,
    holiday_name: prediction.holiday_name ?? null,
    event_id: prediction.event_id ?? null,
    device_id: deviceId,
    user_lat: userLat,
    user_lng: userLng,
  };
}

function generateUuidV4() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Returns the persistent anonymous device UUID stored under `nocrowd_device_id`.
 * Falls back to a module-scoped UUID if localStorage is unavailable.
 */
export function getOrCreateDeviceId(storage) {
  let targetStorage = storage;
  if (targetStorage === undefined) {
    try {
      targetStorage = typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      targetStorage = null;
    }
  }

  if (targetStorage) {
    try {
      const existing = targetStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing && UUID_REGEX.test(existing.trim())) {
        return existing.trim().toLowerCase();
      }
      const created = generateUuidV4().toLowerCase();
      targetStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
      return created;
    } catch {
      // Storage blocked (e.g., private browsing) -> fall back to in-memory UUID.
    }
  }

  if (!memoryFallbackDeviceId) {
    memoryFallbackDeviceId = generateUuidV4().toLowerCase();
  }
  return memoryFallbackDeviceId;
}
