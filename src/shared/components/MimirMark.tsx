/** Emblema do Mímir: o olho no poço da sabedoria, em moldura gótica. */
export function MimirMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="mimir-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e2c47f" />
          <stop offset="1" stopColor="#8f6f34" />
        </linearGradient>
        <radialGradient id="mimir-well" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#d8354d" />
          <stop offset="0.6" stopColor="#6b1d2b" />
          <stop offset="1" stopColor="#1c0a0f" />
        </radialGradient>
      </defs>
      <path d="M32 3 57 17v30L32 61 7 47V17z" fill="#120d0f" stroke="url(#mimir-gold)" strokeWidth="2.5" />
      <path d="M32 10 51 21v22L32 54 13 43V21z" fill="none" stroke="#6e5a33" strokeWidth="1" />
      <path d="M14 32s7-11 18-11 18 11 18 11-7 11-18 11-18-11-18-11z" fill="#0d0b0c" stroke="url(#mimir-gold)" strokeWidth="2" />
      <circle cx="32" cy="32" r="7.5" fill="url(#mimir-well)" stroke="#e2c47f" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="2.4" fill="#0d0b0c" />
      <path d="M32 3v7M32 54v7" stroke="url(#mimir-gold)" strokeWidth="2" />
    </svg>
  );
}
