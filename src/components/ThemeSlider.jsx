import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../theme/ThemeContext.jsx';

let themeSwitchTimer = null;

function triggerThemeSwitchAnimation() {
  if (typeof window === 'undefined') return;
  const root = document.documentElement;
  if (themeSwitchTimer !== null) {
    window.clearTimeout(themeSwitchTimer);
    themeSwitchTimer = null;
  }
  const reduced = Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  );
  if (reduced) {
    root.removeAttribute('data-theme-switching');
    return;
  }
  root.setAttribute('data-theme-switching', '');
  themeSwitchTimer = window.setTimeout(() => {
    root.removeAttribute('data-theme-switching');
    themeSwitchTimer = null;
  }, 900);
}

export default function ThemeSlider({ placement = 'home' }) {
  const { theme, setTheme } = useTheme();
  const isBrutalist = theme === 'brutalist';

  const handleToggle = (e) => {
    const current = e.currentTarget.getAttribute('data-state') || theme;
    const next = current === 'brutalist' ? 'minimal' : 'brutalist';

    // Enable one-shot switch animation, then flip button state and root theme synchronously
    triggerThemeSwitchAnimation();
    const toggles = document.querySelectorAll('.theme-slider');
    for (const el of toggles) {
      el.setAttribute('data-state', next);
    }
    document.documentElement.setAttribute('data-theme', next);

    setTheme(next);
  };

  const placementClass =
    placement === 'menu'
      ? 'theme-slider--menu'
      : placement === 'district-inline'
      ? 'theme-slider--inline'
      : placement === 'district'
      ? 'theme-slider--fixed theme-slider--district-top'
      : 'theme-slider--fixed theme-slider--home';

  return (
    <button
      type="button"
      data-state={theme}
      data-surface=""
      style={{ '--i': 0 }}
      aria-label="Theme"
      aria-pressed={isBrutalist}
      onClick={handleToggle}
      className={`theme-slider ${placementClass}`}
    >
      <span className="theme-slider-thumb" aria-hidden="true" />
      <span className="theme-slider-icons" aria-hidden="true">
        <span className="theme-slider-icon-slot theme-slider-icon-sun">
          <Sun size={14} strokeWidth={2} />
        </span>
        <span className="theme-slider-icon-slot theme-slider-icon-moon">
          <Moon size={14} strokeWidth={2} />
        </span>
      </span>
    </button>
  );
}
