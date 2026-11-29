// iOS Settings-style grouped list: <ListGroup> is the rounded card with an
// optional header and footer, <ListRow> is one row (a link, a button or plain).
// Rows are separated by a hairline that starts after the icon, like iOS.

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export interface ListGroupProps {
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function ListGroup({ header, footer, children, className = "" }: ListGroupProps) {
  return (
    <section className={className}>
      {header && <h2 className="mb-2 px-4 text-callout font-medium text-gk-subtle">{header}</h2>}
      <ul className="overflow-hidden rounded-gk-card bg-gk-surface">{children}</ul>
      {footer && <p className="mt-2 px-4 text-caption text-gk-subtle">{footer}</p>}
    </section>
  );
}

interface RowBase {
  label: ReactNode;
  /** Second line under the label. */
  detail?: ReactNode;
  /** Text at the trailing edge, e.g. the current value. */
  value?: ReactNode;
  icon?: IconName;
  /** Tints the icon tile and label (destructive rows such as "Sign out"). */
  tone?: "default" | "destructive";
  /** Shows a check mark at the trailing edge (picker rows). */
  selected?: boolean;
  /** BCP-47 tag when the label is in a different language from the page (native language names). */
  lang?: string;
  trailing?: ReactNode;
}

export type ListRowProps = RowBase &
  (
    | { href: string; onClick?: never; disabled?: never }
    | { onClick: () => void; href?: never; disabled?: boolean }
    | { href?: undefined; onClick?: undefined; disabled?: never }
  );

const ROW =
  "flex min-h-14 w-full items-stretch gap-3 ps-4 text-start transition-colors duration-150";

export function ListRow(props: ListRowProps) {
  const { label, detail, value, icon, tone = "default", selected, lang, trailing } = props;
  const destructive = tone === "destructive";
  const interactive = props.href !== undefined || props.onClick !== undefined;

  const body = (
    <>
      {icon && (
        <span
          className={`inline-flex size-8 shrink-0 self-center items-center justify-center rounded-[9px] ${
            destructive ? "bg-gk-red/15 text-gk-red" : "bg-gk-raised text-gk-text"
          }`}
        >
          <Icon name={icon} size={19} />
        </span>
      )}
      <span className="flex min-w-0 flex-1 items-center gap-3 border-b border-gk-muted/40 py-3 pe-4 group-last:border-b-0">
        <span className="min-w-0 flex-1">
          <span lang={lang} className={`block break-words text-body ${destructive ? "text-gk-red" : "text-gk-text"}`}>
            {label}
          </span>
          {detail && <span className="mt-0.5 block break-words text-callout text-gk-subtle">{detail}</span>}
        </span>
        {value != null && <span className="shrink-0 text-body text-gk-subtle">{value}</span>}
        {trailing}
        {selected && <Icon name="check" size={22} strokeWidth={2.4} className="text-gk-text" />}
        {props.href !== undefined && <Icon name="chevron" size={18} className="text-gk-muted" />}
      </span>
    </>
  );

  const hover = interactive ? "hover:bg-gk-raised/50 active:bg-gk-raised" : "";

  return (
    // group-last needs the li to be the "group"; the separator hides on the last row.
    <li className="group">
      {props.href !== undefined ? (
        <Link href={props.href} className={`${ROW} ${hover}`}>
          {body}
        </Link>
      ) : props.onClick !== undefined ? (
        <button
          type="button"
          onClick={props.onClick}
          disabled={props.disabled}
          aria-pressed={selected === undefined ? undefined : selected}
          className={`${ROW} ${hover} disabled:opacity-40`}
        >
          {body}
        </button>
      ) : (
        <div className={ROW}>{body}</div>
      )}
    </li>
  );
}
