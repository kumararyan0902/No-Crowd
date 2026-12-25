import { supabase } from './supabaseClient';
import { MIN_VIEW_YEAR, MAX_VIEW_YEAR } from '../utils/dateTimeHelpers';

const HOLIDAYS_FUNCTION = 'holidays';
const HOLIDAYS_TIMEOUT_MS = 12000;

/**
 * Step 3: Annual state holidays via Supabase Edge Function (`holidays`).
 * Sends only `{ state_name, year }`; returns `[]` when unconfigured, out of range, or on any failure.
 */
export async function getStateHolidays(stateName, year) {
  const cleanState = typeof stateName === 'string' ? stateName.trim() : '';
  const numericYear = Number(year);

  if (
    !supabase ||
    !cleanState ||
    !Number.isInteger(numericYear) ||
    numericYear < MIN_VIEW_YEAR ||
    numericYear > MAX_VIEW_YEAR
  ) {
    return [];
  }

  try {
    const { data, error } = await supabase.functions.invoke(HOLIDAYS_FUNCTION, {
      body: { state_name: cleanState, year: numericYear },
      timeout: HOLIDAYS_TIMEOUT_MS,
    });

    if (error || !Array.isArray(data)) {
      console.warn('holidays fallback:', error?.message || 'Unexpected response');
      return [];
    }

    return data;
  } catch (err) {
    console.warn('holidays fallback:', err?.message || err);
    return [];
  }
}
