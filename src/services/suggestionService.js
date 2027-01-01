import { supabase } from './supabaseClient.js';
import { getAccessToken, AUTH_REQUIRED_MESSAGE, SUGGESTION_SAVED_MESSAGE } from './authService.js';
import { resolveDistrictRecordCached } from './districtService.js';
import { hasRealDistrictUuid, isValidUuid, SUGGESTION_MESSAGES } from '../utils/suggestionValidation.js';

const SUBMIT_SUGGESTION_FUNCTION = 'submit-suggestion';
const SUBMIT_SUGGESTION_TIMEOUT_MS = 12000;

/**
 * Waits for the authoritative Supabase UUID for the active district.
 * Never returns a provisional or local id.
 */
export async function resolveRealDistrictId(district, lookupFn = resolveDistrictRecordCached) {
  if (!district) return null;
  if (hasRealDistrictUuid(district)) {
    return district.id.trim();
  }
  if (!district.district_name || !district.state_name) return null;
  try {
    const rec = await lookupFn(district.district_name, district.state_name);
    if (rec && isValidUuid(rec.id)) {
      return rec.id.trim();
    }
    return null;
  } catch {
    return null;
  }
}

async function readFunctionErrorBody(error) {
  try {
    const ctx = error?.context;
    if (ctx && typeof ctx.json === 'function') {
      const body = await ctx.json();
      if (body && typeof body.error === 'string' && body.error.trim()) {
        return body.error.trim();
      }
    }
  } catch {
    // Ignore parse failures and fall back to status-based messages.
  }
  return null;
}

/**
 * Submits a validated suggestion payload via the `submit-suggestion` Edge Function.
 * Never throws and never sends a provisional district_id.
 */
export async function submitSuggestion(payload) {
  if (!payload || !isValidUuid(payload.district_id)) {
    return { status: 'district_failed', message: SUGGESTION_MESSAGES.district_failed };
  }
  if (!supabase) {
    return { status: 'error', message: SUGGESTION_MESSAGES.error };
  }

  const accessToken = await getAccessToken();
  if (!accessToken) {
    return { status: 'auth_required', message: AUTH_REQUIRED_MESSAGE };
  }

  try {
    const { data, error } = await supabase.functions.invoke(SUBMIT_SUGGESTION_FUNCTION, {
      body: payload,
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: SUBMIT_SUGGESTION_TIMEOUT_MS,
    });

    if (error) {
      const status = error?.context?.status ?? error?.status ?? null;
      const serverMsg = await readFunctionErrorBody(error);
      if (status === 401) {
        return {
          status: 'auth_required',
          message: AUTH_REQUIRED_MESSAGE,
        };
      }
      if (status === 409) {
        return {
          status: 'duplicate',
          message: serverMsg || 'A similar suggestion was already submitted recently.',
        };
      }
      if (status === 429) {
        return {
          status: 'rate_limited',
          message: serverMsg || SUGGESTION_MESSAGES.rate_limited,
        };
      }
      if (status === 400) {
        return {
          status: 'invalid',
          message: serverMsg || SUGGESTION_MESSAGES.error,
        };
      }
      return {
        status: 'error',
        message: serverMsg || SUGGESTION_MESSAGES.error,
      };
    }

    if (data && data.ok === true) {
      return { status: 'saved', message: SUGGESTION_SAVED_MESSAGE };
    }

    return { status: 'error', message: SUGGESTION_MESSAGES.error };
  } catch {
    return { status: 'error', message: SUGGESTION_MESSAGES.error };
  }
}
