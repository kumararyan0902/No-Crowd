export default function AboutModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: '#18181B',
          border: '1px solid #27272A',
          borderRadius: '12px',
          padding: '20px 24px',
        }}
        className="w-full max-w-sm relative"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-modal-title"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close About Us modal"
          className="absolute top-4 right-4 text-[18px] leading-none text-[#8E8E93] hover:text-[#F4F4F5] cursor-pointer bg-transparent border-none p-1"
        >
          ×
        </button>

        <h2
          id="about-modal-title"
          className="text-[16px] font-semibold text-[#F4F4F5] mb-2 pr-6"
        >
          About Us
        </h2>

        <p className="text-[13.5px] text-[#A1A1AA] leading-relaxed">
          blahhh.. blah blah blah
        </p>
      </div>
    </div>
  );
}
