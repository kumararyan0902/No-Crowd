import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  buildCorsHeaders,
  isValidPublishableApiKey,
  jsonResponse,
  parseAllowedOrigins,
  parseIntEnv,
  parseKeyDict,
  readJsonObject,
} from '../_shared/guard.ts';
import {
  clearCooldown,
  computeCooldownMs,
  consumeDailyQuota,
  getCooldownState,
  setCooldown,
  SEVERE_NEWSDATA_COOLDOWN_MS,
  TRANSIENT_NEWSDATA_COOLDOWN_MS,
  type QuotaAdminLike,
} from '../_shared/quota.ts';

const DEFAULT_TTL_HOURS = 3;
const DEFAULT_NEWSDATA_DAILY_LIMIT = 150;
const UPSTREAM_TIMEOUT_MS = 4000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXPOSE_HEADERS = ['X-Cache', 'X-News-Fallback'] as const;

// Intentionally matches src/services/liveAlertsService.js on main verbatim
// (WMO 80..81 shadowing fix is deferred to a separate commit).
function classifyWeather(weatherCode: unknown, precipSum: unknown) {
  const code = Number(weatherCode ?? 0);
  const rain = Number(precipSum ?? 0);

  if (code >= 95 || (code >= 65 && code <= 82) || rain >= 25) {
    return {
      severity: 'severe',
      summary: 'Heavy Rain / Storm Advisory',
    };
  }
  if ((code >= 51 && code <= 64) || (code >= 80 && code <= 81) || rain >= 5) {
    return {
      severity: 'moderate',
      summary: 'Light Rain / Wet Roads',
    };
  }
  if (code >= 45 && code <= 48) {
    return {
      severity: 'moderate',
      summary: 'Fog / Reduced Visibility',
    };
  }
  if (code >= 1 && code <= 3) {
    return {
      severity: 'normal',
      summary: 'Partly Cloudy • Clear Roads',
    };
  }
  return {
    severity: 'normal',
    summary: 'Clear Weather',
  };
}

const HOURLY_CACHE_TTL_MS = 30 * 60 * 1000;
const HOURLY_CACHE_MAX_ENTRIES = 200;

interface HourlyWeather {
  timezone: 'Asia/Kolkata';
  time: string[];
  precipitation: Array<number | null>;
  temperature_2m: Array<number | null>;
}

const hourlyWeatherCache = new Map<string, { expiresAt: number; data: HourlyWeather | null }>();

function getCachedHourlyWeather(districtId: string): HourlyWeather | null | undefined {
  const entry = hourlyWeatherCache.get(districtId);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    hourlyWeatherCache.delete(districtId);
    return undefined;
  }
  return entry.data;
}

function setCachedHourlyWeather(districtId: string, data: HourlyWeather | null) {
  if (hourlyWeatherCache.size >= HOURLY_CACHE_MAX_ENTRIES) {
    hourlyWeatherCache.clear();
  }
  hourlyWeatherCache.set(districtId, {
    expiresAt: Date.now() + HOURLY_CACHE_TTL_MS,
    data,
  });
}

function normalizeHourlyWeather(rawHourly: unknown): HourlyWeather | null {
  if (!rawHourly || typeof rawHourly !== 'object' || Array.isArray(rawHourly)) return null;
  const h = rawHourly as Record<string, unknown>;
  if (!Array.isArray(h.time) || !Array.isArray(h.precipitation)) return null;
  const len = h.time.length;
  if (len === 0 || h.precipitation.length !== len) return null;

  const time: string[] = [];
  const precipitation: Array<number | null> = [];
  const temperature_2m: Array<number | null> = [];
  const rawTemps = Array.isArray(h.temperature_2m) && h.temperature_2m.length === len
    ? h.temperature_2m
    : null;

  for (let i = 0; i < len; i++) {
    const t = typeof h.time[i] === 'string' ? h.time[i].trim() : '';
    if (!t) return null;
    time.push(t);
    const pVal = Number(h.precipitation[i]);
    precipitation.push(
      h.precipitation[i] !== null && h.precipitation[i] !== undefined && Number.isFinite(pVal) && pVal >= 0
        ? pVal
        : null
    );
    if (rawTemps) {
      const tempVal = Number(rawTemps[i]);
      temperature_2m.push(
        rawTemps[i] !== null && rawTemps[i] !== undefined && Number.isFinite(tempVal)
          ? tempVal
          : null
      );
    } else {
      temperature_2m.push(null);
    }
  }

  return { timezone: 'Asia/Kolkata', time, precipitation, temperature_2m };
}

