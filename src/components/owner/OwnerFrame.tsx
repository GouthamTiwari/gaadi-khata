"use client";

// The frame of every owner tab: large title, a quiet "couldn't refresh" line,
// and the loading / error states before the first data arrives.

import type { ReactNode } from "react";
import { Button, EmptyState, NavBar, Screen, Spinner } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { useOwner, type Feed } from "./OwnerContext";

interface OwnerFrameProps {
  title: string;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  children: (feed: Feed) => ReactNode;
}

export default function OwnerFrame({ title, subtitle, trailing, children }: OwnerFrameProps) {
  const { t } = useLang();
  const { feed, failed, refresh } = useOwner();
  return (
    // Bottom padding keeps the last row clear of the tab bar.
    <Screen className="gap-5 overflow-x-hidden pb-[calc(env(safe-area-inset-bottom)+96px)]">
      <NavBar title={title} subtitle={subtitle} trailing={trailing} />
      {!feed && failed && (
        <EmptyState
          icon="warning"
          title={t("err.loadFailed")}
          action={
            <Button variant="secondary" onClick={() => void refresh()}>
              {t("common.retry")}
            </Button>
          }
        />
      )}
      {!feed && !failed && <Spinner size={32} label={t("common.loading")} className="mt-16 self-center" />}
      {feed && failed && (
        <p role="status" className="-mt-3 text-caption text-gk-yellow">
          {t("err.staleData")}
        </p>
      )}
      {feed && children(feed)}
    </Screen>
  );
}
