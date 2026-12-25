import { MAX_RETRY_AFTER_MS, parseRetryAfterMs } from './guard.ts';

export const TRANSIENT_NEWSDATA_COOLDOWN_MS = 15 * 60 * 1000;
export const SEVERE_NEWSDATA_COOLDOWN_MS = 3 * 60 * 60 * 1000;
export const TRANSIENT_HOLIDAYS_COOLDOWN_MS = 30 * 60 * 1000;
export const SEVERE_HOLIDAYS_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export function computeCooldownMs(
  status: number | null,
  retryAfterHeader: string | null,
  transientMs: number,
  severeMs: number,
  nowMs = Date.now()
): number {
  if (status === 429 || status === 401 || status === 403) {
    return parseRetryAfterMs(retryAfterHeader, severeMs, MAX_RETRY_AFTER_MS, nowMs);
  }
  return transientMs;
}

export interface CooldownState {
  active: boolean;
  retryAfter: string | null;
  lastSource: string | null;
}

export interface DbErrorLike {
  code?: string;
}

export interface QuotaAdminLike {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        maybeSingle(): Promise<{ data: Record<string, unknown> | null; error: DbErrorLike | null }>;
      };
    };
    upsert(
      values: Record<string, unknown>,
      options: { onConflict: string }
    ): Promise<{ error: DbErrorLike | null }>;
    delete(): {
      eq(column: string, value: string): Promise<{ error: DbErrorLike | null }>;
    };
  };
  rpc(
    fn: string,
    args: Record<string, unknown>
  ): Promise<{ data: unknown; error: DbErrorLike | null }>;
}

export async function getCooldownState(
  admin: QuotaAdminLike,
  cacheKey: string,
  nowMs = Date.now()
): Promise<CooldownState> {
  const { data, error } = await admin
    .from('api_cooldowns')
    .select('retry_after, last_source')
    .eq('cache_key', cacheKey)
    .maybeSingle();

  if (error) {
    console.warn('cooldown lookup warning:', error.code || 'unknown');
    return { active: false, retryAfter: null, lastSource: null };
  }
  if (!data || typeof data.retry_after !== 'string') {
    return { active: false, retryAfter: null, lastSource: null };
  }

  const retryAfterMs = Date.parse(data.retry_after);
  if (!Number.isFinite(retryAfterMs) || retryAfterMs <= nowMs) {
    return { active: false, retryAfter: null, lastSource: null };
  }

  return {
    active: true,
    retryAfter: data.retry_after,
    lastSource: typeof data.last_source === 'string' ? data.last_source : null,
  };
}

export async function setCooldown(
  admin: QuotaAdminLike,
  cacheKey: string,
  durationMs: number,
  lastStatus: number | null,
  lastSource: string,
  nowMs = Date.now()
): Promise<void> {
  const clampedMs = Math.max(1000, Math.min(MAX_RETRY_AFTER_MS, durationMs));
  const { error } = await admin.from('api_cooldowns').upsert(
    {
      cache_key: cacheKey,
      retry_after: new Date(nowMs + clampedMs).toISOString(),
      last_status: lastStatus,
      last_source: lastSource,
      updated_at: new Date(nowMs).toISOString(),
    },
    { onConflict: 'cache_key' }
  );

  if (error) {
    console.error('cooldown upsert failed:', error.code || 'unknown');
  }
}

export async function clearCooldown(admin: QuotaAdminLike, cacheKey: string): Promise<void> {
  const { error } = await admin.from('api_cooldowns').delete().eq('cache_key', cacheKey);
  if (error) {
    console.warn('cooldown clear warning:', error.code || 'unknown');
  }
}

export async function consumeDailyQuota(
  admin: QuotaAdminLike,
  provider: string,
  dailyLimit: number,
  cost = 1
): Promise<boolean> {
  // Honoring 0 as an instant kill switch without hitting Postgres.
  if (dailyLimit <= 0 || cost <= 0) {
    return false;
  }

  const { data, error } = await admin.rpc('consume_api_quota', {
    p_provider: provider,
    p_daily_limit: dailyLimit,
    p_cost: cost,
  });

  if (error) {
    // Fail closed so a broken quota RPC can never allow unbounded upstream spend.
    console.error('quota rpc failed:', error.code || 'unknown');
    return false;
  }

  return data === true;
}
