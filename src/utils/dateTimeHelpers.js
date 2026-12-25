export const MIN_CALENDAR_DATE = '2026-01-01';
export const MAX_CALENDAR_DATE = '2028-12-31';
export const MIN_VIEW_YEAR = 2026;
export const MAX_VIEW_YEAR = 2028;

export function getDistrictSlug(districtName) {
  return String(districtName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Normalizes a state, UT, or district name into a canonical ASCII URL/file slug.
 * Strips diacritics, converts '&' to 'and', and removes generic admin affixes.
 */
export function slugifySegment(value) {
  const normalized = String(value || '')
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

export function getStateDistrictKey(stateName, districtName) {
  const stateSlug = slugifySegment(stateName);
  const districtSlug = slugifySegment(districtName);
  if (!stateSlug || !districtSlug) return '';
  return `${stateSlug}/${districtSlug}`;
}

export const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * Returns local current hour formatted as 24-hour HH:00 (minutes fixed to 00).
 */
export function getCurrentHourTimeString(now = new Date()) {
  const hour = String(now.getHours()).padStart(2, '0');
  return `${hour}:00`;
}

/**
 * Parses a 24-hour HH:mm string into 12-hour { hour12, period }.
 */
export function parseTime24To12(time24) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(time24 || '').trim());
  const rawHour = match ? Number(match[1]) : 19;
  const clampedHour = Number.isFinite(rawHour)
    ? Math.max(0, Math.min(23, rawHour))
    : 19;
  const period = clampedHour >= 12 ? 'PM' : 'AM';
  const mod12 = clampedHour % 12;
  const hour12 = mod12 === 0 ? 12 : mod12;
  return { hour12, period };
}

/**
 * Converts 12-hour (1..12, 'AM' | 'PM') into zero-padded 24-hour HH:00.
 */
export function formatTime12To24(hour12, period) {
  const safeHour = ((Math.round(Number(hour12) || 12) - 1 + 12) % 12) + 1;
  let hour24 = safeHour % 12;
  if (period === 'PM') {
    hour24 += 12;
  }
  return `${String(hour24).padStart(2, '0')}:00`;
}

function parseDateParts(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) {
    return { year: 2026, month: 11, day: 12 };
  }
  return {
    year: Number(match[1]),
    month: Math.max(0, Math.min(11, Number(match[2]) - 1)),
    day: Math.max(1, Math.min(31, Number(match[3]))),
  };
}

