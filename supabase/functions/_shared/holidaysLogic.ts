export const MIN_HOLIDAY_YEAR = 2026;
export const MAX_HOLIDAY_YEAR = 2028;

export const ALLOWED_CATEGORIES: readonly string[] = [
  'temple',
  'beach',
  'sight',
  'market',
  'transit',
  'highway',
];

const ALLOWED_CATEGORY_SET = new Set(ALLOWED_CATEGORIES);

// Exact 36 Indian states and union territories matching public/data/index.json.
export const CANONICAL_INDIA_STATES: readonly string[] = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const CANONICAL_STATE_LOOKUP = new Map<string, string>(
  CANONICAL_INDIA_STATES.map((name) => [name.toLowerCase(), name])
);

const STATE_ALIASES: Record<string, string> = {
  orissa: 'Odisha',
  uttaranchal: 'Uttarakhand',
  pondicherry: 'Puducherry',
  'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'andaman and nicobar': 'Andaman and Nicobar Islands',
  'national capital territory of delhi': 'Delhi',
  'new delhi': 'Delhi',
};

export interface RawHoliday {
  name?: unknown;
  date?: { iso?: unknown } | null;
  type?: unknown;
  states?: unknown;
}

export interface HolidayRow {
  state_name: string;
  year: number;
  holiday_date: string;
  holiday_name: string;
  affected_districts: string[];
  affected_categories: string[];
  crowd_boost: number;
}

export function normalizeIndianState(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return null;

  const normalized = trimmed
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:nct of|union territory of|state of)\s+/i, '')
    .toLowerCase();

  if (!normalized) return null;
  const aliased = STATE_ALIASES[normalized];
  if (aliased) return aliased;

  return CANONICAL_STATE_LOOKUP.get(normalized) ?? null;
}

export function validateHolidayYear(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return null;
  if (raw < MIN_HOLIDAY_YEAR || raw > MAX_HOLIDAY_YEAR) return null;
  return raw;
}

