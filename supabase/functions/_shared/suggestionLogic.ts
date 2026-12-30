export const MAX_SUGGESTION_BODY_BYTES = 2048;

export const ALLOWED_SUGGESTION_FIELDS: readonly string[] = [
  'district_id',
  'type',
  'title',
  'category',
  'place_ref',
  'lat',
  'lng',
  'details',
  'duration',
];

export const SUGGESTION_TYPES: readonly string[] = [
  'missing_place',
  'wrong_info',
  'sudden_event',
];

export const MISSING_PLACE_CATEGORIES: readonly string[] = [
  'Sights',
  'Markets',
  'Travel',
];

export const WRONG_INFO_CATEGORIES: readonly string[] = [
  'Name',
  'Location',
  'Category',
  'Hours',
  'Closed',
  'Other',
];

export const EVENT_DURATIONS: readonly string[] = ['today', '3_days', '1_week'];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const URL_SCHEME_REGEX = /(?:https?:\/\/|ftp:\/\/|\bwww\.)/i;
const DOMAIN_LINK_REGEX =
  /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|org|net|in|io|co|xyz|info|me|ly|gg|app|dev|site|online|gov|edu|uk|us|biz|shop|link)\b/i;
const HTML_REGEX = /(?:<\/?[a-z!][^>]*>|[<>])/i;
const REPEAT_CHAR_REGEX = /(.)\1{10,}/u;

export function hasDisallowedText(text: string): string | null {
  if (!text) return null;
  if (URL_SCHEME_REGEX.test(text) || DOMAIN_LINK_REGEX.test(text)) {
    return 'Links are not allowed.';
  }
  if (HTML_REGEX.test(text)) {
    return 'HTML or angle brackets are not allowed.';
  }
  if (REPEAT_CHAR_REGEX.test(text)) {
    return 'Please avoid repeating the same character more than 10 times.';
  }
  return null;
}

export function normalizeSuggestionTitle(value: string): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function isPointInsideBbox(
  lat: number,
  lng: number,
  bbox: readonly number[] | null | undefined
): boolean {
  if (!Array.isArray(bbox) || bbox.length !== 4) return false;
  const [south, west, north, east] = bbox.map(Number);
  if (
    !Number.isFinite(south) ||
    !Number.isFinite(west) ||
    !Number.isFinite(north) ||
    !Number.isFinite(east)
  ) {
    return false;
  }
  return lat >= south && lat <= north && lng >= west && lng <= east;
}

/**
 * Computes event expiry ISO timestamp:
 * - today: end of today in Asia/Kolkata (23:59:59.999+05:30)
 * - 3_days: now + 3 days
 * - 1_week: now + 7 days
 */
