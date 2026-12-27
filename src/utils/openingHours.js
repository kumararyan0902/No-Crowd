const UNSUPPORTED_RULE_TOKEN_RE =
  /(?:^|[\s;,+\-])(PH|SH|easter|sunrise|sunset|dawn|dusk)(?:$|[\s;,+\-])/i;

const MAX_CACHE_SIZE = 500;
const parsedCache = new Map();
let cachedLibPromise = null;

const kolkataWallFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Lazy-loads the `opening_hours` library so it stays out of the initial bundle.
 * Returns `null` if loading fails so callers safely treat hours as unknown/normal.
 */
export function loadOpeningHoursLib() {
  if (!cachedLibPromise) {
    try {
      cachedLibPromise = Promise.resolve()
        .then(() => import('opening_hours'))
        .then((mod) => {
          const ctor = mod?.default || mod;
          if (typeof ctor !== 'function') {
            cachedLibPromise = null;
            return null;
          }
          return ctor;
        })
        .catch(() => {
          cachedLibPromise = null;
          return null;
        });
    } catch {
      cachedLibPromise = null;
      return Promise.resolve(null);
    }
  }
  return cachedLibPromise;
}

/**
 * Returns true if any place in the list has a non-empty `opening_hours` string.
 */
export function hasAnyOpeningHours(places) {
  if (!Array.isArray(places)) return false;
  return places.some(
    (p) => p && typeof p.opening_hours === 'string' && p.opening_hours.trim().length > 0
  );
}

/**
 * Returns true for OSM opening_hours rules that cannot be evaluated accurately offline
 * for India (public/school holidays, Easter, solar times like sunrise/sunset/dawn/dusk).
 */
export function hasUnsupportedOpeningHoursRule(rawRule) {
  if (typeof rawRule !== 'string') return false;
  const withoutComments = rawRule.replace(/"[^"]*"/g, ' ');
  return UNSUPPORTED_RULE_TOKEN_RE.test(withoutComments);
}

/**
 * Builds a local wall-clock Date holding the given IST calendar date and clock time.
 * Because `opening_hours.js` inspects local Date getters, this evaluates strictly in
 * Asia/Kolkata regardless of the user's device timezone.
 */
export function buildWallClockDate(dateStr, hour24 = 0, minute = 0) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const h = Math.max(0, Math.min(23, Math.floor(Number(hour24) || 0)));
  const min = Math.max(0, Math.min(59, Math.floor(Number(minute) || 0)));
  const dt = new Date(year, month - 1, day, h, min, 0, 0);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

/**
 * Extracts exact current Asia/Kolkata calendar date and hour/minute from an instant.
 */
export function getKolkataWallClockParts(now = new Date()) {
  const parts = kolkataWallFormatter.formatToParts(now);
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
  const rawMin = Number(map.minute);
  return {
    dateStr: `${year}-${month}-${day}`,
    hour24: Number.isFinite(rawHour) ? rawHour % 24 : 0,
    minute: Number.isFinite(rawMin) ? rawMin % 60 : 0,
  };
}

function getParsedOpeningHours(rule, OpeningHoursCtor) {
  if (!OpeningHoursCtor) return null;
  const cacheKey = rule;
  if (parsedCache.has(cacheKey)) {
    return parsedCache.get(cacheKey);
  }
  let instance = null;
  try {
    instance = new OpeningHoursCtor(rule, null, { locale: 'en' });
  } catch {
    instance = null;
  }
  if (parsedCache.size >= MAX_CACHE_SIZE) {
    parsedCache.clear();
  }
  parsedCache.set(cacheKey, instance);
  return instance;
}

/**
 * Evaluates an OSM `opening_hours` string for an Asia/Kolkata date string and hour/minute.
 * Returns `'open'`, `'closed'`, or `'unknown'`.
 */
export function evaluateOpeningHours(
  rawRule,
  dateStr,
  hour24,
  OpeningHoursCtor,
  minute = 0
) {
  if (typeof rawRule !== 'string') return 'unknown';
  const trimmed = rawRule.trim();
  if (!trimmed) return 'unknown';
  if (hasUnsupportedOpeningHoursRule(trimmed)) return 'unknown';
  if (!OpeningHoursCtor) return 'unknown';

  const wallDate = buildWallClockDate(dateStr, hour24, minute);
  if (!wallDate) return 'unknown';

  const oh = getParsedOpeningHours(trimmed, OpeningHoursCtor);
  if (!oh) return 'unknown';

  try {
    if (oh.getUnknown(wallDate)) return 'unknown';
    return oh.getState(wallDate) ? 'open' : 'closed';
  } catch {
    return 'unknown';
  }
}

/**
 * Evaluates an OSM `opening_hours` string at an exact instant interpreted in Asia/Kolkata.
 */
export function evaluateOpeningHoursAtInstant(
  rawRule,
  now = new Date(),
  OpeningHoursCtor
) {
  const ist = getKolkataWallClockParts(now);
  return evaluateOpeningHours(rawRule, ist.dateStr, ist.hour24, OpeningHoursCtor, ist.minute);
}
