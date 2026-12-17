export default function LandingFooter({ visible }) {
  if (!visible) return null;

  return (
    <footer
      style={{
        position: 'fixed',
        bottom: '40px',
        left: '50%',
        transform: 'translateX(-50%)',
        textAlign: 'center',
      }}
      className="z-20 pointer-events-none"
    >
      <h1
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 400,
          fontSize: '22px',
          letterSpacing: '6px',
          paddingLeft: '6px',
          color: 'var(--cream)',
          lineHeight: 1,
        }}
        className="whitespace-nowrap m-0"
      >
        NO CROWD.
      </h1>
    </footer>
  );
}
