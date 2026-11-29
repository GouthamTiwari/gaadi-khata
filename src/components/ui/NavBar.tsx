// iOS-style header: an optional small bar (back + trailing action) above a large title.

import type { ReactNode } from "react";

export interface NavBarProps {
  title: ReactNode;
  /** Usually a back Button/ButtonLink with variant="plain". */
  leading?: ReactNode;
  trailing?: ReactNode;
  subtitle?: ReactNode;
}

export function NavBar({ title, leading, trailing, subtitle }: NavBarProps) {
  return (
    <header className="flex flex-col gap-1 pt-2 pb-4">
      {(leading || trailing) && (
        <div className="-mx-2 flex min-h-12 items-center justify-between">
          <div>{leading}</div>
          <div>{trailing}</div>
        </div>
      )}
      <h1 className="text-large-title font-semibold text-gk-text">{title}</h1>
      {subtitle && <p className="text-callout text-gk-subtle">{subtitle}</p>}
    </header>
  );
}
