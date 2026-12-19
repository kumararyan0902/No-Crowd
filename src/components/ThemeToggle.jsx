import { useTheme } from '../theme/ThemeContext.jsx';

const OPTIONS = [
  { value: 'minimal', label: 'Minimal' },
  { value: 'brutalist', label: 'Brutalist' },
];

const STYLES = {
  minimal: {
    groupHome:
      'fixed top-[16px] right-[16px] z-20 flex items-center gap-[8px] flex-nowrap pointer-events-auto',
    groupDistrict:
      'fixed bottom-[16px] left-1/2 -translate-x-1/2 z-20 flex [@media(max-width:1023px)]:hidden items-center gap-[8px] flex-nowrap pointer-events-auto',
    groupStyle: { fontFamily: "'Plus Jakarta Sans', sans-serif" },
    selected:
      'h-[44px] min-w-[44px] px-[18px] text-[14px] lg:h-[34px] lg:min-w-0 lg:px-[15px] lg:text-[13px] shrink-0 rounded-full font-medium leading-none cursor-pointer transition-all',
    unselected:
      'h-[44px] min-w-[44px] px-[18px] text-[14px] lg:h-[34px] lg:min-w-0 lg:px-[15px] lg:text-[13px] shrink-0 rounded-full font-medium leading-none cursor-pointer transition-all',
    selectedStyle: {
      background: '#F4F4F5',
      color: '#0E0E10',
      border: '1px solid #FFFFFF',
      boxShadow: '0 2px 10px rgba(0, 0, 0, 0.40)',
    },
    unselectedStyle: {
      background: '#19191D',
      color: '#E4E4E7',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxShadow: '0 6px 16px rgba(0, 0, 0, 0.45)',
    },
  },
  brutalist: {
    groupHome:
      'fixed top-[16px] right-[16px] z-20 flex items-center gap-[12px] flex-nowrap pointer-events-auto',
    groupDistrict:
      'fixed bottom-[16px] left-1/2 -translate-x-1/2 z-20 flex [@media(max-width:1023.98px)]:hidden items-center gap-[12px] flex-nowrap pointer-events-auto',
    groupStyle: { fontFamily: 'var(--font-body)' },
    selected: 'nc-cat-chip inline-flex items-center justify-center shrink-0 cursor-pointer',
    unselected: 'nc-cat-chip inline-flex items-center justify-center shrink-0 cursor-pointer',
    selectedStyle: {},
    unselectedStyle: {},
  },
};

export default function ThemeToggle({ placement }) {
  const { theme, setTheme } = useTheme();
  const s = STYLES[theme];

  return (
    <div
      role="group"
      aria-label="Theme"
      className={placement === 'district' ? s.groupDistrict : s.groupHome}
      style={s.groupStyle}
    >
      {OPTIONS.map(({ value, label }) => {
        const isSelected = theme === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => setTheme(value)}
            className={isSelected ? s.selected : s.unselected}
            style={isSelected ? s.selectedStyle : s.unselectedStyle}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
