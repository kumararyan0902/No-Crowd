import { getCurrentKolkataDateTime } from './crowdReport.js';
import { STATUS_COLORS } from './statusColors.js';

export const TRAFFIC_MIN_ZOOM = 9;
export const TRAFFIC_MAX_ZOOM = 14;
export const TRAFFIC_REFRESH_MS = 5 * 60 * 1000;
export const TRAFFIC_SOURCE_ID = 'traffic-flow-source';
export const TRAFFIC_SOURCE_LAYER = 'Traffic flow';
export const TRAFFIC_LINE_LAYER_ID = 'traffic-flow-line';
export const TRAFFIC_CASING_LAYER_ID = 'traffic-flow-casing';
export const TRAFFIC_CLOSURE_LAYER_ID = 'traffic-flow-closure';
export const TRAFFIC_VISUAL_OPACITY = 0.45;
export const DEFAULT_TRAFFIC_BACKGROUNDS = {
  minimal: '#121317',
  brutalist: '#ECEDEF',
};

const RELATIVE_SPEED_EXPR = ['to-number', ['get', 'relative_speed']];

// Ordered bottom-to-top so more congested colours always draw on top.
export const TRAFFIC_CONGESTION_BANDS = [
  {
    key: 'calm',
    layerId: `${TRAFFIC_LINE_LAYER_ID}-calm`,
    filter: ['>=', RELATIVE_SPEED_EXPR, 0.75],
  },
  {
    key: 'slow',
    layerId: `${TRAFFIC_LINE_LAYER_ID}-slow`,
    filter: ['all', ['>=', RELATIVE_SPEED_EXPR, 0.5], ['<', RELATIVE_SPEED_EXPR, 0.75]],
  },
  {
    key: 'heavy',
    layerId: `${TRAFFIC_LINE_LAYER_ID}-heavy`,
    filter: ['all', ['>=', RELATIVE_SPEED_EXPR, 0.25], ['<', RELATIVE_SPEED_EXPR, 0.5]],
  },
  {
    key: 'jammed',
    layerId: `${TRAFFIC_LINE_LAYER_ID}-jammed`,
    filter: ['<', RELATIVE_SPEED_EXPR, 0.25],
  },
];

export const TRAFFIC_CONGESTION_LAYER_IDS = TRAFFIC_CONGESTION_BANDS.map((band) => band.layerId);
export const TRAFFIC_LAYER_IDS = [
  TRAFFIC_CASING_LAYER_ID,
  ...TRAFFIC_CONGESTION_LAYER_IDS,
  TRAFFIC_CLOSURE_LAYER_ID,
];

export const BRUTALIST_TRAFFIC_COLORS = {
  calm: '#16A34A',
  slow: '#D99A00',
  heavy: '#9B4DFF',
  jammed: '#EF3340',
  closure: '#0A0A0A',
  casing: '#0A0A0A',
};

export const TRAFFIC_COLORS = {
  calmMinimal: STATUS_COLORS.minimal.Calm.fill,
  calmBrutalist: BRUTALIST_TRAFFIC_COLORS.calm,
  slow: BRUTALIST_TRAFFIC_COLORS.slow,
  heavy: BRUTALIST_TRAFFIC_COLORS.heavy,
  jammed: BRUTALIST_TRAFFIC_COLORS.jammed,
  minimalSlow: STATUS_COLORS.minimal.Moderate.fill,
  minimalHeavy: STATUS_COLORS.minimal.Busy.fill,
  minimalJammed: STATUS_COLORS.minimal['Super Packed'].fill,
  closureMinimal: '#FFFFFF',
  closureBrutalist: BRUTALIST_TRAFFIC_COLORS.closure,
};

export function isTrafficEligibleCategory(activeChip) {
  return activeChip === 'All' || activeChip === 'Travel';
}

export function parseSelectedHour24(selectedTime) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(selectedTime || '').trim());
  if (!match) return null;
  const h = Number(match[1]);
  return Number.isFinite(h) && h >= 0 && h <= 23 ? h : null;
}

export function isCurrentKolkataDateAndHour(selectedDate, selectedTime, now = new Date()) {
  if (!selectedDate || !selectedTime) return false;
  const hour24 = parseSelectedHour24(selectedTime);
  if (hour24 === null) return false;
  const ist = getCurrentKolkataDateTime(now);
  return String(selectedDate).trim() === ist.dateStr && hour24 === ist.hour24;
}

export function shouldShowTrafficLayer({
  viewMode,
  isStyleReady,
  activeChip,
  zoom,
  selectedDate,
  selectedTime,
  now = new Date(),
  hasTileConfig = true,
}) {
  if (!hasTileConfig) return false;
  if (viewMode !== 'district' || !isStyleReady) return false;
  if (!isTrafficEligibleCategory(activeChip)) return false;
  if (!Number.isFinite(zoom) || zoom < TRAFFIC_MIN_ZOOM) return false;
  return isCurrentKolkataDateAndHour(selectedDate, selectedTime, now);
}

