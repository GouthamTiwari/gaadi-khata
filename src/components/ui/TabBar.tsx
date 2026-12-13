"use client";

// Bottom tab bar for phones (the owner's sections; laptops get the sidebar instead).
// Frosted surface, padded for the iPhone home indicator.
// Every page reads the language cookie, so pages are rendered per request: the tabs ask
// for the whole page ahead (prefetch), and a tapped tab lights up at once.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "./Icon";
import { activeTab, shownTab } from "./nav-logic";

export interface TabItem {
  href: string;
  label: string;
  icon: IconName;
}

/** The tab to light up, and the tap handler that lights a tab before its page arrives. */
export function useTabs(items: readonly TabItem[]): { activeHref: string | null; tap: (href: string) => void } {
  const path = usePathname() ?? "";
  const [tapped, setTapped] = useState<{ href: string; from: string } | null>(null);
  return { activeHref: shownTab(activeTab(items, path), tapped, path), tap: (href) => setTapped({ href, from: path }) };
}

export function TabBar({ items, label }: { items: readonly TabItem[]; label: string }) {
  const { activeHref, tap } = useTabs(items);
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-gk-muted/40 bg-gk-surface/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      <ul className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const active = item.href === activeHref;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                prefetch
                onClick={() => tap(item.href)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[0.75rem] font-medium transition-colors duration-150 ${
                  active ? "text-gk-sky" : "text-gk-subtle"
                }`}
              >
                <Icon name={item.icon} size={24} strokeWidth={active ? 2.2 : 1.8} />
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
