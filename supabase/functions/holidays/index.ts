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
  buildGeminiPrompt,
  deterministicHolidayFallback,
  filterHolidaysForState,
  normalizeIndianState,
  sanitizeGeminiHolidayItems,
  validateHolidayYear,
  type HolidayRow,
  type RawHoliday,
} from '../_shared/holidaysLogic.ts';
import {
  clearCooldown,
  computeCooldownMs,
  consumeDailyQuota,
  getCooldownState,
  setCooldown,
  SEVERE_HOLIDAYS_COOLDOWN_MS,
  TRANSIENT_HOLIDAYS_COOLDOWN_MS,
  type QuotaAdminLike,
} from '../_shared/quota.ts';

const DEFAULT_GEMINI_DAILY_LIMIT = 40;
const CALENDARIFIC_TIMEOUT_MS = 6000;
const GEMINI_TIMEOUT_MS = 8000;
const EXPOSE_HEADERS = ['X-Cache', 'X-Holidays-Source'] as const;

interface FetchRawHolidaysResult {
  holidays: RawHoliday[];
  source: 'cache' | 'calendarific' | 'cooldown' | 'missing_key' | 'error';
}

async function getRawIndiaHolidays(
  admin: ReturnType<typeof createClient>,
  quotaAdmin: QuotaAdminLike,
  year: number
): Promise<FetchRawHolidaysResult> {
  const { data: cached, error: cacheErr } = await admin
    .from('calendarific_raw_cache')
    .select('payload')
    .eq('country', 'IN')
    .eq('year', year)
    .maybeSingle();

  if (!cacheErr && cached && Array.isArray(cached.payload)) {
    return { holidays: cached.payload as RawHoliday[], source: 'cache' };
  }
  if (cacheErr) {
    console.warn('holidays: raw cache lookup warning:', cacheErr.code || 'unknown');
  }

  const apiKey = Deno.env.get('CALENDARIFIC_API_KEY')?.trim() || '';
  if (!apiKey) {
    console.warn('holidays: CALENDARIFIC_API_KEY is not configured');
    return { holidays: [], source: 'missing_key' };
  }

  const cooldownKey = `calendarific:IN:${year}`;
  const cooldown = await getCooldownState(quotaAdmin, cooldownKey);
  if (cooldown.active) {
    return { holidays: [], source: 'cooldown' };
  }

  try {
    // Calendarific v2 authenticates via api_key query param; never log the URL or error message.
    const url = `https://calendarific.com/api/v2/holidays?api_key=${encodeURIComponent(
      apiKey
    )}&country=IN&year=${year}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(CALENDARIFIC_TIMEOUT_MS) });

    if (!res.ok) {
      const durationMs = computeCooldownMs(
        res.status,
        res.headers.get('retry-after'),
        TRANSIENT_HOLIDAYS_COOLDOWN_MS,
        SEVERE_HOLIDAYS_COOLDOWN_MS
      );
      await setCooldown(quotaAdmin, cooldownKey, durationMs, res.status, 'calendarific_error');
      console.warn(`holidays: Calendarific returned ${res.status}`);
      return { holidays: [], source: 'error' };
    }

    const payload = await res.json();
    const rawHolidays = payload?.response?.holidays;
    if (!Array.isArray(rawHolidays)) {
      await setCooldown(
        quotaAdmin,
        cooldownKey,
        TRANSIENT_HOLIDAYS_COOLDOWN_MS,
        res.status,
        'calendarific_bad_payload'
      );
      console.warn('holidays: Calendarific returned unexpected payload');
      return { holidays: [], source: 'error' };
    }

    const { error: upsertErr } = await admin.from('calendarific_raw_cache').upsert(
      {
        country: 'IN',
        year,
        payload: rawHolidays,
        fetched_at: new Date(Date.now()).toISOString(),
      },
      { onConflict: 'country,year' }
    );
    if (upsertErr) {
      console.error('holidays: raw cache upsert failed:', upsertErr.code || 'unknown');
    } else {
      await clearCooldown(quotaAdmin, cooldownKey);
    }

    return { holidays: rawHolidays as RawHoliday[], source: 'calendarific' };
  } catch (err) {
    await setCooldown(
      quotaAdmin,
      cooldownKey,
      TRANSIENT_HOLIDAYS_COOLDOWN_MS,
      null,
      'calendarific_fetch_error'
    );
    console.warn(
      'holidays: Calendarific fallback:',
      err instanceof Error ? err.name : 'unknown'
    );
    return { holidays: [], source: 'error' };
  }
}

interface GeminiCallResult {
  ok: boolean;
  payload: unknown;
  status: number | null;
  retryAfter: string | null;
}

async function callGeminiTagging(prompt: string, apiKey: string): Promise<GeminiCallResult> {
  const models = [
    { name: 'gemini-3.5-flash-lite', includeTemperature: false },
    { name: 'gemini-2.5-flash', includeTemperature: true },
  ];

  let lastStatus: number | null = null;
  let lastRetryAfter: string | null = null;

  for (const model of models) {
    const generationConfig: Record<string, unknown> = {
      responseMimeType: 'application/json',
    };
    if (model.includeTemperature) {
      generationConfig.temperature = 0.2;
    }

    // Pass Gemini API key via x-goog-api-key header instead of URL query string.
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model.name}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig,
        }),
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      }
    );

    if (res.ok) {
      return { ok: true, payload: await res.json(), status: res.status, retryAfter: null };
    }

    lastStatus = res.status;
    lastRetryAfter = res.headers.get('retry-after');
    console.warn(`holidays: Gemini (${model.name}) returned ${res.status}`);

    if (res.status !== 404) {
      return { ok: false, payload: null, status: lastStatus, retryAfter: lastRetryAfter };
    }
  }

  return { ok: false, payload: null, status: lastStatus, retryAfter: lastRetryAfter };
}

interface TaggingResult {
  rows: HolidayRow[];
  source: 'gemini' | 'fallback';
  cacheHeader: 'MISS' | 'COOLDOWN';
}

async function tagHolidays(
  quotaAdmin: QuotaAdminLike,
  relevant: RawHoliday[],
  state: string,
  year: number,
  geminiDailyLimit: number
): Promise<TaggingResult> {
  const fallbackRows = deterministicHolidayFallback(relevant, state, year);
  if (relevant.length === 0) {
    return { rows: [], source: 'fallback', cacheHeader: 'MISS' };
  }

  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim() || '';
  if (!apiKey) {
    console.warn('holidays: GEMINI_API_KEY is not configured');
    return { rows: fallbackRows, source: 'fallback', cacheHeader: 'COOLDOWN' };
  }

  const cooldownKey = `holidays:${state}:${year}`;
  const cooldown = await getCooldownState(quotaAdmin, cooldownKey);
  if (cooldown.active) {
    return { rows: fallbackRows, source: 'fallback', cacheHeader: 'COOLDOWN' };
  }

  const allowed = await consumeDailyQuota(quotaAdmin, 'gemini', geminiDailyLimit, 1);
  if (!allowed) {
    console.warn('holidays: Gemini daily cap reached or unavailable');
    return { rows: fallbackRows, source: 'fallback', cacheHeader: 'COOLDOWN' };
  }

  try {
    const prompt = buildGeminiPrompt(relevant, state, year);
    const geminiRes = await callGeminiTagging(prompt, apiKey);
    if (!geminiRes.ok) {
      const durationMs = computeCooldownMs(
        geminiRes.status,
        geminiRes.retryAfter,
        TRANSIENT_HOLIDAYS_COOLDOWN_MS,
        SEVERE_HOLIDAYS_COOLDOWN_MS
      );
      await setCooldown(quotaAdmin, cooldownKey, durationMs, geminiRes.status, 'gemini_error');
      return { rows: fallbackRows, source: 'fallback', cacheHeader: 'MISS' };
    }

    const rawText =
      (geminiRes.payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> })
        ?.candidates?.[0]?.content?.parts?.[0]?.text ?? '[]';
    const parsed = typeof rawText === 'string' ? JSON.parse(rawText) : [];
    const sanitized = sanitizeGeminiHolidayItems(parsed, state, year);

    if (sanitized.length === 0) {
      await setCooldown(
        quotaAdmin,
        cooldownKey,
        TRANSIENT_HOLIDAYS_COOLDOWN_MS,
        geminiRes.status,
        'gemini_empty_output'
      );
      return { rows: fallbackRows, source: 'fallback', cacheHeader: 'MISS' };
    }

    await clearCooldown(quotaAdmin, cooldownKey);
    return { rows: sanitized, source: 'gemini', cacheHeader: 'MISS' };
  } catch (err) {
    await setCooldown(
      quotaAdmin,
      cooldownKey,
      TRANSIENT_HOLIDAYS_COOLDOWN_MS,
      null,
      'gemini_fetch_error'
    );
    console.warn('holidays: Gemini fallback:', err instanceof Error ? err.name : 'unknown');
    return { rows: fallbackRows, source: 'fallback', cacheHeader: 'MISS' };
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));
  const corsHeaders = buildCorsHeaders(req, allowedOrigins, EXPOSE_HEADERS);

  if (allowedOrigins.size === 0) {
    console.warn('holidays: ALLOWED_ORIGINS is not configured');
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
    console.error('holidays: missing server Supabase credentials');
    return jsonResponse({ error: 'Server configuration error' }, 500, corsHeaders);
  }

  if (!isValidPublishableApiKey(req, publishableKeys)) {
    return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
  }

  const bodyResult = await readJsonObject(req, ['state_name', 'year']);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status, corsHeaders);
  }

  const canonicalState = normalizeIndianState(bodyResult.data.state_name);
  if (!canonicalState) {
    return jsonResponse({ error: 'Invalid state_name' }, 400, corsHeaders);
  }

  const year = validateHolidayYear(bodyResult.data.year);
  if (year === null) {
    return jsonResponse({ error: 'Invalid year' }, 400, corsHeaders);
  }

  const geminiDailyLimit = parseIntEnv(
    Deno.env.get('GEMINI_DAILY_LIMIT'),
    DEFAULT_GEMINI_DAILY_LIMIT,
    0,
    1000
  );

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const quotaAdmin = admin as unknown as QuotaAdminLike;

  // Layer 2 cache: state + year rows in public.holidays (reuses existing 19 valid entries).
  const { data: cachedRows, error: cacheErr } = await admin
    .from('holidays')
    .select('*')
    .eq('state_name', canonicalState)
    .eq('year', year);

  if (!cacheErr && Array.isArray(cachedRows) && cachedRows.length > 0) {
    return jsonResponse(cachedRows, 200, corsHeaders, {
      'X-Cache': 'HIT',
      'X-Holidays-Source': 'cache',
    });
  }
  if (cacheErr) {
    console.warn('holidays: cache lookup warning:', cacheErr.code || 'unknown');
  }

  // Layer 1 cache: raw India annual holidays from Calendarific (1 fetch per year max).
  const rawResult = await getRawIndiaHolidays(admin, quotaAdmin, year);
  if (rawResult.holidays.length === 0) {
    const cacheHeader =
      rawResult.source === 'cooldown' || rawResult.source === 'missing_key' ? 'COOLDOWN' : 'MISS';
    return jsonResponse([], 200, corsHeaders, {
      'X-Cache': cacheHeader,
      'X-Holidays-Source': rawResult.source,
    });
  }

  const relevant = filterHolidaysForState(rawResult.holidays, canonicalState);
  const tagged = await tagHolidays(quotaAdmin, relevant, canonicalState, year, geminiDailyLimit);

  // Persist only Gemini-tagged rows so fallback/cooldown results can upgrade cleanly later
  // without re-calling Calendarific (already stored in calendarific_raw_cache).
  if (tagged.source === 'gemini' && tagged.rows.length > 0) {
    const { data: inserted, error: insertErr } = await admin
      .from('holidays')
      .insert(tagged.rows)
      .select('*');

    if (!insertErr && Array.isArray(inserted) && inserted.length > 0) {
      return jsonResponse(inserted, 200, corsHeaders, {
        'X-Cache': tagged.cacheHeader,
        'X-Holidays-Source': 'gemini',
      });
    }
    if (insertErr) {
      console.error('holidays: insert failed:', insertErr.code || 'unknown');
    }
  }

  return jsonResponse(tagged.rows, 200, corsHeaders, {
    'X-Cache': tagged.cacheHeader,
    'X-Holidays-Source': tagged.source,
  });
});
