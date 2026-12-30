export const SUGGESTION_TYPES = ['missing_place', 'wrong_info', 'sudden_event'];
export const MISSING_PLACE_CATEGORIES = ['Sights', 'Markets', 'Travel'];
export const WRONG_INFO_CATEGORIES = [
  'Name',
  'Location',
  'Category',
  'Hours',
  'Closed',
  'Other',
];
export const EVENT_DURATIONS = [
  { value: 'today', label: 'Today' },
  { value: '3_days', label: '3 days' },
  { value: '1_week', label: '1 week' },
];

export const SUGGESTION_MESSAGES = {
  saved: 'Thanks. We will check this before it appears.',
  rate_limited: 'Too many suggestions sent recently. Please try again later.',
  district_pending: 'Checking district details...',
  district_failed: 'Could not verify this district right now. Please try again.',
  outside_district: 'Selected point is outside this district. Tap a spot inside the district.',
  error: 'Could not send suggestion. Please check your details and try again.',
};

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const URL_SCHEME_REGEX = /(?:https?:\/\/|ftp:\/\/|\bwww\.)/i;
const DOMAIN_LINK_REGEX =
  /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|org|net|in|io|co|xyz|info|me|ly|gg|app|dev|site|online|gov|edu|uk|us|biz|shop|link)\b/i;
const HTML_REGEX = /(?:<\/?[a-z!][^>]*>|[<>])/i;
const REPEAT_CHAR_REGEX = /(.)\1{10,}/u;

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function hasDisallowedText(text) {
  if (!text) return null;
  if (URL_SCHEME_REGEX.test(text) || DOMAIN_LINK_REGEX.test(text)) {
    return 'Links are not allowed.';
  }
  if (HTML_REGEX.test(text)) {
    return 'HTML or angle brackets are not allowed.';
  }
  if (REPEAT_CHAR_REGEX.test(text)) {
    return 'Please avoid repeating the same character more than 10 times.';
  }
  return null;
}

export function hasRealDistrictUuid(district) {
  return Boolean(district && !district.isProvisional && isValidUuid(district.id));
}

/**
 * Validates suggestion form fields client-side before calling the Edge Function.
 * Returns `{ ok: true, payload }` or `{ ok: false, fieldErrors, summary }`.
 */
export function validateSuggestionDraft(draft, districtId) {
  const fieldErrors = {};
  const type = draft?.type;

  if (!isValidUuid(districtId)) {
    return {
      ok: false,
      fieldErrors,
      summary: SUGGESTION_MESSAGES.district_failed,
    };
  }

  if (type === 'missing_place') {
    const name = String(draft.title || '').trim();
    const category = String(draft.category || '').trim();
    const details = String(draft.details || '').trim();
    const lat = Number(draft.lat);
    const lng = Number(draft.lng);

    if (name.length < 3 || name.length > 80) {
      fieldErrors.title = 'Name must be 3 to 80 characters.';
    } else {
      const spam = hasDisallowedText(name);
      if (spam) fieldErrors.title = spam;
    }

    if (!MISSING_PLACE_CATEGORIES.includes(category)) {
      fieldErrors.category = 'Choose Sights, Markets, or Travel.';
    }

    if (draft.lat == null || draft.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      fieldErrors.location = 'Tap the map to mark the location.';
    }

    if (details.length > 500) {
      fieldErrors.details = 'Note must be 500 characters or fewer.';
    } else if (details) {
      const spam = hasDisallowedText(details);
      if (spam) fieldErrors.details = spam;
    }

    if (Object.keys(fieldErrors).length > 0) {
      return { ok: false, fieldErrors, summary: Object.values(fieldErrors)[0] };
    }

    return {
      ok: true,
      payload: {
        district_id: districtId.trim(),
        type: 'missing_place',
        title: name,
        category,
        lat,
        lng,
        details: details || null,
      },
    };
  }

  if (type === 'wrong_info') {
    const placeRef = String(draft.placeRef || '').trim();
    const placeTitle = String(draft.placeName || placeRef).trim();
    const category = String(draft.category || '').trim();
    const details = String(draft.details || '').trim();
    const lat = Number(draft.lat);
    const lng = Number(draft.lng);

    if (!placeRef || placeTitle.length < 3) {
      fieldErrors.place = 'Choose a place in this district.';
    }
    if (!WRONG_INFO_CATEGORIES.includes(category)) {
      fieldErrors.category = 'Choose what is wrong.';
    }
    if (details.length < 10 || details.length > 500) {
      fieldErrors.details = 'Details must be 10 to 500 characters.';
    } else {
      const spam = hasDisallowedText(details);
      if (spam) fieldErrors.details = spam;
    }
    if (!fieldErrors.place) {
      const spam = hasDisallowedText(placeTitle);
      if (spam) fieldErrors.place = spam;
    }
    if (draft.lat == null || draft.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      fieldErrors.place = 'Choose a place with a map location.';
    }

    if (Object.keys(fieldErrors).length > 0) {
      return { ok: false, fieldErrors, summary: Object.values(fieldErrors)[0] };
    }

    return {
      ok: true,
      payload: {
        district_id: districtId.trim(),
        type: 'wrong_info',
        place_ref: placeRef,
        title: placeTitle,
        category,
        lat,
        lng,
        details,
      },
    };
  }

  if (type === 'sudden_event') {
    const title = String(draft.title || '').trim();
    const duration = String(draft.duration || 'today').trim();
    const details = String(draft.details || '').trim();
    const placeRef = String(draft.placeRef || '').trim();
    const lat = Number(draft.lat);
    const lng = Number(draft.lng);

    if (title.length < 3 || title.length > 80) {
      fieldErrors.title = 'Short title must be 3 to 80 characters.';
    } else {
      const spam = hasDisallowedText(title);
      if (spam) fieldErrors.title = spam;
    }

    if (draft.lat == null || draft.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      fieldErrors.location = 'Pick a place or tap the map to mark it.';
    }

    if (!EVENT_DURATIONS.some((d) => d.value === duration)) {
      fieldErrors.duration = 'Choose Today, 3 days, or 1 week.';
    }

    if (details.length < 10 || details.length > 500) {
      fieldErrors.details = 'Details must be 10 to 500 characters.';
    } else {
      const spam = hasDisallowedText(details);
      if (spam) fieldErrors.details = spam;
    }

    if (Object.keys(fieldErrors).length > 0) {
      return { ok: false, fieldErrors, summary: Object.values(fieldErrors)[0] };
    }

    return {
      ok: true,
      payload: {
        district_id: districtId.trim(),
        type: 'sudden_event',
        title,
        place_ref: placeRef || null,
        lat,
        lng,
        duration,
        details,
      },
    };
  }

  return {
    ok: false,
    fieldErrors: {},
    summary: 'Choose what you want to report.',
  };
}
