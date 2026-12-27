import { supabase } from './supabaseClient';

const SACHET_ALERTS_FUNCTION = 'sachet-alerts';
const SACHET_ALERTS_TIMEOUT_MS = 8000;

/**
 * Fetches active, unexpired NDMA SACHET alerts matched to `district.id`.
 * Never blocks or breaks the app; returns `[]` on local districts or any failure.
 */
export async function getSachetAlerts(district) {
  const districtId = district?.id;
  if (!supabase || !districtId || String(districtId).startsWith('local-')) {
    return [];
  }

  try {
    const { data, error } = await supabase.functions.invoke(SACHET_ALERTS_FUNCTION, {
      body: { district_id: districtId },
      timeout: SACHET_ALERTS_TIMEOUT_MS,
    });
    if (error || !data || !Array.isArray(data.alerts)) {
      return [];
    }
    return data.alerts;
  } catch {
    return [];
  }
}
