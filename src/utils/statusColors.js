export const STATUS_ORDER = ['Calm', 'Moderate', 'Busy', 'Super Packed'];

export const STATUS_CHIP_TEXT = '#0A0A0A';

export const STATUS_COLORS = {
  minimal: {
    Calm: {
      hex: '#5EDDA8',
      fill: '#5EDDA8',
      rgb: '94, 221, 168',
      edge: 'rgba(18, 19, 23, 0.85)',
      text: STATUS_CHIP_TEXT,
    },
    Moderate: {
      hex: '#F5C400',
      fill: '#F5C400',
      rgb: '245, 196, 0',
      edge: '#6B5200',
      text: STATUS_CHIP_TEXT,
    },
    Busy: {
      hex: '#9B4DFF',
      fill: '#9B4DFF',
      rgb: '155, 77, 255',
      edge: '#4B1D99',
      text: STATUS_CHIP_TEXT,
    },
    'Super Packed': {
      hex: '#EF3340',
      fill: '#EF3340',
      rgb: '239, 51, 64',
      edge: '#8C0F18',
      text: STATUS_CHIP_TEXT,
    },
    Closed: {
      hex: '#525660',
      fill: '#525660',
      rgb: '82, 86, 96',
      edge: 'rgba(18, 19, 23, 0.85)',
      text: '#FFFFFF',
    },
  },
  brutalist: {
    Calm: {
      hex: '#86EFAC',
      fill: '#86EFAC',
      mapFill: '#22C55E',
      rgb: '134, 239, 172',
      edge: 'rgba(18, 19, 23, 0.85)',
      text: STATUS_CHIP_TEXT,
    },
    Moderate: {
      hex: '#F5C400',
      fill: '#F5C400',
      rgb: '245, 196, 0',
      edge: '#6B5200',
      text: STATUS_CHIP_TEXT,
    },
    Busy: {
      hex: '#9B4DFF',
      fill: '#9B4DFF',
      rgb: '155, 77, 255',
      edge: '#4B1D99',
      text: STATUS_CHIP_TEXT,
    },
    'Super Packed': {
      hex: '#EF3340',
      fill: '#EF3340',
      rgb: '239, 51, 64',
      edge: '#8C0F18',
      text: STATUS_CHIP_TEXT,
    },
    Closed: {
      hex: '#5C584F',
      fill: '#5C584F',
      rgb: '92, 88, 79',
      edge: 'rgba(18, 19, 23, 0.85)',
      text: '#FFFFFF',
    },
  },
};

export function getThemeStatusColors(theme) {
  return STATUS_COLORS[theme] || STATUS_COLORS.brutalist;
}

export function getStatusColorToken(level, theme) {
  const palette = getThemeStatusColors(theme);
  return palette[level] || palette.Calm;
}

export function getStatusChipStyle(level, theme) {
  const token = getStatusColorToken(level, theme);
  return {
    background: token.fill,
    color: token.text,
    borderColor: token.edge,
  };
}

export function buildStatusLegendGradient(theme) {
  const palette = getThemeStatusColors(theme);
  const calm = palette.Calm.mapFill || palette.Calm.fill;
  return `linear-gradient(90deg, ${calm} 0 25%, ${palette.Moderate.fill} 25% 50%, ${palette.Busy.fill} 50% 75%, ${palette['Super Packed'].fill} 75% 100%)`;
}
