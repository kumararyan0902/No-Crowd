export default function CrowdLegend() {
  return (
    <div
      aria-label="Crowd level legend"
      className="mobile-legend-pill fixed lg:bottom-[16px] lg:left-[16px] z-20 inline-flex items-center gap-[8px] pointer-events-none select-none text-[14px] lg:text-[12px]"
      style={{
        background: 'rgba(25, 25, 29, 0.92)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        borderRadius: '10px',
        padding: '6px 12px',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)',
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        fontWeight: 500,
        color: '#D4D4D8',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: '8px',
          height: '8px',
          borderRadius: '9999px',
          backgroundColor: '#86EFAC',
        }}
      />
      <span>Calm</span>
      <span aria-hidden="true" style={{ color: '#71717A' }}>
        →
      </span>
      <span
        aria-hidden="true"
        style={{
          width: '8px',
          height: '8px',
          borderRadius: '9999px',
          backgroundColor: '#E879F9',
        }}
      />
      <span>Busy</span>
    </div>
  );
}