export function buildTrafficTileUrlTemplate(supabaseUrl) {
  const base = String(supabaseUrl || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
  if (!base) return null;
  return `${base}/functions/v1/traffic-tiles/{z}/{x}/{y}`;
}

export function isTrafficTileRequestUrl(url, supabaseUrl) {
  const base = String(supabaseUrl || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
  if (!base || !url) return false;
  return String(url).startsWith(`${base}/functions/v1/traffic-tiles/`);
}

function parseHexColor(hex) {
  const cleaned = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  throw new Error(`Invalid hex color: ${hex}`);
}

export function blendHex(foregroundHex, backgroundHex, alpha = TRAFFIC_VISUAL_OPACITY) {
  const fg = parseHexColor(foregroundHex);
  const bg = parseHexColor(backgroundHex);
  const a = Math.max(0, Math.min(1, Number(alpha)));
  const channels = fg.map((channel, idx) =>
    Math.round(channel * a + bg[idx] * (1 - a))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase()
  );
  return `#${channels.join('')}`;
}

export function buildTrafficPaintProps(theme, mapBackgroundColor) {
  const isMinimal = theme === 'minimal';
  const lineWidth = ['interpolate', ['linear'], ['zoom'], 9, 2, 14, 4];

  if (!isMinimal) {
    // Brutalist uses full-strength solid colours over a thin #0A0A0A casing drawn below all lines.
    return {
      lineWidth,
      lineOpacity: 1,
      showCasing: true,
      casingColor: BRUTALIST_TRAFFIC_COLORS.casing,
      casingWidth: ['interpolate', ['linear'], ['zoom'], 9, 4, 14, 6],
      bandColors: {
        calm: BRUTALIST_TRAFFIC_COLORS.calm,
        slow: BRUTALIST_TRAFFIC_COLORS.slow,
        heavy: BRUTALIST_TRAFFIC_COLORS.heavy,
        jammed: BRUTALIST_TRAFFIC_COLORS.jammed,
      },
      closureColor: BRUTALIST_TRAFFIC_COLORS.closure,
      closureDasharray: [2, 2],
    };
  }

  const bgHex = mapBackgroundColor || DEFAULT_TRAFFIC_BACKGROUNDS.minimal;

  return {
    lineWidth,
    // Solid pre-blended colours avoid alpha stacking beads where line segments overlap.
    lineOpacity: 1,
    showCasing: false,
    casingColor: BRUTALIST_TRAFFIC_COLORS.casing,
    casingWidth: ['interpolate', ['linear'], ['zoom'], 9, 4, 14, 6],
    bandColors: {
      calm: blendHex(TRAFFIC_COLORS.calmMinimal, bgHex, TRAFFIC_VISUAL_OPACITY),
      slow: blendHex(TRAFFIC_COLORS.minimalSlow, bgHex, TRAFFIC_VISUAL_OPACITY),
      heavy: blendHex(TRAFFIC_COLORS.minimalHeavy, bgHex, TRAFFIC_VISUAL_OPACITY),
      jammed: blendHex(TRAFFIC_COLORS.minimalJammed, bgHex, TRAFFIC_VISUAL_OPACITY),
    },
    closureColor: blendHex(TRAFFIC_COLORS.closureMinimal, bgHex, TRAFFIC_VISUAL_OPACITY),
    closureDasharray: [2, 2],
  };
}

/**
 * Paint properties for past/future estimated road traffic lines.
 * Uses solid pre-blended colours at opacity 1 so lines look continuous
 * without alpha stacking or dashes.
 */
export function buildEstimatedTrafficPaintProps(theme, mapBackgroundColor) {
  const live = buildTrafficPaintProps(theme, mapBackgroundColor);
  const isMinimal = theme === 'minimal';
  const opacity = isMinimal ? 0.72 : 0.68;
  const bgHex =
    mapBackgroundColor ||
    (isMinimal ? DEFAULT_TRAFFIC_BACKGROUNDS.minimal : DEFAULT_TRAFFIC_BACKGROUNDS.brutalist);
  return {
    lineWidth: ['interpolate', ['linear'], ['zoom'], 9, 1.75, 14, 3.5],
    lineOpacity: 1,
    bandColors: {
      Calm: blendHex(live.bandColors.calm, bgHex, opacity),
      Moderate: blendHex(live.bandColors.slow, bgHex, opacity),
      Busy: blendHex(live.bandColors.heavy, bgHex, opacity),
      'Super Packed': blendHex(live.bandColors.jammed, bgHex, opacity),
    },
  };
}
