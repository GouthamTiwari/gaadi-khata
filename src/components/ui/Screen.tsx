// Page wrapper for every screen. Phones get one column; `wide` screens (the
// owner's) use the room a laptop has.

import type { ReactNode } from "react";

interface ScreenProps {
  children: ReactNode;
  className?: string;
  wide?: boolean;
  /** The owner's tab bar covers the bottom on phones: leave room, so the last thing can be scrolled clear of it. */
  tabBar?: boolean;
}

export function Screen({ children, className = "", wide = false, tabBar = false }: ScreenProps) {
  const bottom = tabBar
    ? "pb-[calc(env(safe-area-inset-bottom)+104px)] lg:pb-10"
    : "pb-[max(env(safe-area-inset-bottom),24px)]";
  return (
    <main
      className={`gk-screen mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[max(env(safe-area-inset-top),16px)] text-gk-text ${bottom} ${wide ? "md:max-w-3xl md:px-6 lg:max-w-6xl lg:px-8 lg:pt-6" : ""} ${className}`.trim()}
    >
      {children}
    </main>
  );
}
