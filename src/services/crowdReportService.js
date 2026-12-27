import { supabase } from './supabaseClient.js';
import { REPORT_MESSAGES } from '../utils/crowdReport.js';

const SUBMIT_REPORT_FUNCTION = 'submit-report';
const SUBMIT_REPORT_TIMEOUT_MS = 12000;

/**
 * Requests user location strictly when called (after tapping a report button).
 * Never logs or persists coordinates.
 */
export function requestUserLocation() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({ ok: false });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos?.coords?.latitude);
        const lng = Number(pos?.coords?.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          resolve({ ok: false });
          return;
        }
        resolve({ ok: true, lat, lng });
      },
      () => {
        resolve({ ok: false });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}

function mapInvokeErrorStatus(error) {
  const status = error?.context?.status ?? error?.status ?? null;
  if (status === 403) {
    return { status: 'too_far', message: REPORT_MESSAGES.too_far };
  }
  if (status === 429) {
    return { status: 'rate_limited', message: REPORT_MESSAGES.rate_limited };
  }
  return { status: 'error', message: REPORT_MESSAGES.error };
}

/**
 * Submits an anonymous crowd report via the `submit-report` Edge Function.
 * Returns `{ status, message }` without ever throwing or logging user coordinates/device ID.
 */
export async function submitCrowdReport(payload) {
  if (!supabase || !payload) {
    return { status: 'error', message: REPORT_MESSAGES.error };
  }

  try {
    const { data, error } = await supabase.functions.invoke(SUBMIT_REPORT_FUNCTION, {
      body: payload,
      timeout: SUBMIT_REPORT_TIMEOUT_MS,
    });

    if (error) {
      return mapInvokeErrorStatus(error);
    }

    if (data && data.ok === true) {
      return { status: 'saved', message: REPORT_MESSAGES.saved };
    }

    return { status: 'error', message: REPORT_MESSAGES.error };
  } catch {
    return { status: 'error', message: REPORT_MESSAGES.error };
  }
}
