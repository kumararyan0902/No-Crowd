import { supabase } from './supabaseClient';

const NEWSDATA_KEY = import.meta.env.VITE_NEWSDATA_API_KEY || '';
const THREE_HOURS_MS = 3 * 60 * 60 * 1000;

function classifyWeather(weatherCode, precipSum) {
  const code = Number(weatherCode ?? 0);
  const rain = Number(precipSum ?? 0);

  if (code >= 95 || (code >= 65 && code <= 82) || rain >= 25) {
    return {
      severity: 'severe',
      summary: 'Heavy Rain / Storm Advisory',
    };
  }
  if ((code >= 51 && code <= 64) || (code >= 80 && code <= 81) || rain >= 5) {
    return {
      severity: 'moderate',
      summary: 'Light Rain / Wet Roads',
    };
  }
  if (code >= 45 && code <= 48) {
    return {
      severity: 'moderate',
      summary: 'Fog / Reduced Visibility',
    };
  }
  if (code >= 1 && code <= 3) {
    return {
      severity: 'normal',
      summary: 'Partly Cloudy • Clear Roads',
    };
  }
  return {
    severity: 'normal',
    summary: 'Clear Weather',
  };
}

async function fetchOpenMeteo(lat, lng) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(
      lng
    )}&current=weather_code,precipitation&daily=weather_code,precipitation_sum&timezone=auto`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo returned ${res.status}`);
    const data = await res.json();

    const code = data?.current?.weather_code ?? data?.daily?.weather_code?.[0] ?? 0;
    const precip = data?.daily?.precipitation_sum?.[0] ?? data?.current?.precipitation ?? 0;
    return classifyWeather(code, precip);
  } catch (err) {
    console.warn('Open-Meteo fallback:', err);
    return {
      severity: 'normal',
      summary: 'Clear Weather',
    };
  }
}

async function fetchLocalNews(districtName) {
  if (!NEWSDATA_KEY || !districtName) return [];

  try {
    const query = `"${districtName}" (traffic OR festival OR roadblock OR protest)`;
    const url = `https://newsdata.io/api/1/news?apikey=${encodeURIComponent(
      NEWSDATA_KEY
    )}&q=${encodeURIComponent(query)}&country=in`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`NewsData returned ${res.status}`);
    const data = await res.json();

    const results = Array.isArray(data?.results) ? data.results : [];
    return results.slice(0, 5).map((item) => ({
      title: item.title || '',
      link: item.link || '',
      source: item.source_id || 'Local News',
      pubDate: item.pubDate || '',
    }));
  } catch (err) {
    console.warn('NewsData fallback:', err);
    return [];
  }
}

/**
 * Step 4: Cache-first live alerts (Supabase `live_alerts` 3-hour TTL -> Open-Meteo + NewsData.io).
 */
export async function getLiveAlerts(district) {
  const isPersisted = district?.id && !String(district.id).startsWith('local-');
  const cutoffIso = new Date(Date.now() - THREE_HOURS_MS).toISOString();

  if (supabase && isPersisted) {
    const { data: freshRow, error } = await supabase
      .from('live_alerts')
      .select('*')
      .eq('district_id', district.id)
      .gt('fetched_at', cutoffIso)
      .order('fetched_at', { ascending: false })
      .limit(1);

    if (!error && Array.isArray(freshRow) && freshRow.length > 0) {
      return freshRow[0];
    }
  }

  const [weather, newsHeadlines] = await Promise.all([
    fetchOpenMeteo(district.center_lat, district.center_lng),
    fetchLocalNews(district.district_name),
  ]);

  const record = {
    district_id: district.id,
    fetched_at: new Date().toISOString(),
    weather_severity: weather.severity,
    weather_summary: weather.summary,
    news_headlines: newsHeadlines,
  };

  if (supabase && isPersisted) {
    const { data: existing } = await supabase
      .from('live_alerts')
      .select('id')
      .eq('district_id', district.id)
      .limit(1);

    if (existing && existing.length > 0) {
      const { data: updated } = await supabase
        .from('live_alerts')
        .update(record)
        .eq('id', existing[0].id)
        .select('*')
        .single();
      if (updated) return updated;
    } else {
      const { data: inserted } = await supabase
        .from('live_alerts')
        .insert(record)
        .select('*')
        .single();
      if (inserted) return inserted;
    }
  }

  return record;
}
