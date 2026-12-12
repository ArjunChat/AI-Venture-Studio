export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="vos-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4f8cff" />
          <stop offset="1" stopColor="#9b7bff" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#0b111d" stroke="url(#vos-g)" strokeWidth="1.5" />
      <path d="M9 10l7 13 7-13" fill="none" stroke="url(#vos-g)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16" cy="9" r="1.6" fill="#d6bd86" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="leading-none">
        <span className="block text-[15px] font-semibold tracking-tight text-ink">VentureOS</span>
        <span className="block pt-0.5 text-[10px] uppercase tracking-[0.2em] text-gold-muted">Studio Command</span>
      </span>
    </span>
  );
}