interface WeatherResult {
  ok: boolean;
  severity: string;
  summary: string;
  hourly_weather: HourlyWeather | null;
}

async function fetchOpenMeteo(lat: unknown, lng: unknown): Promise<WeatherResult> {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
    return { ok: false, severity: 'normal', summary: 'Clear Weather', hourly_weather: null };
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      latNum
    )}&longitude=${encodeURIComponent(
      lngNum
    )}&current=weather_code,precipitation,temperature_2m&daily=weather_code,precipitation_sum&hourly=precipitation,temperature_2m&timezone=Asia%2FKolkata&forecast_days=7`;

    const res = await fetch(url, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
    if (!res.ok) {
      console.warn(`live-alerts: Open-Meteo returned ${res.status}`);
      return { ok: false, severity: 'normal', summary: 'Clear Weather', hourly_weather: null };
    }
    const data = await res.json();

    const code = data?.current?.weather_code ?? data?.daily?.weather_code?.[0] ?? 0;
    const precip = data?.daily?.precipitation_sum?.[0] ?? data?.current?.precipitation ?? 0;
    const hourly_weather = normalizeHourlyWeather(data?.hourly);
    return { ok: true, ...classifyWeather(code, precip), hourly_weather };
  } catch (err) {
    console.warn('live-alerts: Open-Meteo fallback:', err instanceof Error ? err.name : 'unknown');
    return { ok: false, severity: 'normal', summary: 'Clear Weather', hourly_weather: null };
  }
}

interface NewsHeadline {
  title: string;
  link: string;
  source: string;
  pubDate: string;
}

interface NewsResult {
  ok: boolean;
  headlines: NewsHeadline[];
  status: number | null;
  retryAfter: string | null;
  skipped: boolean;
}

async function fetchLocalNews(
  admin: QuotaAdminLike,
  districtId: string,
  districtName: unknown,
  dailyLimit: number
): Promise<NewsResult> {
  const apiKey = Deno.env.get('NEWSDATA_API_KEY')?.trim() || '';
  const name = typeof districtName === 'string' ? districtName.trim() : '';

  if (!apiKey) {
    console.warn('live-alerts: NEWSDATA_API_KEY is not configured');
    return { ok: false, headlines: [], status: null, retryAfter: null, skipped: true };
  }
  if (!name) {
    return { ok: false, headlines: [], status: null, retryAfter: null, skipped: true };
  }

  const cooldownKey = `newsdata:${districtId}`;
  const cooldown = await getCooldownState(admin, cooldownKey);
  if (cooldown.active) {
    return { ok: false, headlines: [], status: null, retryAfter: cooldown.retryAfter, skipped: true };
  }

  const allowed = await consumeDailyQuota(admin, 'newsdata', dailyLimit, 1);
  if (!allowed) {
    console.warn('live-alerts: NewsData daily cap reached or unavailable');
    return { ok: false, headlines: [], status: null, retryAfter: null, skipped: true };
  }

  try {
    const query = `"${name}" (traffic OR festival OR roadblock OR protest)`;
    // Keep the API key in the X-ACCESS-KEY header instead of the URL query string.
    const url = `https://newsdata.io/api/1/news?q=${encodeURIComponent(query)}&country=in`;

    const res = await fetch(url, {
      headers: { 'X-ACCESS-KEY': apiKey },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!res.ok) {
      const retryAfter = res.headers.get('retry-after');
      const durationMs = computeCooldownMs(
        res.status,
        retryAfter,
        TRANSIENT_NEWSDATA_COOLDOWN_MS,
        SEVERE_NEWSDATA_COOLDOWN_MS
      );
      await setCooldown(admin, cooldownKey, durationMs, res.status, 'newsdata_error');
      console.warn(`live-alerts: NewsData returned ${res.status}`);
      return { ok: false, headlines: [], status: res.status, retryAfter, skipped: false };
    }

    const data = await res.json();
    if (data?.status === 'error' || !Array.isArray(data?.results)) {
      await setCooldown(
        admin,
        cooldownKey,
        TRANSIENT_NEWSDATA_COOLDOWN_MS,
        res.status,
        'newsdata_bad_payload'
      );
      console.warn('live-alerts: NewsData returned unexpected payload');
      return { ok: false, headlines: [], status: res.status, retryAfter: null, skipped: false };
    }

    await clearCooldown(admin, cooldownKey);
    const headlines = data.results.slice(0, 5).map((item: Record<string, unknown>) => ({
      title: typeof item?.title === 'string' ? item.title : '',
      link: typeof item?.link === 'string' ? item.link : '',
      source: typeof item?.source_id === 'string' && item.source_id ? item.source_id : 'Local News',
      pubDate: typeof item?.pubDate === 'string' ? item.pubDate : '',
    }));

    return { ok: true, headlines, status: res.status, retryAfter: null, skipped: false };
  } catch (err) {
    await setCooldown(
      admin,
      cooldownKey,
      TRANSIENT_NEWSDATA_COOLDOWN_MS,
      null,
      'newsdata_fetch_error'
    );
    // Log only error name so a fetch error can never expose request URLs or headers.
    console.warn('live-alerts: NewsData fallback:', err instanceof Error ? err.name : 'unknown');
    return { ok: false, headlines: [], status: null, retryAfter: null, skipped: false };
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));
  const corsHeaders = buildCorsHeaders(req, allowedOrigins, EXPOSE_HEADERS);

  if (allowedOrigins.size === 0) {
    console.warn('live-alerts: ALLOWED_ORIGINS is not configured');
  }

  // Handle CORS preflight first (browsers omit apikey and body on OPTIONS).
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim() || '';
  const publishableKeys = parseKeyDict(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'));
  const secretKeys = parseKeyDict(Deno.env.get('SUPABASE_SECRET_KEYS'));
  const secretKey = typeof secretKeys['default'] === 'string' ? secretKeys['default'].trim() : '';

  if (!supabaseUrl || !secretKey || Object.keys(publishableKeys).length === 0) {
    console.error('live-alerts: missing server Supabase credentials');
    return jsonResponse({ error: 'Server configuration error' }, 500, corsHeaders);
  }

  if (!isValidPublishableApiKey(req, publishableKeys)) {
    return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
  }

  const bodyResult = await readJsonObject(req, ['district_id']);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status, corsHeaders);
  }

  const rawDistrictId = bodyResult.data.district_id;
  const districtId = typeof rawDistrictId === 'string' ? rawDistrictId.trim() : '';
  if (!UUID_REGEX.test(districtId)) {
    return jsonResponse({ error: 'Invalid district_id' }, 400, corsHeaders);
  }

  const ttlHours = parseIntEnv(Deno.env.get('LIVE_ALERTS_TTL_HOURS'), DEFAULT_TTL_HOURS, 1, 72);
  const ttlMs = ttlHours * 60 * 60 * 1000;
  const dailyLimit = parseIntEnv(
    Deno.env.get('NEWSDATA_DAILY_LIMIT'),
    DEFAULT_NEWSDATA_DAILY_LIMIT,
    0,
    10000
  );

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const quotaAdmin = admin as unknown as QuotaAdminLike;

  const { data: district, error: districtErr } = await admin
    .from('districts')
    .select('id, district_name, center_lat, center_lng')
    .eq('id', districtId)
    .maybeSingle();

  if (districtErr) {
    console.error('live-alerts: district lookup failed:', districtErr.code || 'unknown');
    return jsonResponse({ error: 'Failed to verify district' }, 500, corsHeaders);
  }
  if (!district) {
    return jsonResponse({ error: 'District not found' }, 404, corsHeaders);
  }

  const cutoffIso = new Date(Date.now() - ttlMs).toISOString();
  const { data: freshRow, error: cacheErr } = await admin
    .from('live_alerts')
    .select('*')
    .eq('district_id', district.id)
    .gt('fetched_at', cutoffIso)
    .order('fetched_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!cacheErr && freshRow) {
    let hourlyWeather = getCachedHourlyWeather(district.id);
    if (hourlyWeather === undefined) {
      const meteo = await fetchOpenMeteo(district.center_lat, district.center_lng);
      hourlyWeather = meteo.hourly_weather;
      if (meteo.ok) {
        setCachedHourlyWeather(district.id, hourlyWeather);
      }
    }
    return jsonResponse(
      { ...freshRow, hourly_weather: hourlyWeather ?? null },
      200,
      corsHeaders,
      { 'X-Cache': 'HIT' }
    );
  }
  if (cacheErr) {
    console.warn('live-alerts: cache lookup warning:', cacheErr.code || 'unknown');
  }

  const [weatherResult, newsResult, existingRes] = await Promise.all([
    fetchOpenMeteo(district.center_lat, district.center_lng),
    fetchLocalNews(quotaAdmin, district.id, district.district_name, dailyLimit),
    admin
      .from('live_alerts')
      .select('weather_severity, weather_summary, news_headlines')
      .eq('district_id', district.id)
      .maybeSingle(),
  ]);

  if (existingRes.error) {
    console.warn('live-alerts: existing row lookup warning:', existingRes.error.code || 'unknown');
  }

  const existingRow = existingRes.error ? null : existingRes.data;
  const oldHeadlines = Array.isArray(existingRow?.news_headlines)
    ? existingRow.news_headlines
    : [];

  const weather = weatherResult.ok
    ? { severity: weatherResult.severity, summary: weatherResult.summary }
    : {
        severity:
          typeof existingRow?.weather_severity === 'string' && existingRow.weather_severity
            ? existingRow.weather_severity
            : 'normal',
        summary:
          typeof existingRow?.weather_summary === 'string' && existingRow.weather_summary
            ? existingRow.weather_summary
            : 'Clear Weather',
      };

  const newsFailed = !newsResult.ok;
  const newsHeadlines = newsFailed ? oldHeadlines : newsResult.headlines;

  // Store now() cleanly (no 15-min backdating loop): api_cooldowns controls failure backoff
  // even across TTL boundaries while protecting the 150/day NewsData free-tier cap.
  const record = {
    district_id: district.id,
    fetched_at: new Date(Date.now()).toISOString(),
    weather_severity: weather.severity,
    weather_summary: weather.summary,
    news_headlines: newsHeadlines,
  };

  const { data: savedRow, error: upsertErr } = await admin
    .from('live_alerts')
    .upsert(record, { onConflict: 'district_id' })
    .select('*')
    .single();

  if (upsertErr) {
    console.error('live-alerts: upsert failed (cache will miss):', upsertErr.code || 'unknown');
  }

  const extraHeaders: Record<string, string> = {
    'X-Cache': newsResult.skipped ? 'COOLDOWN' : 'MISS',
  };
  if (newsFailed) {
    extraHeaders['X-News-Fallback'] = '1';
  }

  if (weatherResult.ok) {
    setCachedHourlyWeather(district.id, weatherResult.hourly_weather);
  }

  return jsonResponse(
    { ...(savedRow || record), hourly_weather: weatherResult.hourly_weather ?? null },
    200,
    corsHeaders,
    extraHeaders
  );
});