export function computeEventExpiryIso(
  duration: string,
  now: Date = new Date()
): string | null {
  if (duration === '3_days') {
    return new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (duration === '1_week') {
    return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (duration === 'today') {
    // Shift UTC ms by +05:30 to read the IST calendar date cleanly without locale quirks.
    const istOffsetMs = 330 * 60 * 1000;
    const istDate = new Date(now.getTime() + istOffsetMs);
    const y = istDate.getUTCFullYear();
    const m = istDate.getUTCMonth();
    const d = istDate.getUTCDate();
    const endOfIstDayUtcMs = Date.UTC(y, m, d, 23, 59, 59, 999) - istOffsetMs;
    return new Date(endOfIstDayUtcMs).toISOString();
  }
  return null;
}

export interface ValidatedSuggestionPayload {
  district_id: string;
  type: 'missing_place' | 'wrong_info' | 'sudden_event';
  title: string;
  category: string | null;
  place_ref: string | null;
  lat: number;
  lng: number;
  details: string | null;
  duration: 'today' | '3_days' | '1_week' | null;
}

export type SuggestionValidationResult =
  | { ok: true; value: ValidatedSuggestionPayload }
  | { ok: false; error: string };

function readTrimmedString(raw: unknown): string | null {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') return null;
  return raw.trim();
}

export function validateSuggestionPayload(
  data: Record<string, unknown>
): SuggestionValidationResult {
  const districtId = readTrimmedString(data.district_id);
  if (districtId === null || !UUID_REGEX.test(districtId)) {
    return { ok: false, error: 'Invalid district_id' };
  }

  const type = readTrimmedString(data.type);
  if (type === null || !SUGGESTION_TYPES.includes(type)) {
    return { ok: false, error: 'Invalid suggestion type' };
  }

  const lat = data.lat;
  const lng = data.lng;
  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    typeof lng !== 'number' ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    return { ok: false, error: 'Valid map coordinates are required' };
  }

  const rawTitle = readTrimmedString(data.title);
  const rawCategory = readTrimmedString(data.category);
  const rawPlaceRef = readTrimmedString(data.place_ref);
  const rawDetails = readTrimmedString(data.details);
  const rawDuration = readTrimmedString(data.duration);

  if (
    rawTitle === null ||
    rawCategory === null ||
    rawPlaceRef === null ||
    rawDetails === null ||
    rawDuration === null
  ) {
    return { ok: false, error: 'Invalid text field' };
  }

  if (type === 'missing_place') {
    if (rawTitle.length < 3 || rawTitle.length > 80) {
      return { ok: false, error: 'Name must be 3 to 80 characters.' };
    }
    if (!MISSING_PLACE_CATEGORIES.includes(rawCategory)) {
      return { ok: false, error: 'Choose a category: Sights, Markets, or Travel.' };
    }
    if (rawDetails.length > 500) {
      return { ok: false, error: 'Note must be 500 characters or fewer.' };
    }
    if (rawPlaceRef) {
      return { ok: false, error: 'Unexpected place_ref for missing place.' };
    }
    if (rawDuration) {
      return { ok: false, error: 'Unexpected duration for missing place.' };
    }
    const spamErr = hasDisallowedText(rawTitle) || hasDisallowedText(rawDetails);
    if (spamErr) return { ok: false, error: spamErr };

    return {
      ok: true,
      value: {
        district_id: districtId,
        type,
        title: rawTitle,
        category: rawCategory,
        place_ref: null,
        lat,
        lng,
        details: rawDetails || null,
        duration: null,
      },
    };
  }

  if (type === 'wrong_info') {
    if (!rawPlaceRef || rawPlaceRef.length > 200) {
      return { ok: false, error: 'Choose a place.' };
    }
    if (!WRONG_INFO_CATEGORIES.includes(rawCategory)) {
      return {
        ok: false,
        error: 'Choose what is wrong: Name, Location, Category, Hours, Closed, or Other.',
      };
    }
    const effectiveTitle = rawTitle || rawPlaceRef;
    if (effectiveTitle.length < 3 || effectiveTitle.length > 200) {
      return { ok: false, error: 'Place name must be 3 to 200 characters.' };
    }
    if (rawDetails.length < 10 || rawDetails.length > 500) {
      return { ok: false, error: 'Details must be 10 to 500 characters.' };
    }
    if (rawDuration) {
      return { ok: false, error: 'Unexpected duration for wrong information.' };
    }
    const spamErr =
      hasDisallowedText(effectiveTitle) ||
      hasDisallowedText(rawPlaceRef) ||
      hasDisallowedText(rawDetails);
    if (spamErr) return { ok: false, error: spamErr };

    return {
      ok: true,
      value: {
        district_id: districtId,
        type,
        title: effectiveTitle,
        category: rawCategory,
        place_ref: rawPlaceRef,
        lat,
        lng,
        details: rawDetails,
        duration: null,
      },
    };
  }

  // sudden_event
  if (rawTitle.length < 3 || rawTitle.length > 80) {
    return { ok: false, error: 'Short title must be 3 to 80 characters.' };
  }
  const effectiveDuration = rawDuration || 'today';
  if (!EVENT_DURATIONS.includes(effectiveDuration)) {
    return { ok: false, error: 'Choose how long the event lasts.' };
  }
  if (rawDetails.length < 10 || rawDetails.length > 500) {
    return { ok: false, error: 'Details must be 10 to 500 characters.' };
  }
  if (rawCategory) {
    return { ok: false, error: 'Unexpected category for sudden event.' };
  }
  if (rawPlaceRef.length > 200) {
    return { ok: false, error: 'Invalid place reference.' };
  }
  const spamErr =
    hasDisallowedText(rawTitle) ||
    hasDisallowedText(rawPlaceRef) ||
    hasDisallowedText(rawDetails);
  if (spamErr) return { ok: false, error: spamErr };

  return {
    ok: true,
    value: {
      district_id: districtId,
      type: 'sudden_event',
      title: rawTitle,
      category: null,
      place_ref: rawPlaceRef || null,
      lat,
      lng,
      details: rawDetails,
      duration: effectiveDuration as 'today' | '3_days' | '1_week',
    },
  };
}

/**
 * Extracts client IP from standard proxy headers without logging raw IP anywhere.
 */
export function extractClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

/**
 * Computes salted lowercase hex SHA-256 hash for an IP address.
 */
export async function hashIpAddress(ip: string, salt: string): Promise<string> {
  const normalized = String(ip || 'unknown').trim().toLowerCase();
  const data = new TextEncoder().encode(`${salt}:ip:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}
