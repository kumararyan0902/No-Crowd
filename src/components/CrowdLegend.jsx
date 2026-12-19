export default function CrowdLegend() {
  return (
    <div
      aria-label="Crowd level legend"
      className="mobile-legend-pill nc-lift fixed lg:bottom-[16px] lg:left-[16px] z-20 inline-flex items-center gap-[10px] pointer-events-none select-none"
      style={{
        padding: '6px 12px',
        fontFamily: 'var(--font-mono)',
        fontWeight: 500,
        fontSize: '12px',
        textTransform: 'uppercase',
        letterSpacing: '1px',
        lineHeight: 1.2,
        color: 'var(--cream)',
      }}
    >
      <span>Calm</span>
      <span
        aria-hidden="true"
        style={{
          display: 'inline-block',
          width: '64px',
          height: '10px',
          background: 'linear-gradient(90deg, var(--calm) 0 33.33%, var(--moderate) 33.33% 66.66%, var(--busy) 66.66% 100%)',
          flexShrink: 0,
        }}
      />
      <span>Busy</span>
    </div>
  );
}