export function formatIsoDate(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Top-bar date button readout: "{Ddd}, {D} {Mon}" for current year, or "{Ddd}, {D} {Mon} {YYYY}" otherwise.
 */
export function formatTopBarDate(dateStr, currentYear = new Date().getFullYear()) {
  const { year, month, day } = parseDateParts(dateStr);
  const dt = new Date(year, month, day);
  const ddd = WEEKDAYS_SHORT[dt.getDay()];
  const mon = SHORT_MONTHS[month] || SHORT_MONTHS[0];
  return year === currentYear ? `${ddd}, ${day} ${mon}` : `${ddd}, ${day} ${mon} ${year}`;
}

/**
 * Compact mobile top-bar date readout: "{D} {Mon}" (e.g. "25 Dec") for current year,
 * or "{D} {Mon} {YYYY}" for another year.
 */
export function formatTopBarDateShort(dateStr, currentYear = new Date().getFullYear()) {
  const { year, month, day } = parseDateParts(dateStr);
  const mon = SHORT_MONTHS[month] || SHORT_MONTHS[0];
  return year === currentYear ? `${day} ${mon}` : `${day} ${mon} ${year}`;
}

/**
 * Top-bar time button readout: "{h} {AM/PM}" (e.g. "7 PM").
 */
export function formatTopBarTime(time24) {
  const { hour12, period } = parseTime24To12(time24);
  return `${hour12} ${period}`;
}

/**
 * Desktop pill readout: "{DD} {Mon} {YYYY} • {hh}:{mm} {AM/PM}" (e.g. "12 Dec 2026 • 07:00 PM").
 */
export function formatCommandPillDateTime(dateStr, time24) {
  const { year, month, day } = parseDateParts(dateStr);
  const { hour12, period } = parseTime24To12(time24);
  const dd = String(day).padStart(2, '0');
  const mon = SHORT_MONTHS[month] || SHORT_MONTHS[0];
  const hh = String(hour12).padStart(2, '0');
  return `${dd} ${mon} ${year} • ${hh}:00 ${period}`;
}

/**
 * Mobile (<480px) pill readout: "{D} {Mon} • {h} {AM/PM}" (e.g. "12 Dec • 7 PM").
 */
export function formatCommandPillDateTimeShort(dateStr, time24) {
  const { month, day } = parseDateParts(dateStr);
  const { hour12, period } = parseTime24To12(time24);
  const mon = SHORT_MONTHS[month] || SHORT_MONTHS[0];
  return `${day} ${mon} • ${hour12} ${period}`;
}

export function isDateInCalendarRange(dateStr) {
  return dateStr >= MIN_CALENDAR_DATE && dateStr <= MAX_CALENDAR_DATE;
}

export function clampViewYearMonth(year, month) {
  if (year < MIN_VIEW_YEAR) return { year: MIN_VIEW_YEAR, month: 0 };
  if (year > MAX_VIEW_YEAR) return { year: MAX_VIEW_YEAR, month: 11 };
  return {
    year,
    month: Math.max(0, Math.min(11, month)),
  };
}

/**
 * Shared affected_districts matcher used by holiday scoring and calendar dots.
 */
export function matchesDistrict(affectedDistricts, districtName) {
  const normalizedTarget = (districtName || '').toLowerCase().trim();
  if (!normalizedTarget) {
    return false;
  }
  if (!Array.isArray(affectedDistricts) || affectedDistricts.length === 0) {
    return true;
  }
  return affectedDistricts.some((entry) => {
    const val = String(entry || '').toLowerCase().trim();
    if (!val) return false;
    return (
      val === 'all' ||
      val === normalizedTarget ||
      normalizedTarget.includes(val) ||
      val.includes(normalizedTarget)
    );
  });
}

/**
 * Builds a map of 'YYYY-MM-DD' -> max crowd_boost for cached holidays matching districtName.
 */
export function buildHolidaySeverityMap(holidays, districtName) {
  const map = new Map();
  if (!Array.isArray(holidays)) return map;

  for (const h of holidays) {
    if (!h?.holiday_date) continue;
    if (!matchesDistrict(h.affected_districts, districtName)) continue;
    const dateKey = String(h.holiday_date).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    const boost = Number(h.crowd_boost ?? 35);
    const prev = map.get(dateKey);
    if (prev === undefined || boost > prev) {
      map.set(dateKey, boost);
    }
  }
  return map;
}

/**
 * Builds a Monday-start calendar grid (35 cells when 5 rows suffice, 42 cells when 6 rows needed).
 */
export function buildCalendarCells(viewYear, viewMonth) {
  const firstOfMonth = new Date(viewYear, viewMonth, 1);
  const leadingCount = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const totalCells = leadingCount + daysInMonth > 35 ? 42 : 35;

  const cells = [];
  for (let idx = 0; idx < totalCells; idx++) {
    const dayOffset = idx - leadingCount + 1;
    const cellDate = new Date(viewYear, viewMonth, dayOffset);
    const cellYear = cellDate.getFullYear();
    const cellMonth = cellDate.getMonth();
    const cellDay = cellDate.getDate();
    const dateStr = formatIsoDate(cellYear, cellMonth, cellDay);
    cells.push({
      dateStr,
      day: cellDay,
      year: cellYear,
      month: cellMonth,
      isCurrentMonth: cellYear === viewYear && cellMonth === viewMonth,
      isDisabled: !isDateInCalendarRange(dateStr),
    });
  }
  return cells;
}
