import { supabase } from './supabaseClient';

const CALENDARIFIC_KEY = import.meta.env.VITE_CALENDARIFIC_API_KEY || '';
const GEMINI_KEY = import.meta.env.VITE_GEMINI_API_KEY || '';

function filterHolidaysForState(rawHolidays, stateName) {
  const normState = (stateName || '').toLowerCase().trim();
  const seen = new Set();
  const results = [];

  for (const h of rawHolidays || []) {
    const states = h.states;
    let matchesState = false;
    if (!states || states === 'All') {
      matchesState = true;
    } else if (Array.isArray(states)) {
      matchesState = states.some((s) => {
        const sName = String(s?.name || s || '').toLowerCase();
        return !normState || sName.includes(normState) || normState.includes(sName);
      });
    } else {
      matchesState = true;
    }

    if (!matchesState) continue;

    // Skip pure astronomical seasons (equinox/solstice) so full Jan-Dec fits in one Gemini batch
    const types = Array.isArray(h.type) ? h.type.join(' ') : '';
    if (/season/i.test(types)) continue;

    const dateIso = String(h.date?.iso || '').slice(0, 10);
    const name = String(h.name || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || !name) continue;

    const dedupeKey = `${dateIso}::${name.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push(h);
  }

  return results;
}

function deduplicateTaggedRows(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.holiday_date) || !row.holiday_name) continue;
    const key = `${row.holiday_date}::${row.holiday_name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function deterministicHolidayFallback(holidays, stateName, year) {
  const majorKeyword =
    /\b(diwali|deepavali|holi|dussehra|durga|puja|ratha|rath|eid|christmas|new year|sankranti|pongal|ganesh|shivaratri|navratri|janmashtami|republic|independence|onam|baisakhi|chhath)\b/i;

  const rows = holidays
    .filter((h) => {
      const types = Array.isArray(h.type) ? h.type.join(' ') : '';
      return /national|religious|local/i.test(types) || majorKeyword.test(h.name || '');
    })
    .slice(0, 45)
    .map((h) => {
      const name = String(h.name || 'Festival').trim();
      const categories = [];
      if (/puja|temple|rath|shivaratri|janmashtami|navratri|ganesh|eid|christmas|diwali|sankranti/i.test(name)) {
        categories.push('temple', 'market', 'transit');
      } else {
        categories.push('market', 'beach', 'highway');
      }

      return {
        state_name: stateName,
        year,
        holiday_date: String(h.date?.iso || '').slice(0, 10),
        holiday_name: name,
        affected_districts: ['ALL'],
        affected_categories: categories,
        crowd_boost: majorKeyword.test(name) ? 45 : 30,
      };
    });

  return deduplicateTaggedRows(rows);
}

async function callGeminiTagging(prompt) {
  const models = ['gemini-3.5-flash-lite', 'gemini-2.5-flash'];
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        GEMINI_KEY
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
      }
    );

    if (res.ok) {
      return res.json();
    }
    if (res.status !== 404) {
      throw new Error(`Gemini API (${model}) returned ${res.status}`);
    }
  }
  throw new Error('No supported Gemini model endpoint responded');
}

export async function tagHolidaysWithGemini(filteredHolidays, stateName, year) {
  if (!GEMINI_KEY || filteredHolidays.length === 0) {
    return deterministicHolidayFallback(filteredHolidays, stateName, year);
  }

  const condensed = filteredHolidays.slice(0, 85).map((h) => ({
    date: String(h.date?.iso || '').slice(0, 10),
    name: h.name,
    type: Array.isArray(h.type) ? h.type.join(', ') : '',
  }));

  const prompt = `
You are a crowd-prediction analyst for ${stateName}, India in ${year}.
Given this list of Calendarific holidays, select the major public, cultural, and religious festivals that drive significant outdoor crowd surges (include regional highlights like Ratha Yatra for Puri/Odisha, Ganesh Chaturthi, Durga Puja, Diwali, Makar Sankranti, etc.).
Return a strict JSON array of objects, each with:
- "holiday_date": "YYYY-MM-DD"
- "holiday_name": string
- "affected_districts": string[] (either ["ALL"] for statewide/national surges, or specific district names in ${stateName})
- "affected_categories": subset of ["temple", "beach", "sight", "market", "transit", "highway"]
- "crowd_boost": integer between 25 and 55

Holidays JSON:
${JSON.stringify(condensed)}
  `.trim();

  try {
    const payload = await callGeminiTagging(prompt);
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return deterministicHolidayFallback(filteredHolidays, stateName, year);
    }

    const mapped = parsed
      .filter((item) => item?.holiday_date && item?.holiday_name)
      .map((item) => ({
        state_name: stateName,
        year,
        holiday_date: String(item.holiday_date).slice(0, 10),
        holiday_name: String(item.holiday_name).trim(),
        affected_districts:
          Array.isArray(item.affected_districts) && item.affected_districts.length > 0
            ? item.affected_districts
            : ['ALL'],
        affected_categories:
          Array.isArray(item.affected_categories) && item.affected_categories.length > 0
            ? item.affected_categories
            : ['temple', 'sight', 'market', 'transit'],
        crowd_boost: Math.max(25, Math.min(55, Number(item.crowd_boost) || 35)),
      }));

    const deduped = deduplicateTaggedRows(mapped);
    return deduped.length > 0
      ? deduped
      : deterministicHolidayFallback(filteredHolidays, stateName, year);
  } catch (err) {
    console.warn('Gemini holiday tagging fallback used:', err);
    return deterministicHolidayFallback(filteredHolidays, stateName, year);
  }
}

/**
 * Step 3: Cache-first annual state holidays (Supabase `holidays` -> Calendarific + Gemini).
 */
export async function getStateHolidays(stateName, year) {
  const cleanState = (stateName || 'India').trim();
  const numericYear = Number(year) || new Date().getFullYear();

  if (supabase) {
    const { data: cached, error } = await supabase
      .from('holidays')
      .select('*')
      .eq('state_name', cleanState)
      .eq('year', numericYear);

    if (!error && Array.isArray(cached) && cached.length > 0) {
      return cached;
    }
  }

  if (!CALENDARIFIC_KEY) {
    return [];
  }

  try {
    const calUrl = `https://calendarific.com/api/v2/holidays?api_key=${encodeURIComponent(
      CALENDARIFIC_KEY
    )}&country=IN&year=${numericYear}`;

    const calRes = await fetch(calUrl);
    if (!calRes.ok) {
      throw new Error(`Calendarific returned ${calRes.status}`);
    }

    const calPayload = await calRes.json();
    const rawHolidays = calPayload?.response?.holidays || [];
    const relevant = filterHolidaysForState(rawHolidays, cleanState);
    const taggedRows = await tagHolidaysWithGemini(relevant, cleanState, numericYear);

    if (supabase && taggedRows.length > 0) {
      const { data: inserted, error: insertErr } = await supabase
        .from('holidays')
        .insert(taggedRows)
        .select('*');

      if (!insertErr && Array.isArray(inserted)) {
        return inserted;
      }
      if (insertErr) {
        console.warn('Supabase holidays insert error:', insertErr.message);
      }
    }

    return taggedRows;
  } catch (err) {
    console.warn('Holiday pipeline fallback triggered:', err);
    return [];
  }
}
