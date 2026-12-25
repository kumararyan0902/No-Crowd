import { supabase } from './supabaseClient';

const LIVE_ALERTS_FUNCTION = 'live-alerts';
const LIVE_ALERTS_TIMEOUT_MS = 8000;

/**
 * Step 4: Live alerts via Supabase Edge Function (`live-alerts`).
 * Sends only `district_id`; returns `null` for local/unconfigured districts or any failure.
 */
export async function getLiveAlerts(district) {
  const districtId = district?.id;
  if (!supabase || !districtId || String(districtId).startsWith('local-')) {
    return null;
  }

  try {
    const { data, error } = await supabase.functions.invoke(LIVE_ALERTS_FUNCTION, {
      body: { district_id: districtId },
      timeout: LIVE_ALERTS_TIMEOUT_MS,
    });

    if (error || !data || typeof data !== 'object') {
      console.warn('live-alerts fallback:', error?.message || 'Empty response');
      return null;
    }

    return data;
  } catch (err) {
    console.warn('live-alerts fallback:', err?.message || err);
    return null;
  }
}
