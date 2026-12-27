export const WEATHER_GROUPS = ['Outdoor', 'Open market', 'Worship', 'Indoor', 'Transport'];

// Every visible place type in public/data mapped to a weather group.
// Unclear or hidden non-POI types return null (multiplier 1.0).
export const TYPE_TO_WEATHER_GROUP = {
  // Outdoor
  beach: 'Outdoor',
  park: 'Outdoor',
  attraction: 'Outdoor',
  garden: 'Outdoor',
  viewpoint: 'Outdoor',

  // Worship
  place_of_worship: 'Worship',
  temple: 'Worship',

  // Indoor
  museum: 'Indoor',
  mall: 'Indoor',
  cinema: 'Indoor',
  clothes: 'Indoor',
  electronics: 'Indoor',
  bakery: 'Indoor',
  confectionery: 'Indoor',

  // Open market
  market: 'Open market',
  marketplace: 'Open market',
  shopping_street: 'Open market',
  'shopping street': 'Open market',

  // Transport
  airport: 'Transport',
  station: 'Transport',
  halt: 'Transport',
  bus_station: 'Transport',
  bus_stop: 'Transport',
  highway: 'Transport',
  transit: 'Transport',
  transport: 'Transport',
  rail: 'Transport',
  bus: 'Transport',
  ferry: 'Transport',
};

// Clear, unambiguous name-based overrides only; ambiguous names keep type default (or null).
const OBVIOUS_INDOOR_ATTRACTION_RE =
  /\b(museum|planetarium|aquarium|oceanarium|art gallery|science cent(?:re|er)|science city|indoor|wax museum|mall|cinema)\b/i;
const OBVIOUS_INDOOR_MARKET_RE =
  /\b(mall|shopping cent(?:re|er)|city cent(?:re|er)|hypermarket|supermarket|mega\s?mart|galleria)\b/i;
const OBVIOUS_OUTDOOR_MUSEUM_RE =
  /\b(open[- ]air museum|outdoor museum|sculpture park|living museum|rail museum park)\b/i;
const OBVIOUS_OUTDOOR_SIGHT_RE =
  /\b(beach|park|garden|botanical|zoo|zoological|sanctuary|view\s?point|waterfall|lake|dam|hill|peak|fort|ruins|ghat|island|caves?|canyon|valley|meadow|forest|reserve|promenade|seafront)\b/i;

export const RAIN_MULTIPLIERS = {
  Outdoor: { light: 0.9, moderate: 0.7, heavy: 0.5 },
  'Open market': { light: 0.95, moderate: 0.85, heavy: 0.7 },
  Worship: { light: 1.0, moderate: 0.95, heavy: 0.85 },
  Indoor: { light: 1.0, moderate: 1.05, heavy: 1.1 },
  Transport: { light: 1.0, moderate: 1.05, heavy: 1.1 },
};

function getSpotNameForWeather(spot) {
  return String(spot?.place_name || spot?.name_en || spot?.name || '').trim();
}

function getRawTypeForWeather(spot) {
  return String(spot?.sourceType || spot?.type || spot?.category || '').trim().toLowerCase();
}

/**
 * Maps a place record to one of the 5 weather groups, or `null` when unclear/unmapped (1.0).
 */
export function getWeatherGroup(spot) {
  if (!spot || typeof spot !== 'object') return null;
  const rawType = getRawTypeForWeather(spot);
  const name = getSpotNameForWeather(spot);

  if (!rawType) return null;

  // Name-based checks for clear indoor/outdoor exceptions
  if (rawType === 'attraction' && OBVIOUS_INDOOR_ATTRACTION_RE.test(name)) {
    return 'Indoor';
  }
  if (
    (rawType === 'market' ||
      rawType === 'marketplace' ||
      rawType === 'shopping_street' ||
      rawType === 'shopping street') &&
    OBVIOUS_INDOOR_MARKET_RE.test(name)
  ) {
    return 'Indoor';
  }
  if (rawType === 'museum' && OBVIOUS_OUTDOOR_MUSEUM_RE.test(name)) {
    return 'Outdoor';
  }
  if (rawType === 'sight') {
    if (OBVIOUS_INDOOR_ATTRACTION_RE.test(name)) return 'Indoor';
    if (OBVIOUS_OUTDOOR_SIGHT_RE.test(name)) return 'Outdoor';
    return null;
  }

  return Object.prototype.hasOwnProperty.call(TYPE_TO_WEATHER_GROUP, rawType)
    ? TYPE_TO_WEATHER_GROUP[rawType]
    : null;
}

/**
 * Returns the Phase 6 rain multiplier for a weather group and hourly precipitation (mm/h).
 * Zero rain, missing/invalid rain, or unmapped group returns 1.0.
 */
export function getRainMultiplier(group, rainMm) {
  if (!group || !Object.prototype.hasOwnProperty.call(RAIN_MULTIPLIERS, group)) {
    return 1.0;
  }
  if (rainMm === null || rainMm === undefined || rainMm === '') return 1.0;
  const rain = Number(rainMm);
  if (!Number.isFinite(rain) || rain <= 0) return 1.0;

  const band = RAIN_MULTIPLIERS[group];
  if (rain < 2.5) return band.light;
  if (rain <= 7.6) return band.moderate;
  return band.heavy;
}

/**
 * Extracts `{ rain_mm, temp_c }` for an Asia/Kolkata `YYYY-MM-DD` date and `0..23` hour
 * from `liveAlerts.hourly_weather`. Returns `{ rain_mm: null, temp_c: null }` if missing,
 * malformed, or outside the forecast range.
 */
export function getHourlyWeather(liveAlerts, dateStr, hour24) {
  const empty = { rain_mm: null, temp_c: null };
  const hourly = liveAlerts?.hourly_weather;
  if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly.precipitation)) {
    return empty;
  }
  const cleanDate = String(dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return empty;
  const hourNum = Number(hour24);
  if (!Number.isFinite(hourNum) || hourNum < 0 || hourNum > 23) return empty;

  const target = `${cleanDate}T${String(Math.floor(hourNum)).padStart(2, '0')}:00`;
  const idx = hourly.time.indexOf(target);
  if (idx < 0) return empty;

  const rawRain = hourly.precipitation[idx];
  const rainNum =
    rawRain !== null && rawRain !== undefined && rawRain !== '' ? Number(rawRain) : NaN;
  const rain_mm =
    Number.isFinite(rainNum) && rainNum >= 0 && rainNum <= 1000 ? rainNum : null;

  const rawTemp = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m[idx] : null;
  const tempNum =
    rawTemp !== null && rawTemp !== undefined && rawTemp !== '' ? Number(rawTemp) : NaN;
  const temp_c =
    Number.isFinite(tempNum) && tempNum >= -50 && tempNum <= 70 ? tempNum : null;

  return { rain_mm, temp_c };
}
