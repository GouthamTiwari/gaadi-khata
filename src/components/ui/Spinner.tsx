// Activity indicator. With a label it is announced (role="status"); without one it is decorative.

export interface SpinnerProps {
  size?: number;
  /** Spoken text such as "Loading…", in the user's language. */
  label?: string;
  className?: string;
}

export function Spinner({ size = 24, label, className = "" }: SpinnerProps) {
  return (
    <span
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`inline-flex shrink-0 ${className}`.trim()}
    >
      {/* Under reduced motion the ring just stands still: still a clear "busy" sign. */}
      <svg viewBox="0 0 24 24" width={size} height={size} className="animate-gk-spin" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    </span>
  );
}
