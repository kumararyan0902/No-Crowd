import { matchesDistrict } from './dateTimeHelpers.js';
import { resolveMegaEventEffect } from './megaEvents.js';
import { getHourlyWeather, getRainMultiplier, getWeatherGroup } from './weatherTypes.js';

const WEEKEND_CATEGORIES = new Set(['market', 'beach', 'temple', 'highway', 'sight']);
const NEWS_CATEGORIES = new Set(['highway', 'transit', 'market']);
const NEWS_KEYWORDS =
  /\b(traffic|jam|congestion|protest|bandh|roadblock|closure|diversion|rally|crowd|festival|procession|yatra|flood|waterlogging)\b/i;

export function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDate(dateStr) {
  const [y, m, d] = (dateStr || getTodayDateString()).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function diffInDays(dateStrA, dateStrB) {
  const a = parseLocalDate(dateStrA);
  const b = parseLocalDate(dateStrB);
  return Math.round((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24));
}

export function getCrowdTier(score) {
  if (score >= 75) {
    return {
      label: 'Heavy Crowd',
      shortLabel: 'Avoid',
      color: '#EF4444',
      badgeBg: 'rgba(239, 68, 68, 0.16)',
      badgeBorder: 'rgba(239, 68, 68, 0.4)',
      textColor: '#FCA5A5',
    };
  }
  if (score >= 45) {
    return {
      label: 'Moderate',
      shortLabel: 'Moderate',
      color: '#F59E0B',
      badgeBg: 'rgba(245, 158, 11, 0.16)',
      badgeBorder: 'rgba(245, 158, 11, 0.4)',
      textColor: '#FCD34D',
    };
  }
  return {
    label: 'Clear Flow',
    shortLabel: 'Clear',
    color: '#10B981',
    badgeBg: 'rgba(16, 185, 129, 0.16)',
    badgeBorder: 'rgba(16, 185, 129, 0.4)',
    textColor: '#6EE7B7',
  };
}

function getDefaultReason(category, score) {
  if (score < 45) {
    const clearMap = {
      beach: 'Low-Density Coastal Escape Zone',
      temple: 'Calm Off-Peak Heritage Access',
      market: 'Light Local Footfall Expected',
      transit: 'Smooth Transit Corridor Flow',
      highway: 'Free-Flowing Arterial Route',
    };
    return clearMap[category] || 'Clear Movement Corridor';
  }
  const modMap = {
    temple: 'Steady Devotee Footfall',
    beach: 'Moderate Visitor Activity',
    market: 'Active Commercial Footfall',
    transit: 'Peak Commuter Interchange Window',
    highway: 'Moderate Junction Bottleneck',
  };
  return modMap[category] || 'Moderate Local Activity';
}

/**
 * Computes dynamic crowd scores (10-98) and status summary for a district on a given date.
 */
export function scoreHotspots({
  hotspots = [],
  holidays = [],
  liveAlerts = null,
  selectedDate = getTodayDateString(),
  selectedHour = null,
  districtName = '',
  todayStr = getTodayDateString(),
  megaEvents = [],
}) {
  const dateObj = parseLocalDate(selectedDate);
  const dayOfWeek = dateObj.getDay(); // 0=Sun, 5=Fri, 6=Sat
  const isWeekend = dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0;
  const daysFromToday = diffInDays(selectedDate, todayStr);
  const isNearTerm = daysFromToday >= 0 && daysFromToday <= 1;

  // Match holidays within +/- 1 day for multi-day festival momentum
  const activeHolidays = (holidays || []).filter((h) => {
    if (!h?.holiday_date) return false;
    const delta = Math.abs(diffInDays(selectedDate, String(h.holiday_date).slice(0, 10)));
    return delta <= 1 && matchesDistrict(h.affected_districts, districtName);
  });

  const weatherSeverity = (liveAlerts?.weather_severity || 'normal').toLowerCase();
  const headlines = Array.isArray(liveAlerts?.news_headlines) ? liveAlerts.news_headlines : [];
  const disruptionHeadline = headlines.find((item) => NEWS_KEYWORDS.test(item?.title || ''));
  const hasSelectedHour =
    selectedHour !== null && selectedHour !== undefined && Number.isFinite(Number(selectedHour));
  const hourlyWeather = hasSelectedHour
    ? getHourlyWeather(liveAlerts, selectedDate, Number(selectedHour))
    : { rain_mm: null, temp_c: null };

  const scored = hotspots.map((spot) => {
    const category = (spot.category || 'market').toLowerCase();
    const megaEvent = resolveMegaEventEffect(spot, selectedDate, megaEvents);
    const weatherGroup = getWeatherGroup(spot);
    let score = Number(spot.base_crowd_score) || 35;
    const reasons = [];

    if (isWeekend && WEEKEND_CATEGORIES.has(category)) {
      score += 15;
      reasons.push({ priority: 2, text: 'Weekend Evening Rush' });
    }

    // Order: base score, holiday (skipped for mega-event places), news, rain, mega event, clamp.
    if (!megaEvent) {
      for (const holiday of activeHolidays) {
        const cats = Array.isArray(holiday.affected_categories)
          ? holiday.affected_categories.map((c) => String(c).toLowerCase())
          : [];
        if (cats.length === 0 || cats.includes(category)) {
          const boost = Number(holiday.crowd_boost) || 35;
          score += boost;
          reasons.push({
            priority: 4,
            text: `Festival Surge: ${holiday.holiday_name}`,
          });
          break;
        }
      }
    }

    if (isNearTerm && disruptionHeadline && NEWS_CATEGORIES.has(category)) {
      score += 20;
      const cleanTitle = String(disruptionHeadline.title || '').slice(0, 52);
      reasons.push({
        priority: 3,
        text: cleanTitle.length === 52 ? `${cleanTitle}...` : cleanTitle,
      });
    }

    // Phase 6: hourly rain multiplier by place type (skipped for mega-event places).
    let rainMultiplier = 1.0;
    if (!megaEvent && hourlyWeather.rain_mm !== null && hourlyWeather.rain_mm > 0) {
      rainMultiplier = getRainMultiplier(weatherGroup, hourlyWeather.rain_mm);
      if (rainMultiplier !== 1.0) {
        score = score * rainMultiplier;
        reasons.push({
          priority: 3,
          text:
            rainMultiplier < 1.0
              ? `Rain Dip (${hourlyWeather.rain_mm} mm/h)`
              : `Rain Shift Indoors (${hourlyWeather.rain_mm} mm/h)`,
        });
      }
    }

    if (megaEvent?.isSuperPacked) {
      score = 98;
      reasons.push({
        priority: 5,
        text: `Mega Event: ${megaEvent.name}`,
      });
    } else if (megaEvent?.multiplier) {
      score = Math.round(score * megaEvent.multiplier);
      reasons.push({
        priority: 4,
        text:
          megaEvent.kind === 'hub_return'
            ? `Post-Event Return: ${megaEvent.name}`
            : `Mega Event Route: ${megaEvent.name}`,
      });
    }

    const finalScore = Math.max(10, Math.min(98, Math.round(score)));
    const tier = getCrowdTier(finalScore);

    let primaryReason = getDefaultReason(category, finalScore);
    if (reasons.length > 0) {
      reasons.sort((a, b) => b.priority - a.priority);
      const top = reasons[0].text;
      if (reasons.length > 1 && reasons[1].priority >= 2 && reasons[1].text !== top) {
        primaryReason = `${top} + ${reasons[1].text}`;
      } else {
        primaryReason = top;
      }
    }

    return {
      ...spot,
      crowd_score: finalScore,
      tier,
      reason: primaryReason,
      megaEvent: megaEvent || null,
      event_id: megaEvent?.id || null,
      weatherGroup,
      rainMultiplier,
    };
  });

  scored.sort((a, b) => b.crowd_score - a.crowd_score);

  // Build top-right status alert summary
  const hasFestival = activeHolidays.length > 0;
  const hasWeatherSpike = isNearTerm && (weatherSeverity === 'moderate' || weatherSeverity === 'severe');
  const hasNewsSpike = isNearTerm && Boolean(disruptionHeadline);

  let alertLevel = 'normal';
  let alertLabel = 'Normal Flow • Clear Weather';

  if (hasFestival && (hasWeatherSpike || hasNewsSpike)) {
    alertLevel = 'severe';
    alertLabel = 'Peak Festival & Traffic Alert';
  } else if (hasFestival) {
    alertLevel = 'severe';
    alertLabel = `Peak Season Alert • ${activeHolidays[0].holiday_name}`;
  } else if (hasWeatherSpike || hasNewsSpike) {
    alertLevel = weatherSeverity === 'severe' ? 'severe' : 'moderate';
    alertLabel = 'Weather & Traffic Alert';
  } else if (isWeekend) {
    alertLevel = 'moderate';
    alertLabel = 'Weekend Rush Advisory';
  } else if (liveAlerts?.weather_summary && isNearTerm) {
    alertLevel = 'normal';
    alertLabel = `Normal Flow • ${liveAlerts.weather_summary}`;
  }

  return {
    scoredHotspots: scored,
    activeHolidays,
    alertStatus: {
      level: alertLevel,
      label: alertLabel,
      weatherSummary: liveAlerts?.weather_summary || 'Clear conditions',
      weatherSeverity,
      headlines,
    },
  };
}
