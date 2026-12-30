import { getCurrentKolkataDateTime } from './crowdReport.js';
import { STATUS_COLORS } from './statusColors.js';

export const TRAFFIC_MIN_ZOOM = 9;
export const TRAFFIC_MAX_ZOOM = 14;
export const TRAFFIC_REFRESH_MS = 5 * 60 * 1000;
export const TRAFFIC_SOURCE_ID = 'traffic-flow-source';
export const TRAFFIC_SOURCE_LAYER = 'Traffic flow';
export const TRAFFIC_LINE_LAYER_ID = 'traffic-flow-line';
export const TRAFFIC_CLOSURE_LAYER_ID = 'traffic-flow-closure';
export const TRAFFIC_LAYER_IDS = [TRAFFIC_LINE_LAYER_ID, TRAFFIC_CLOSURE_LAYER_ID];

export const TRAFFIC_ATTRIBUTION_TEXT = 'Live road traffic © TomTom';

export const TRAFFIC_COLORS = {
  calmMinimal: STATUS_COLORS.minimal.Calm.fill,
  calmBrutalist: STATUS_COLORS.brutalist.Calm.fill,
  slow: STATUS_COLORS.brutalist.Moderate.fill,
  heavy: STATUS_COLORS.brutalist.Busy.fill,
  jammed: STATUS_COLORS.brutalist['Super Packed'].fill,
  closureMinimal: '#FFFFFF',
  closureBrutalist: '#0A0A0A',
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

export function buildTrafficPaintProps(theme) {
  const isMinimal = theme === 'minimal';
  const calmColor = isMinimal ? TRAFFIC_COLORS.calmMinimal : TRAFFIC_COLORS.calmBrutalist;
  const closureColor = isMinimal ? TRAFFIC_COLORS.closureMinimal : TRAFFIC_COLORS.closureBrutalist;

  return {
    lineWidth: ['interpolate', ['linear'], ['zoom'], 9, 2, 14, 4],
    lineOpacity: 0.45,
    lineColor: [
      'step',
      ['to-number', ['get', 'relative_speed']],
      TRAFFIC_COLORS.jammed,
      0.25,
      TRAFFIC_COLORS.heavy,
      0.5,
      TRAFFIC_COLORS.slow,
      0.75,
      calmColor,
    ],
    closureColor,
    closureDasharray: [2, 2],
  };
}
