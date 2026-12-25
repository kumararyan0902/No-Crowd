export const MAX_BODY_BYTES = 1024;
export const MAX_RETRY_AFTER_MS = 24 * 60 * 60 * 1000;

export const BASE_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
};

export function parseKeyDict(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

export function parseAllowedOrigins(raw: string | undefined): Set<string> {
  const origins = new Set<string>();
  if (!raw) return origins;
  for (const part of raw.split(',')) {
    const cleaned = part.trim().replace(/\/+$/, '');
    if (!cleaned || cleaned === '*') continue;
    origins.add(cleaned);
  }
  return origins;
}

export function buildCorsHeaders(
  req: Request,
  allowedOrigins: Set<string>,
  exposeHeaders: readonly string[] = []
): Record<string, string> {
  const headers: Record<string, string> = { ...BASE_CORS_HEADERS };
  const origin = (req.headers.get('origin') || '').trim().replace(/\/+$/, '');
  if (origin && allowedOrigins.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  if (exposeHeaders.length > 0) {
    headers['Access-Control-Expose-Headers'] = exposeHeaders.join(', ');
  }
  return headers;
}

export function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  });
}

export function timingSafeEqual(a: string, b: string): boolean {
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

export function isValidPublishableApiKey(
  req: Request,
  publishableKeys: Record<string, string>
): boolean {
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

export type JsonObjectResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; error: string };

export async function readJsonObject(
  req: Request,
  allowedKeys: readonly string[],
  maxBytes = MAX_BODY_BYTES
): Promise<JsonObjectResult> {
  const contentLengthRaw = req.headers.get('content-length');
  if (contentLengthRaw !== null) {
    const contentLength = Number(contentLengthRaw);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return { ok: false, status: 413, error: 'Request body too large' };
    }
  }

  let text: string;
  try {
    text = await req.text();
  } catch {
    return { ok: false, status: 400, error: 'Invalid request body' };
  }

  if (new TextEncoder().encode(text).length > maxBytes) {
    return { ok: false, status: 413, error: 'Request body too large' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON body' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: 'Invalid request body' };
  }

  const record = parsed as Record<string, unknown>;
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      return { ok: false, status: 400, error: `Unexpected field: ${key}` };
    }
  }

  return { ok: true, data: record };
}

export function parseIntEnv(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (raw === undefined || raw === null) return fallback;
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function parseRetryAfterMs(
  headerValue: string | null,
  fallbackMs: number,
  maxMs = MAX_RETRY_AFTER_MS,
  nowMs = Date.now()
): number {
  if (!headerValue) return Math.min(fallbackMs, maxMs);
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(maxMs, Math.max(fallbackMs, seconds * 1000));
    }
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - nowMs;
    if (delta > 0) {
      return Math.min(maxMs, Math.max(fallbackMs, delta));
    }
  }
  return Math.min(fallbackMs, maxMs);
}
