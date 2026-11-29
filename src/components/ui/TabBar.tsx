"use client";

// Bottom tab bar for phones (owner: Today, Ledger, Fleet, Settings).
// Frosted surface, padded for the iPhone home indicator.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";
import { activeTab } from "./nav-logic";

export interface TabItem {
  href: string;
  label: string;
  icon: IconName;
}

export function TabBar({ items, label }: { items: readonly TabItem[]; label: string }) {
  const path = usePathname() ?? "";
  const activeHref = activeTab(items, path);
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-gk-muted/40 bg-gk-surface/80 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
    >
      <ul className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const active = item.href === activeHref;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-caption font-medium ${
                  active ? "text-gk-text" : "text-gk-subtle"
                }`}
              >
                <Icon name={item.icon} size={24} strokeWidth={active ? 2.2 : 1.8} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
