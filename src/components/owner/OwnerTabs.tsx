"use client";

// The owner's sections: a bottom tab bar on phones, a sidebar on laptops.

import Link from "next/link";
import { Icon, LogoMark, TabBar, useTabs, type TabItem } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";

export default function OwnerTabs({ fleetName }: { fleetName?: string }) {
  const { t } = useLang();
  const items: TabItem[] = [
    { href: "/owner", label: t("tab.today"), icon: "home" },
    { href: "/owner/map", label: t("tab.map"), icon: "map" },
    { href: "/owner/ledger", label: t("tab.ledger"), icon: "list" },
    { href: "/owner/reports", label: t("tab.reports"), icon: "chart" },
    { href: "/owner/fleet", label: t("tab.fleet"), icon: "truck" },
  ];
  return (
    <div className="gk-no-print">
      <TabBar items={items} label={t("app.name")} />
      <Sidebar items={items} settings={{ href: "/settings", label: t("settings.title"), icon: "gear" }} fleetName={fleetName} />
    </div>
  );
}

function Sidebar({ items, settings, fleetName }: { items: TabItem[]; settings: TabItem; fleetName?: string }) {
  const { t } = useLang();
  const { activeHref: active, tap } = useTabs([...items, settings]);
  return (
    <aside className="fixed inset-y-0 start-0 z-30 hidden w-60 flex-col border-e border-gk-text/[0.08] bg-gk-surface/60 px-3 py-5 lg:flex">
      <div className="mb-6 flex items-center gap-3 px-2">
        <LogoMark size={36} />
        <div className="min-w-0">
          <p className="truncate text-body font-semibold leading-tight">{t("app.name")}</p>
          {fleetName && <p className="truncate text-caption text-gk-subtle">{fleetName}</p>}
        </div>
      </div>
      <nav aria-label={t("app.name")} className="flex flex-1 flex-col gap-1">
        {items.map((i) => (
          <SideLink key={i.href} item={i} active={i.href === active} onTap={tap} />
        ))}
        <div className="mt-auto">
          <SideLink item={settings} active={settings.href === active} onTap={tap} />
        </div>
      </nav>
    </aside>
  );
}

function SideLink({ item, active, onTap }: { item: TabItem; active: boolean; onTap: (href: string) => void }) {
  return (
    <Link
      href={item.href}
      prefetch
      onClick={() => onTap(item.href)}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-12 items-center gap-3 rounded-[12px] px-3 text-callout font-medium transition-colors duration-150 ${
        active ? "bg-gk-raised text-gk-text" : "text-gk-subtle hover:bg-gk-raised/50 hover:text-gk-text"
      }`}
    >
      <Icon name={item.icon} size={21} className={active ? "text-gk-sky" : ""} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}
