import { useTheme } from '../theme/ThemeContext.jsx';

const STYLES = {
  minimal: {
    containerStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.75rem',
      boxShadow: 'var(--min-shadow-soft)',
      color: 'var(--min-text)',
      fontFamily: 'var(--min-font-ui)',
    },
    btnStyle: {
      background: 'var(--min-surface-2)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.5rem',
      color: 'var(--min-text)',
      fontSize: '0.8125rem',
    },
  },
  brutalist: {
    containerStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      boxShadow: '0.25rem 0.25rem 0 0 var(--cream)',
      color: 'var(--cream)',
      fontFamily: 'var(--font-body)',
    },
    btnStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      color: 'var(--cream)',
      fontFamily: 'var(--font-button)',
      fontSize: '0.75rem',
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
    },
  },
};

/**
 * Keyboard-accessible list of direct neighbour districts.
 * Visually hidden until focused (sr-only -> focus-within reveals it cleanly).
 */
export default function NeighbourNavList({
  neighbours = [],
  onSelectNeighbour,
  onFocusNeighbour,
  onBlurNeighbour,
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  if (!Array.isArray(neighbours) || neighbours.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label="Neighbouring districts"
      data-neighbour-nav="true"
      className="sr-only focus-within:not-sr-only focus-within:fixed focus-within:top-20 focus-within:left-4 focus-within:z-[60] focus-within:p-3 focus-within:max-w-[18rem]"
      style={s.containerStyle}
    >
      <p className="m-0 mb-2 text-[0.75rem] font-semibold">Switch to a neighbouring district</p>
      <ul className="m-0 p-0 list-none flex flex-wrap gap-1.5">
        {neighbours.map((nb) => (
          <li key={nb.districtKey}>
            <button
              type="button"
              onFocus={() => onFocusNeighbour?.(nb.districtKey)}
              onBlur={() => onBlurNeighbour?.(nb.districtKey)}
              onClick={() => {
                onBlurNeighbour?.(nb.districtKey);
                onSelectNeighbour?.(nb.districtKey);
              }}
              aria-label={`Switch to ${nb.district}, ${nb.state}`}
              className="px-2.5 py-1.5 min-h-[2.25rem] cursor-pointer"
              style={s.btnStyle}
            >
              {nb.district}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
