import { getViridisStyleForScore } from '../utils/viridisHeatmap';

const PURI_AREA_STYLES = {
  'Busy area': {
    dotHex: '#E879F9',
    textHex: '#F0ABFC',
    badgeBg: 'rgba(232, 121, 249, 0.16)',
    badgeBorder: 'rgba(232, 121, 249, 0.45)',
  },
  'Moderately busy area': {
    dotHex: '#38BDF8',
    textHex: '#38BDF8',
    badgeBg: 'rgba(56, 189, 248, 0.16)',
    badgeBorder: 'rgba(56, 189, 248, 0.45)',
  },
  'Quiet area': {
    dotHex: '#86EFAC',
    textHex: '#86EFAC',
    badgeBg: 'rgba(134, 239, 172, 0.16)',
    badgeBorder: 'rgba(134, 239, 172, 0.45)',
  },
};

export default function HotspotCard({ hotspot, screenPoint, onClose }) {
  if (!hotspot) return null;

  const isPuriPlace = Boolean(hotspot.isPuriPlace);
  const score = isPuriPlace ? null : Number(hotspot.crowd_score);
  const viridis = isPuriPlace ? null : getViridisStyleForScore(score);
  const puriStyle = isPuriPlace
    ? PURI_AREA_STYLES[hotspot.nearby_area_label] || PURI_AREA_STYLES['Quiet area']
    : null;

  const getDesktopPosition = () => {
    if (typeof window === 'undefined' || !screenPoint) {
      return { left: '50%', top: '50%' };
    }
    const cardWidth = 280;
    const cardHeight = 116;
    const pad = 16;

    let left = screenPoint.x + 18;
    left = Math.max(pad, Math.min(window.innerWidth - cardWidth - pad, left));

    let top = screenPoint.y - 24;
    top = Math.max(76, Math.min(window.innerHeight - cardHeight - pad, top));

    return { left: `${left}px`, top: `${top}px` };
  };

  const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 640;
  const desktopStyle = getDesktopPosition();

  return (
    <div
      style={{
        background: 'rgba(18, 19, 24, 0.88)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        borderRadius: '12px',
        padding: '14px 16px',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
        ...(isDesktop ? { left: desktopStyle.left, top: desktopStyle.top } : {}),
      }}
      className="fixed z-30 bottom-[68px] left-[16px] right-[16px] sm:right-auto sm:bottom-auto sm:w-[280px] pointer-events-auto"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close hotspot card"
        className="absolute top-2.5 right-3 text-[16px] leading-none text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer bg-transparent border-none p-1"
      >
        ×
      </button>

      <h3 className="text-[15px] font-semibold text-[#F4F4F5] pr-6 leading-snug">
        {hotspot.place_name}
      </h3>

      {isPuriPlace ? (
        <>
          <p className="mt-0.5 text-[12px] text-[#A1A1AA] capitalize">
            {hotspot.place_type}
          </p>

          <p className="mt-2 text-[12px] text-[#A1A1AA] leading-snug">
            Expected, based on places nearby:
          </p>

          <div className="mt-1 flex items-center gap-2">
            <span
              style={{
                background: puriStyle.badgeBg,
                border: `1px solid ${puriStyle.badgeBorder}`,
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium leading-tight"
            >
              <span
                aria-hidden="true"
                style={{ backgroundColor: puriStyle.dotHex }}
                className="w-2 h-2 rounded-full shrink-0"
              />
              <span style={{ color: puriStyle.textHex }}>{hotspot.nearby_area_label}</span>
            </span>
          </div>
        </>
      ) : (
        <>
          <div className="mt-1.5 flex items-center gap-2 flex-wrap">
            <span
              className="text-[13px] font-semibold tabular-nums"
              style={{ color: viridis.textHex }}
            >
              {score}/100
            </span>

            <span
              style={{
                background: viridis.badgeBg,
                border: `1px solid ${viridis.badgeBorder}`,
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium leading-tight"
            >
              <span
                aria-hidden="true"
                style={{ backgroundColor: viridis.dotHex }}
                className="w-2 h-2 rounded-full shrink-0"
              />
              <span style={{ color: viridis.textHex }}>{viridis.label}</span>
            </span>
          </div>

          <p className="mt-[6px] text-[12.5px] text-[#A1A1AA] leading-snug line-clamp-2">
            {hotspot.reason}
          </p>
        </>
      )}
    </div>
  );
}
