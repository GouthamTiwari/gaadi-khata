// Small rounded choice. With onClick it is a toggle button (aria-pressed);
// without, it is a plain label. Still 48 px tall when tappable.

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  selected?: boolean;
  icon?: IconName;
  children: ReactNode;
}

const BASE = "inline-flex items-center gap-1.5 rounded-full px-4 text-callout font-medium transition-colors duration-150";

export function Chip({ selected = false, icon, children, onClick, className = "", ...rest }: ChipProps) {
  const look = selected ? "bg-gk-text text-gk-ink" : "bg-gk-raised text-gk-text";
  const content = (
    <>
      {icon && <Icon name={icon} size={18} />}
      <span>{children}</span>
    </>
  );
  if (!onClick) return <span className={`${BASE} min-h-8 ${look} ${className}`.trim()}>{content}</span>;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`${BASE} min-h-12 ${look} active:scale-[0.97] disabled:opacity-40 ${className}`.trim()}
      {...rest}
    >
      {content}
    </button>
  );
}
