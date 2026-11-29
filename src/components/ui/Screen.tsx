// Page wrapper for v2 screens. The .gk-screen class switches the page to the
// dark palette (see globals.css); old v1 screens without it stay light.

import type { ReactNode } from "react";

export function Screen({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <main
      className={`gk-screen mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),24px)] text-gk-text ${className}`.trim()}
    >
      {children}
    </main>
  );
}
