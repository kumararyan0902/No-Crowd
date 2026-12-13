export default function LandingFooter({ visible, onOpenAbout }) {
  if (!visible) return null;

  const preventNav = (e) => {
    e.preventDefault();
  };

  return (
    <footer
      style={{
        position: 'fixed',
        bottom: '36px',
        left: '50%',
        transform: 'translateX(-50%)',
        textAlign: 'center',
      }}
      className="z-20 pointer-events-auto"
    >
      <h1
        style={{
          fontFamily: "'Montserrat', sans-serif",
          fontWeight: 700,
          fontSize: '20px',
          letterSpacing: '0.24em',
          paddingLeft: '0.24em',
          color: '#F4F4F5',
          lineHeight: 1,
        }}
        className="whitespace-nowrap m-0"
      >
        NO CROWD.
      </h1>

      <nav
        aria-label="Footer links"
        className="mt-[12px] flex items-center justify-center gap-[10px] text-[12.5px] font-normal text-[#6E6E77] whitespace-nowrap"
      >
        <a
          href="#"
          onClick={preventNav}
          className="text-[#6E6E77] hover:text-[#D4D4D8]"
        >
          Portfolio
        </a>

        <span aria-hidden="true" className="text-[10px] text-[#3F3F46]">
          •
        </span>

        <a
          href="#"
          onClick={preventNav}
          aria-label="LinkedIn"
          title="LinkedIn"
          className="text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <circle cx="4.98" cy="5" r="2.1" />
            <rect x="3.1" y="9" width="3.75" height="12" rx="0.4" />
            <path d="M10.1 9h3.65v1.64h.05c.51-.96 1.75-1.98 3.61-1.98 3.86 0 4.58 2.54 4.58 5.84V21h-3.8v-5.6c0-1.34-.03-3.05-1.86-3.05-1.86 0-2.15 1.45-2.15 2.95V21H10.1V9z" />
          </svg>
        </a>

        <a
          href="#"
          onClick={preventNav}
          aria-label="WhatsApp"
          title="WhatsApp"
          className="text-[#8E8E93] hover:text-[#F4F4F5] flex items-center"
        >
          <svg
            width="13.5"
            height="13.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 21l1.65 -3.8a9 9 0 1 1 3.4 2.9l-5.05 .9" />
            <path d="M9 10a.5 .5 0 0 0 1 0v-1a.5 .5 0 0 0 -1 0v1a5 5 0 0 0 5 5h1a.5 .5 0 0 0 0 -1h-1a.5 .5 0 0 0 0 1" />
          </svg>
        </a>

        <span aria-hidden="true" className="text-[10px] text-[#3F3F46]">
          •
        </span>

        <button
          type="button"
          onClick={onOpenAbout}
          className="text-[#6E6E77] hover:text-[#D4D4D8] cursor-pointer bg-transparent border-none p-0 font-normal"
        >
          About Us
        </button>
      </nav>
    </footer>
  );
}