export function filterHolidaysForState(rawHolidays: unknown, stateName: string): RawHoliday[] {
  if (!Array.isArray(rawHolidays)) return [];
  const normState = (stateName || '').toLowerCase().trim();
  const seen = new Set<string>();
  const results: RawHoliday[] = [];

  for (const entry of rawHolidays) {
    if (!entry || typeof entry !== 'object') continue;
    const h = entry as RawHoliday;
    const states = h.states;
    let matchesState = false;
    if (!states || states === 'All') {
      matchesState = true;
    } else if (Array.isArray(states)) {
      matchesState = states.some((s) => {
        const rawName =
          s && typeof s === 'object' && 'name' in s
            ? String((s as { name?: unknown }).name ?? '')
            : String(s ?? '');
        const sName = rawName.toLowerCase().trim();
        const sCanonical = normalizeIndianState(rawName)?.toLowerCase() || sName;
        return (
          !normState ||
          sCanonical === normState ||
          sName.includes(normState) ||
          normState.includes(sName)
        );
      });
    } else {
      matchesState = true;
    }

    if (!matchesState) continue;

    // Skip pure astronomical seasons (equinox/solstice) so full Jan-Dec fits in one Gemini batch.
    const types = Array.isArray(h.type) ? h.type.join(' ') : '';
    if (/season/i.test(types)) continue;

    const dateIso = String(h.date?.iso ?? '').slice(0, 10);
    const name = String(h.name ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || !name) continue;

    const dedupeKey = `${dateIso}::${name.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push(h);
  }

  return results;
}

export function deduplicateTaggedRows(rows: HolidayRow[]): HolidayRow[] {
  const seen = new Set<string>();
  const out: HolidayRow[] = [];
  for (const row of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.holiday_date) || !row.holiday_name) continue;
    const key = `${row.holiday_date}::${row.holiday_name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

export function deterministicHolidayFallback(
  holidays: RawHoliday[],
  stateName: string,
  year: number
): HolidayRow[] {
  const majorKeyword =
    /\b(diwali|deepavali|holi|dussehra|durga|puja|ratha|rath|eid|christmas|new year|sankranti|pongal|ganesh|shivaratri|navratri|janmashtami|republic|independence|onam|baisakhi|chhath)\b/i;

  const rows: HolidayRow[] = holidays
    .filter((h) => {
      const types = Array.isArray(h.type) ? h.type.join(' ') : '';
      const name = String(h.name ?? '');
      return /national|religious|local/i.test(types) || majorKeyword.test(name);
    })
    .slice(0, 45)
    .map((h) => {
      const name = String(h.name ?? 'Festival').trim().slice(0, 120);
      const categories =
        /puja|temple|rath|shivaratri|janmashtami|navratri|ganesh|eid|christmas|diwali|sankranti/i.test(
          name
        )
          ? ['temple', 'market', 'transit']
          : ['market', 'beach', 'highway'];

      return {
        state_name: stateName,
        year,
        holiday_date: String(h.date?.iso ?? '').slice(0, 10),
        holiday_name: name,
        affected_districts: ['ALL'],
        affected_categories: categories,
        crowd_boost: majorKeyword.test(name) ? 45 : 30,
      };
    });

  return deduplicateTaggedRows(rows);
}

export function buildGeminiPrompt(
  filteredHolidays: RawHoliday[],
  stateName: string,
  year: number
): string {
  const condensed = filteredHolidays.slice(0, 85).map((h) => ({
    date: String(h.date?.iso ?? '').slice(0, 10),
    name: String(h.name ?? '').trim().slice(0, 120),
    type: Array.isArray(h.type) ? h.type.join(', ') : '',
  }));

  return `
You are a crowd-prediction analyst for ${stateName}, India in ${year}.
Given this list of Calendarific holidays, select the major public, cultural, and religious festivals that drive significant outdoor crowd surges (include regional highlights like Ratha Yatra for Puri/Odisha, Ganesh Chaturthi, Durga Puja, Diwali, Makar Sankranti, etc.).
Return a strict JSON array of objects, each with:
- "holiday_date": "YYYY-MM-DD"
- "holiday_name": string
- "affected_districts": string[] (either ["ALL"] for statewide/national surges, or specific district names in ${stateName})
- "affected_categories": subset of ["temple", "beach", "sight", "market", "transit", "highway"]
- "crowd_boost": integer between 25 and 55

Holidays JSON:
${JSON.stringify(condensed)}
  `.trim();
}

export function sanitizeGeminiHolidayItems(
  parsed: unknown,
  stateName: string,
  year: number
): HolidayRow[] {
  if (!Array.isArray(parsed)) return [];
  const yearPrefix = `${year}-`;
  const mapped: HolidayRow[] = [];

  for (const entry of parsed.slice(0, 85)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const dateStr = typeof item.holiday_date === 'string' ? item.holiday_date.trim().slice(0, 10) : '';
    const nameStr = typeof item.holiday_name === 'string' ? item.holiday_name.trim().slice(0, 120) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !dateStr.startsWith(yearPrefix) || !nameStr) {
      continue;
    }

    const rawDistricts = Array.isArray(item.affected_districts) ? item.affected_districts : [];
    const districts = rawDistricts
      .filter((d): d is string => typeof d === 'string')
      .map((d) => d.trim().slice(0, 80))
      .filter((d) => d.length > 0)
      .slice(0, 40);

    const rawCategories = Array.isArray(item.affected_categories) ? item.affected_categories : [];
    const categoriesSet = new Set<string>();
    for (const c of rawCategories) {
      if (typeof c !== 'string') continue;
      const norm = c.trim().toLowerCase();
      if (ALLOWED_CATEGORY_SET.has(norm)) {
        categoriesSet.add(norm);
      }
    }

    const rawBoost = Number(item.crowd_boost);
    const crowdBoost = Number.isFinite(rawBoost)
      ? Math.max(25, Math.min(55, Math.round(rawBoost)))
      : 35;

    mapped.push({
      state_name: stateName,
      year,
      holiday_date: dateStr,
      holiday_name: nameStr,
      affected_districts: districts.length > 0 ? districts : ['ALL'],
      affected_categories:
        categoriesSet.size > 0
          ? Array.from(categoriesSet)
          : ['temple', 'sight', 'market', 'transit'],
      crowd_boost: crowdBoost,
    });
  }

  return deduplicateTaggedRows(mapped);
}
