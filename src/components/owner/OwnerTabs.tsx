"use client";

// The owner's bottom tab bar: Today, Ledger, Fleet, Settings.

import { TabBar, type TabItem } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";

export default function OwnerTabs() {
  const { t } = useLang();
  const items: TabItem[] = [
    { href: "/owner", label: t("tab.today"), icon: "calendar" },
    { href: "/owner/ledger", label: t("tab.ledger"), icon: "list" },
    { href: "/owner/fleet", label: t("tab.fleet"), icon: "truck" },
    { href: "/settings", label: t("tab.settings"), icon: "gear" },
  ];
  return <TabBar items={items} label={t("app.name")} />;
}
