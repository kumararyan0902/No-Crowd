import { useState, useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useTheme } from '../theme/ThemeContext.jsx';

const kolkataExpiryFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

function formatKolkataExpiry(isoString) {
  if (!isoString) return '';
  const ms = Date.parse(String(isoString));
  if (!Number.isFinite(ms)) return '';
  return `${kolkataExpiryFormatter.format(new Date(ms))} IST`;
}

function getSafeOfficialHref(rawUrl) {
  if (typeof rawUrl !== 'string') return 'https://sachet.ndma.gov.in';
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'sachet.ndma.gov.in' &&
      !parsed.username &&
      !parsed.password
    ) {
      return parsed.href;
    }
  } catch {
    // Fallback below
  }
  return 'https://sachet.ndma.gov.in';
}

const STYLES = {
  minimal: {
    containerClass:
      'fixed z-30 pointer-events-auto rounded-[0.875rem] px-[0.875rem] py-[0.625rem]',
    containerStyle: {
      background: 'rgba(30, 24, 16, 0.94)',
      border: '1px solid rgba(234, 185, 58, 0.42)',
      boxShadow: '0 0.75rem 2rem rgba(0, 0, 0, 0.45)',
      fontFamily: 'var(--min-font-ui)',
      color: 'var(--min-text)',
    },
    iconColor: '#EAB93A',
    metaColor: 'var(--min-text-2)',
    linkColor: '#EAB93A',
    dismissClass:
      'flex items-center justify-center w-[1.75rem] h-[1.75rem] rounded-full bg-transparent border-none text-[var(--min-text-2)] hover:text-[var(--min-text)] hover:bg-white/[0.08] cursor-pointer shrink-0',
  },
  brutalist: {
    containerClass: 'fixed z-30 pointer-events-auto px-[0.875rem] py-[0.625rem]',
    containerStyle: {
      background: '#FFFFFF',
      border: '0.125rem solid #F5C542',
      borderRadius: 0,
      boxShadow: '0.25rem 0.25rem 0 0 #0A0A0A',
      fontFamily: 'var(--font-body)',
      color: 'var(--cream)',
    },
    iconColor: '#0A0A0A',
    iconBadgeStyle: {
      background: '#F5C542',
      padding: '0.1875rem',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
    },
    metaColor: 'var(--muted)',
    linkColor: '#0A0A0A',
    linkStyle: { textDecorationColor: '#F5C542', textDecorationThickness: '2px' },
    dismissClass:
      'flex items-center justify-center w-[1.75rem] h-[1.75rem] rounded-none bg-transparent border border-[#0A0A0A] text-[#0A0A0A] hover:bg-[#F2F2F2] cursor-pointer shrink-0',
  },
};

/**
 * Renders the highest-severity active NDMA SACHET warning for the current district.
 * All feed fields are rendered strictly as plain text (never HTML).
 */
export default function SachetAlertBanner({ alerts = [], districtKey = '' }) {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const [dismissedId, setDismissedId] = useState(null);

  useEffect(() => {
    setDismissedId(null);
  }, [districtKey]);

  const activeAlert = Array.isArray(alerts) && alerts.length > 0 ? alerts[0] : null;
  if (!activeAlert || activeAlert.identifier === dismissedId) return null;

  const expiryText = formatKolkataExpiry(activeAlert.expires_at);
  const href = getSafeOfficialHref(activeAlert.source_url);
  const headline = String(activeAlert.headline || activeAlert.event || '').trim();
  if (!headline) return null;

  return (
    <aside
      role="alert"
      aria-live="polite"
      data-sachet-banner="true"
      className={`${s.containerClass} sachet-alert-banner`}
      style={s.containerStyle}
    >
      <div className="flex items-start gap-[0.5rem]">
        <span style={s.iconBadgeStyle} className="shrink-0 mt-[0.125rem]">
          <AlertTriangle
            size={16}
            strokeWidth={2}
            color={s.iconColor}
            aria-hidden="true"
          />
        </span>
        <div className="min-w-0 flex-1">
          <p
            className="m-0 font-medium leading-snug break-words"
            style={{ fontSize: '0.78125rem' }}
          >
            {headline}
          </p>
          <p
            className="m-0 mt-[0.25rem] leading-snug flex flex-wrap items-center gap-x-[0.5rem] gap-y-[0.125rem]"
            style={{ fontSize: '0.6875rem', color: s.metaColor }}
          >
            {expiryText && <span>Expires {expiryText}</span>}
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 font-semibold"
              style={{ color: s.linkColor, ...(s.linkStyle || {}) }}
            >
              Source: NDMA SACHET
            </a>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDismissedId(activeAlert.identifier)}
          aria-label="Dismiss weather warning"
          className={s.dismissClass}
        >
          <X size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
