"use client";

// The frame of every owner section: title, actions, the "couldn't refresh"
// line, and the loading / error states before the first data arrives.

import type { ReactNode } from "react";
import Link from "next/link";
import { Button, EmptyState, Icon, NavBar, Screen, Skeleton } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { useOwner, type Feed } from "./OwnerContext";

interface OwnerFrameProps {
  title: string;
  subtitle?: ReactNode;
  /** Section controls such as the report period. */
  controls?: ReactNode;
  children: (feed: Feed) => ReactNode;
}

export default function OwnerFrame({ title, subtitle, controls, children }: OwnerFrameProps) {
  const { t } = useLang();
  const { feed, failed, refresh } = useOwner();
  return (
    // Bottom padding keeps the last row clear of the phone's tab bar.
    <Screen wide className="gap-5 overflow-x-clip pb-[calc(env(safe-area-inset-bottom)+96px)] lg:pb-10">
      <NavBar
        title={title}
        subtitle={subtitle}
        controls={controls}
        trailing={
          <>
            {feed?.isSample && (
              <span className="rounded-full border border-gk-muted px-3 py-1 text-caption text-gk-subtle max-sm:hidden">
                {t("sample.name")}
              </span>
            )}
            <Link
              href="/settings"
              aria-label={t("settings.title")}
              className="inline-flex size-12 items-center justify-center rounded-full text-gk-subtle transition-colors hover:bg-gk-surface hover:text-gk-text lg:hidden"
            >
              <Icon name="gear" size={24} />
            </Link>
          </>
        }
      />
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
      {!feed && !failed && <LoadingBlocks label={t("common.loading")} />}
      {feed && failed && (
        <p role="status" className="-mt-3 text-caption text-gk-yellow">
          {t("err.staleData")}
        </p>
      )}
      {feed && children(feed)}
    </Screen>
  );
}

/** The shape of a section in grey while its data loads, so nothing jumps. */
export function LoadingBlocks({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[5.25rem]" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-64 lg:col-span-2" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}
