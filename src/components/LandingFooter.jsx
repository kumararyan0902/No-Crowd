import { useTheme } from '../theme/ThemeContext.jsx';

const STYLES = {
  minimal: {
    footerClass: 'z-20 pointer-events-none',
    footerStyle: {
      position: 'fixed',
      bottom: '3.5rem',
      left: '50%',
      transform: 'translateX(-50%)',
      textAlign: 'center',
    },
    headingStyle: {
      fontFamily: 'var(--min-font-wordmark)',
      fontWeight: 700,
      fontSize: 'clamp(1.75rem, 2.4vw, 2.25rem)',
      textTransform: 'uppercase',
      letterSpacing: '0.3em',
      paddingLeft: '0.3em',
      color: 'var(--min-text)',
      lineHeight: 1,
    },
    navClass:
      'mt-[0.75rem] flex items-center justify-center gap-[0.625rem] text-[0.78125rem] font-normal text-[#6E6E77] whitespace-nowrap',
    portfolioLinkClass: 'text-[#6E6E77] hover:text-[#D4D4D8]',
    separatorClass: 'text-[0.625rem] text-[#3F3F46]',
    linkedInLinkClass: 'text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center',
    whatsAppLinkClass: 'text-[#8E8E93] hover:text-[#F4F4F5] flex items-center',
    aboutBtnClass:
      'text-[#6E6E77] hover:text-[#D4D4D8] cursor-pointer bg-transparent border-none p-0 font-normal',
  },
  brutalist: {
    footerClass: 'z-20 pointer-events-none',
    footerStyle: {
      position: 'fixed',
      bottom: '2.5rem',
      left: '50%',
      transform: 'translateX(-50%)',
      textAlign: 'center',
    },
    headingStyle: {
      fontFamily: 'var(--font-display)',
      fontWeight: 400,
      fontSize: '1.375rem',
      letterSpacing: '0.375rem',
      paddingLeft: '0.375rem',
      color: 'var(--cream)',
      lineHeight: 1,
    },
    navClass: '',
    portfolioLinkClass: '',
    separatorClass: '',
    linkedInLinkClass: '',
    whatsAppLinkClass: '',
    aboutBtnClass: '',
  },
};

export default function LandingFooter({ visible, onOpenAbout }) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  if (!visible) return null;

  const preventNav = (e) => {
    e.preventDefault();
  };

  return (
    <footer style={s.footerStyle} className={s.footerClass}>
      <h1 style={s.headingStyle} className="whitespace-nowrap m-0">
        NO CROWD.
      </h1>
    </footer>
  );
}
