import { supabase } from './supabaseClient.js';

export const SUGGESTION_DRAFT_STORAGE_KEY = 'nocrowd:suggestion-draft:v1';
export const AUTH_REQUIRED_MESSAGE = 'Sign in with Google to post';
export const SUGGESTION_SAVED_MESSAGE = 'Thanks! Your suggestion has been received.';

export async function signInWithGoogle(options = {}) {
  if (!supabase?.auth?.signInWithOAuth) {
    return { ok: false, error: 'Authentication is not configured.' };
  }
  const redirectTo =
    options.redirectTo ||
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined);
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: redirectTo ? { redirectTo } : undefined,
    });
    if (error) {
      return { ok: false, error: error.message || 'Could not start Google sign-in.' };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not start Google sign-in.' };
  }
}

export async function signOutUser() {
  if (!supabase?.auth?.signOut) {
    return { ok: false };
  }
  try {
    const { error } = await supabase.auth.signOut();
    return { ok: !error, error: error?.message || null };
  } catch (err) {
    return { ok: false, error: err?.message || null };
  }
}

export async function getAccessToken() {
  if (!supabase?.auth?.getSession) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    const token = data?.session?.access_token;
    return typeof token === 'string' && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

export function saveSuggestionDraft(draft, storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null) {
  if (!storage || !draft || typeof draft !== 'object') return false;
  try {
    const payload = {
      draft: draft.draft ?? null,
      district: draft.district ?? null,
      pickedPoint: draft.pickedPoint ?? null,
      view: draft.view ?? null,
      autoSubmit: false, // Never auto-submit after OAuth redirect.
      savedAt: Date.now(),
    };
    storage.setItem(SUGGESTION_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadSuggestionDraft(storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SUGGESTION_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      draft: parsed.draft ?? null,
      district: parsed.district ?? null,
      pickedPoint: parsed.pickedPoint ?? null,
      view: parsed.view ?? null,
      autoSubmit: false,
    };
  } catch {
    return null;
  }
}

export function clearSuggestionDraft(storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null) {
  if (!storage) return;
  try {
    storage.removeItem(SUGGESTION_DRAFT_STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}
