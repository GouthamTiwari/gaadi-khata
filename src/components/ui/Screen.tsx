// Page wrapper for every screen. Phones get one column; `wide` screens (the
// owner's) use the room a laptop has.

import type { ReactNode } from "react";

export function Screen({ children, className = "", wide = false }: { children: ReactNode; className?: string; wide?: boolean }) {
  return (
    <main
      className={`gk-screen mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),24px)] text-gk-text ${wide ? "md:max-w-3xl md:px-6 lg:max-w-6xl lg:px-8 lg:pt-6" : ""} ${className}`.trim()}
    >
      {children}
    </main>
  );
}
