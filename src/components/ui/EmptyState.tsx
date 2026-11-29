// Calm "nothing here yet" block: one icon, one line, one hint, optional action.

import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export interface EmptyStateProps {
  icon: IconName;
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon, title, hint, action }: EmptyStateProps) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-gk-surface text-gk-subtle">
        <Icon name={icon} size={30} />
      </span>
      <p className="text-title2 font-semibold text-gk-text">{title}</p>
      {hint && <p className="max-w-xs text-callout text-gk-subtle">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
