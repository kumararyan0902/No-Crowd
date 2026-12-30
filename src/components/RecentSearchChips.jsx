import { History, X } from 'lucide-react';
import { useTheme } from '../theme/ThemeContext.jsx';
import { buildLandingRecentChips } from '../utils/recentSearches.js';

const STYLES = {
  minimal: {
    chipStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      borderRadius: '9999px',
      color: 'var(--min-text)',
      fontFamily: 'var(--min-font-ui)',
      boxShadow: '0 0.25rem 0.75rem rgba(0, 0, 0, 0.28)',
    },
    iconColor: 'var(--min-text-3)',
    qualifierColor: 'var(--min-text-2)',
    mainBtnClass:
      'min-h-[44px] flex items-center gap-[0.375rem] pl-[0.75rem] pr-[0.125rem] bg-transparent border-none cursor-pointer text-left text-[0.8125rem] font-medium leading-tight max-w-[14rem] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/70',
    removeBtnClass:
      'flex items-center justify-center shrink-0 min-w-[44px] min-h-[44px] rounded-full bg-transparent border-none cursor-pointer text-[var(--min-text-2)] hover:text-[var(--min-text)] hover:bg-white/[0.10] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/70',
  },
  brutalist: {
    chipStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      color: 'var(--cream)',
      fontFamily: 'var(--font-body)',
      boxShadow: '0.1875rem 0.1875rem 0 0 var(--cream)',
    },
    iconColor: 'var(--muted)',
    qualifierColor: 'var(--muted)',
    mainBtnClass:
      'min-h-[44px] flex items-center gap-[0.375rem] pl-[0.6875rem] pr-[0.125rem] bg-transparent border-none cursor-pointer text-left text-[0.8125rem] font-medium leading-tight max-w-[14rem] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--cream)]',
    removeBtnClass:
      'flex items-center justify-center shrink-0 min-w-[44px] min-h-[44px] bg-transparent border-none cursor-pointer text-[var(--cream)] hover:bg-[var(--cream)] hover:text-[var(--dark-text)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--cream)]',
  },
};

export default function RecentSearchChips({
  items = [],
  onSelect,
  onRemove,
  className = '',
  style = {},
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const chips = buildLandingRecentChips(items);

  if (chips.length === 0) return null;

  return (
    <div
      role="list"
      aria-label="Recent searches"
      data-recent-chips="true"
      className={`flex flex-wrap items-center justify-center gap-[0.5rem] overflow-y-auto overscroll-contain ${className}`.trim()}
      style={{
        padding: '0.125rem 0.25rem 0.375rem',
        ...style,
      }}
    >
      {chips.map((chip) => (
        <div
          key={chip.key}
          role="listitem"
          data-recent-chip={chip.entry.type}
          data-recent-key={chip.entry.districtKey}
          className="inline-flex items-center max-w-full"
          style={s.chipStyle}
        >
          <button
            type="button"
            aria-label={`${chip.label}, ${chip.subtitle}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onSelect?.(chip.entry)}
            className={s.mainBtnClass}
            style={{ color: 'inherit' }}
          >
            <History
              size={13}
              strokeWidth={1.9}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: s.iconColor }}
            />
            <span className="truncate">{chip.label}</span>
            {chip.qualifier && (
              <span
                className="shrink-0 text-[0.6875rem] font-normal whitespace-nowrap"
                style={{ color: s.qualifierColor }}
              >
                {`· ${chip.qualifier}`}
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label={chip.removeLabel}
            data-recent-remove="true"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              onRemove?.(chip.entry);
            }}
            className={s.removeBtnClass}
          >
            <X size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
