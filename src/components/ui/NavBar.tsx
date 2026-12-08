// Page header: an optional back button above a title, with actions beside the title.

import type { ReactNode } from "react";

export interface NavBarProps {
  title: ReactNode;
  /** Usually a back Button/ButtonLink with variant="plain". */
  leading?: ReactNode;
  trailing?: ReactNode;
  subtitle?: ReactNode;
  /** Wider controls (a period switch, a print button): under the title on phones, beside it on laptops. */
  controls?: ReactNode;
}

export function NavBar({ title, leading, trailing, subtitle, controls }: NavBarProps) {
  return (
    <header className="flex flex-col gap-1 pt-2 pb-2">
      {leading && <div className="-mx-2 flex min-h-12 items-center">{leading}</div>}
      <div className="flex min-h-12 flex-wrap items-start gap-x-4 gap-y-3 md:items-center">
        <div className="min-w-0 flex-1">
          <h1 className="text-title font-semibold tracking-tight text-gk-text lg:text-large-title">{title}</h1>
          {subtitle && <p className="text-callout text-gk-subtle">{subtitle}</p>}
        </div>
        {trailing && <div className="flex shrink-0 items-center gap-2 max-md:-me-2">{trailing}</div>}
        {controls && <div className="max-md:w-full">{controls}</div>}
      </div>
    </header>
  );
}
