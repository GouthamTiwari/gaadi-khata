// The Gaadi Khata mark: a truck whose load is a voice. Same drawing as src/app/icon.svg.

export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 34 34" width={size} height={size} aria-hidden focusable="false" className="shrink-0">
      {/* Classic blue; bahi red through --gk-brand. */}
      <rect width="34" height="34" rx="9" fill="var(--gk-brand, #2f7cab)" />
      <path d="M6 9.5A1.5 1.5 0 0 1 7.5 8h11A1.5 1.5 0 0 1 20 9.5V22H6z" fill="#fff" />
      <path d="M21.5 12.5h3a1.5 1.5 0 0 1 1.2.6l1.9 2.6a1.5 1.5 0 0 1 .3.9V22h-6.4z" fill="#fff" fillOpacity=".82" />
      <path d="M9.8 13.4v3.2M13 11.4v7.2M16.2 13.4v3.2" stroke="var(--gk-logo-ink, #1f5f86)" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="11" cy="22.6" r="2.6" fill="#fff" stroke="var(--gk-logo-ink, #1f5f86)" strokeWidth="1.6" />
      <circle cx="22.8" cy="22.6" r="2.6" fill="#fff" stroke="var(--gk-logo-ink, #1f5f86)" strokeWidth="1.6" />
    </svg>
  );
}
