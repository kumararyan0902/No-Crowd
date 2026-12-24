import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.0/cors';

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const NEWSDATA_RETRY_MS = 15 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 4000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RESPONSE_HEADERS: Record<string, string> = {
  ...corsHeaders,
  'Content-Type': 'application/json',
  'Access-Control-Expose-Headers': 'X-Cache, X-News-Fallback',
};

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...RESPONSE_HEADERS,
      ...extraHeaders,
    },
  });
}

function parseKeyDict(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function isValidPublishableApiKey(req: Request, publishableKeys: Record<string, string>): boolean {
  const validValues = Object.values(publishableKeys).filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );
  const provided = req.headers.get('apikey')?.trim() || '';
  if (!provided || validValues.length === 0) return false;

  let matched = false;
  for (const candidate of validValues) {
    if (timingSafeEqual(provided, candidate.trim())) {
      matched = true;
    }
  }
  return matched;
}

// Intentionally matches src/services/liveAlertsService.js verbatim (WMO 80..81 shadowing fix is a separate commit).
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

interface WeatherResult {
  ok: boolean;
  severity: string;
  summary: string;
}

async function fetchOpenMeteo(lat: unknown, lng: unknown): Promise<WeatherResult> {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
    return { ok: false, severity: 'normal', summary: 'Clear Weather' };
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      latNum
    )}&longitude=${encodeURIComponent(
      lngNum
    )}&current=weather_code,precipitation&daily=weather_code,precipitation_sum&timezone=auto`;

    const res = await fetch(url, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
    if (!res.ok) {
      console.warn(`live-alerts: Open-Meteo returned ${res.status}`);
      return { ok: false, severity: 'normal', summary: 'Clear Weather' };
    }
    const data = await res.json();

    const code = data?.current?.weather_code ?? data?.daily?.weather_code?.[0] ?? 0;
    const precip = data?.daily?.precipitation_sum?.[0] ?? data?.current?.precipitation ?? 0;
    return { ok: true, ...classifyWeather(code, precip) };
  } catch (err) {
    console.warn('live-alerts: Open-Meteo fallback:', err instanceof Error ? err.name : 'unknown');
    return { ok: false, severity: 'normal', summary: 'Clear Weather' };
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
}

async function fetchLocalNews(districtName: unknown): Promise<NewsResult> {
  const apiKey = Deno.env.get('NEWSDATA_API_KEY')?.trim() || '';
  const name = typeof districtName === 'string' ? districtName.trim() : '';

  if (!apiKey) {
    console.warn('live-alerts: NEWSDATA_API_KEY is not configured');
    return { ok: false, headlines: [] };
  }
  if (!name) {
    return { ok: false, headlines: [] };
  }

  try {
    const query = `"${name}" (traffic OR festival OR roadblock OR protest)`;
    const url = `https://newsdata.io/api/1/news?apikey=${encodeURIComponent(
      apiKey
    )}&q=${encodeURIComponent(query)}&country=in`;

    const res = await fetch(url, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
    if (!res.ok) {
      console.warn(`live-alerts: NewsData returned ${res.status}`);
      return { ok: false, headlines: [] };
    }
    const data = await res.json();

    if (data?.status === 'error' || !Array.isArray(data?.results)) {
      console.warn('live-alerts: NewsData returned unexpected payload');
      return { ok: false, headlines: [] };
    }

    const headlines = data.results.slice(0, 5).map((item: Record<string, unknown>) => ({
      title: typeof item?.title === 'string' ? item.title : '',
      link: typeof item?.link === 'string' ? item.link : '',
      source: typeof item?.source_id === 'string' && item.source_id ? item.source_id : 'Local News',
      pubDate: typeof item?.pubDate === 'string' ? item.pubDate : '',
    }));

    return { ok: true, headlines };
  } catch (err) {
    // Log only error name so a fetch error message can never expose the request URL/apikey.
    console.warn('live-alerts: NewsData fallback:', err instanceof Error ? err.name : 'unknown');
    return { ok: false, headlines: [] };
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  // Handle CORS preflight first (browsers omit apikey and body on OPTIONS).
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim() || '';
  const publishableKeys = parseKeyDict(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'));
  const secretKeys = parseKeyDict(Deno.env.get('SUPABASE_SECRET_KEYS'));
  const secretKey = typeof secretKeys['default'] === 'string' ? secretKeys['default'].trim() : '';

  if (!supabaseUrl || !secretKey || Object.keys(publishableKeys).length === 0) {
    console.error('live-alerts: missing server Supabase credentials');
    return jsonResponse({ error: 'Server configuration error' }, 500);
  }

  if (!isValidPublishableApiKey(req, publishableKeys)) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return jsonResponse({ error: 'Invalid request body' }, 400);
  }

  const rawDistrictId = (rawBody as Record<string, unknown>).district_id;
  const districtId = typeof rawDistrictId === 'string' ? rawDistrictId.trim() : '';
  if (!UUID_REGEX.test(districtId)) {
    return jsonResponse({ error: 'Invalid district_id' }, 400);
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: district, error: districtErr } = await admin
    .from('districts')
    .select('id, district_name, center_lat, center_lng')
    .eq('id', districtId)
    .maybeSingle();

  if (districtErr) {
    console.error('live-alerts: district lookup failed:', districtErr.code || 'unknown');
    return jsonResponse({ error: 'Failed to verify district' }, 500);
  }
  if (!district) {
    return jsonResponse({ error: 'District not found' }, 404);
  }

  const nowMs = Date.now();
  const cutoffIso = new Date(nowMs - THREE_HOURS_MS).toISOString();

  const { data: freshRow, error: cacheErr } = await admin
    .from('live_alerts')
    .select('*')
    .eq('district_id', district.id)
    .gt('fetched_at', cutoffIso)
    .order('fetched_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!cacheErr && freshRow) {
    return jsonResponse(freshRow, 200, { 'X-Cache': 'HIT' });
  }
  if (cacheErr) {
    console.warn('live-alerts: cache lookup warning:', cacheErr.code || 'unknown');
  }

  const [weatherResult, newsResult, existingRes] = await Promise.all([
    fetchOpenMeteo(district.center_lat, district.center_lng),
    fetchLocalNews(district.district_name),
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
  // Backdate fetched_at on NewsData failure so existing 3h TTL check retries after 15 minutes.
  const fetchedAtIso = newsFailed
    ? new Date(Date.now() - THREE_HOURS_MS + NEWSDATA_RETRY_MS).toISOString()
    : new Date(Date.now()).toISOString();

  const record = {
    district_id: district.id,
    fetched_at: fetchedAtIso,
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
    console.error('live-alerts: upsert failed:', upsertErr.code || 'unknown');
  }

  const extraHeaders: Record<string, string> = { 'X-Cache': 'MISS' };
  if (newsFailed) {
    extraHeaders['X-News-Fallback'] = '1';
  }

  return jsonResponse(savedRow || record, 200, extraHeaders);
});
