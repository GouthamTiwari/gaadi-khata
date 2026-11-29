// Rounded surface card. `as` lets a card be a section, article, li, etc.

import type { ElementType, HTMLAttributes } from "react";

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  /** "surface" (default) sits on the ink page; "raised" sits on a surface. */
  tone?: "surface" | "raised";
  padded?: boolean;
}

export function Card({ as: Tag = "div", tone = "surface", padded = true, className = "", ...rest }: CardProps) {
  const bg = tone === "raised" ? "bg-gk-raised" : "bg-gk-surface";
  return (
    <Tag
      className={`rounded-gk-card ${bg} ${padded ? "p-4 sm:p-5" : ""} shadow-gk-soft ${className}`.trim()}
      {...rest}
    />
  );
}
