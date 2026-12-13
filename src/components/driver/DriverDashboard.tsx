"use client";

// The driver's idle dashboard around the mic: a trip + cash strip above it and
// today's spend, diesel and recent entries below it. Read-only: it never
// touches the voice capture or dialogue (DriverScreen owns those) and only
// re-reads GET /api/driver/overview when the screen's balance info changes.

import { useEffect, useRef, useState } from "react";
import { BarList, clockTime, Icon, Meter, Panel, PhotoThumb, SectionLabel } from "@/components/ui";
import { mergeBills } from "@/lib/bills";
import { share } from "@/lib/dashboard";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { cashStanding, formatInr } from "@/lib/money";
import type { DriverOverview, RecentEntry } from "@/lib/overview";
import { CATEGORY_ICON, categoryKey, paymentKey } from "./labels";

/** A row of the list: one entry, or one bill paid more than one way (with its parts). */
export type RecentRowEntry = RecentEntry & { parts?: RecentEntry[] };

/** Loads the overview, again whenever `refreshKey` changes (a save, a cancel, a new trip). */
export function useDriverOverview(refreshKey: unknown): DriverOverview | null {
  const [data, setData] = useState<DriverOverview | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/driver/overview", { cache: "no-store", signal: ctrl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<DriverOverview>) : null))
      .then((d) => {
        if (d) setData(d);
      })
      .catch(() => {
        /* keep the last numbers; the balance header shows the stale-data note */
      });
    return () => ctrl.abort();
  }, [refreshKey]);
  return data;
}

/**
 * Trip line (from → to, km, day N) and the cash card. The cash is never shown
 * as a negative number: below zero it reads "Owner owes you ₹X" in amber with
 * a one-line hint. The bar is advance vs what the driver paid himself; owner-paid
 * (FASTag/card/bank) and credit spends sit on their own small lines.
 */
export function DriverTopStrip({
  data,
  cashInr,
  placeholder,
  fallbackTrip,
}: {
  data: DriverOverview | null;
  /** The live cash with the driver from DriverScreen (updates the moment an entry saves). */
  cashInr: number | null;
  /** Shown instead of an amount while loading ("…") or with no trip ("—"). */
  placeholder: string;
  fallbackTrip: { from: string; to: string } | null;
}) {
  const { t } = useLang();
  const trip = data?.trip;
  const totals = data?.totals;
  const spentShare = totals ? share(totals.spentInr, totals.advanceInr) : 0;
  const from = trip?.fromCity ?? fallbackTrip?.from;
  const to = trip?.toCity ?? fallbackTrip?.to;
  const standing = cashInr === null ? null : cashStanding(cashInr);
  const owed = standing?.kind === "owner_owes";

  return (
    <Panel aria-label={t("driver.balance")} className="mt-4 flex flex-col gap-4">
      {from && to && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-callout">
          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-gk-text">
            <bdi className="truncate">{from}</bdi>
            <Icon name="arrow" size={15} className="shrink-0 text-gk-subtle" />
            <bdi className="truncate">{to}</bdi>
          </span>
          {trip && (
            <span className="text-gk-subtle tabular-nums">
              · {t("dash.km", { km: trip.distanceKm })} · {t("dash.day", { day: trip.day })}
            </span>
          )}
        </div>
      )}

      <div>
        <p className="text-callout text-gk-subtle" data-testid="driver-balance-label">
          {t(owed ? "cash.ownerOwesYou" : "driver.balance")}
        </p>
        <p
          data-testid="driver-balance"
          className={`mt-1 text-[clamp(2.25rem,12vw,3rem)] font-semibold leading-none tracking-tight tabular-nums transition-colors duration-300 motion-reduce:transition-none ${
            owed ? "text-gk-yellow" : "text-gk-text"
          }`}
        >
          {standing ? formatInr(standing.amountInr) : placeholder}
        </p>
        {owed && standing && (
          <p className="mt-1.5 text-callout text-gk-subtle tabular-nums">
            {t("cash.overHint", { amount: formatInr(standing.amountInr) })}
          </p>
        )}
      </div>

      {totals && (
        <div className="flex flex-col gap-2">
          <Meter value={spentShare} tone={totals.leftInr < 0 ? "warn" : "default"} />
          <dl className="grid grid-cols-3 gap-2 text-caption">
            <Figure label={t("trip.advance")} value={formatInr(totals.advanceInr)} />
            <Figure label={t("dash.spent")} value={formatInr(totals.spentInr)} />
            {/* Over the advance, nothing is left (₹0); what the owner owes is the big number above. */}
            <Figure label={t("dash.left")} value={formatInr(Math.max(0, totals.leftInr))} />
          </dl>
          {(totals.ownerPaidInr > 0 || totals.creditInr > 0) && (
            <dl className="flex flex-col gap-1 border-t border-gk-text/[0.06] pt-2 text-caption">
              {totals.ownerPaidInr > 0 && <SideLine label={t("cash.paidByOwner")} value={formatInr(totals.ownerPaidInr)} />}
              {totals.creditInr > 0 && <SideLine label={t("cash.onCredit")} value={formatInr(totals.creditInr)} />}
            </dl>
          )}
        </div>
      )}
    </Panel>
  );
}

/** A small "label … ₹amount" line under the cash bar (money that did not come from the driver). */
function SideLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      <dt className="truncate text-gk-subtle">{label}</dt>
      <dd className="shrink-0 font-semibold tabular-nums text-gk-text">{value}</dd>
    </div>
  );
}

function Figure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-gk-subtle">{label}</dt>
      <dd className={`truncate text-callout font-semibold tabular-nums ${tone ?? "text-gk-text"}`}>{value}</dd>
    </div>
  );
}

/** How many entries show before "Show all". */
const FIRST_ROWS = 5;

interface DriverDetailsProps {
  data: DriverOverview | null;
  /** Tap on an entry (or a bill, with its parts): change or cancel it. */
  onOpen: (entry: RecentRowEntry) => void;
  disabled: boolean;
}

/** Today's spend by category and the trip's entries; tap one to change it. */
export function DriverDetails({ data, onOpen, disabled }: DriverDetailsProps) {
  const { t, lang } = useLang();
  const [all, setAll] = useState(false);
  if (!data || !data.trip) return null;
  const { today } = data;
  // The parts of one bill are one row, as on the confirm screen.
  const recent: RecentRowEntry[] = mergeBills(data.recent);
  const top = today.byCategory[0]?.amountInr ?? 0;
  const bcp47 = langInfo(lang).bcp47;

  return (
    <div className="mt-2 flex flex-col gap-3">
      <Panel aria-labelledby="dash-today" className="flex flex-col gap-3">
        <SectionLabel
          id="dash-today"
          trailing={<span className="text-body font-semibold tabular-nums">{formatInr(today.spentInr)}</span>}
        >
          {t("owner.spentToday")}
        </SectionLabel>
        {today.byCategory.length === 0 ? (
          <p className="text-callout text-gk-subtle">{t("dash.nothingToday")}</p>
        ) : (
          <BarList
            label={t("dash.byCategory")}
            rows={today.byCategory.map((c) => ({
              key: c.category,
              icon: CATEGORY_ICON[c.category] ?? "receipt",
              label: t(categoryKey(c.category)),
              value: formatInr(c.amountInr),
              share: share(c.amountInr, top),
            }))}
          />
        )}
      </Panel>

      <Panel aria-labelledby="dash-recent" className="flex flex-col gap-1">
        <SectionLabel id="dash-recent">{t("dash.recent")}</SectionLabel>
        {recent.length === 0 ? (
          <p className="pt-1 text-callout text-gk-subtle">{t("dash.noEntries")}</p>
        ) : (
          <>
            <p className="text-caption text-gk-subtle">{t("edit.hint")}</p>
            <ul>
              {recent.slice(0, all ? undefined : FIRST_ROWS).map((e) => (
                <RecentRow key={e.id} entry={e} bcp47={bcp47} onOpen={onOpen} disabled={disabled} />
              ))}
            </ul>
            {!all && recent.length > FIRST_ROWS && (
              <button type="button" onClick={() => setAll(true)} className="min-h-12 self-center px-4 text-callout font-medium text-gk-sky">
                {t("report.all")} ({recent.length})
              </button>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}

function RecentRow({ entry, bcp47, onOpen, disabled }: { entry: RecentRowEntry; bcp47: string } & Pick<DriverDetailsProps, "onOpen" | "disabled">) {
  const { t } = useLang();
  const qty = entry.quantity && entry.unit ? ` · ${entry.quantity} ${entry.unit === "litre" ? "L" : entry.unit}` : "";
  const paid = entry.parts && entry.parts.length > 1 ? entry.parts.map((p) => `${formatInr(p.amount_inr)} ${t(paymentKey(p.payment_mode))}`).join(" + ") : "";
  return (
    <li className="relative flex min-h-16 items-center gap-3 border-b border-gk-text/[0.06] last:border-b-0">
      {/* The whole row opens the entry; the photo and ▶ lie on top of it. */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onOpen(entry)}
        aria-label={`${t("edit.title")}: ${t(categoryKey(entry.category))}, ${formatInr(entry.amount_inr)}`}
        className="absolute inset-0 -mx-2 rounded-[12px] transition-colors hover:bg-gk-raised/40 active:bg-gk-raised/60"
      />
      <span className="pointer-events-none relative inline-flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-gk-raised text-gk-text">
        <Icon name={CATEGORY_ICON[entry.category] ?? "receipt"} size={19} />
      </span>
      <span className="pointer-events-none relative min-w-0 flex-1">
        <span className="block truncate text-body">{t(categoryKey(entry.category))}</span>
        <span className="block text-caption text-gk-subtle tabular-nums" dir="auto">
          {clockTime(entry.created_at, bcp47)}
          {qty}
        </span>
        {paid && (
          <span className="block truncate text-caption text-gk-subtle tabular-nums" dir="auto">
            {paid}
          </span>
        )}
      </span>
      <span className="relative flex shrink-0 items-center gap-1 empty:hidden">
        {entry.audioUrl && <ClipButton url={entry.audioUrl} />}
        {entry.photoUrl && <PhotoThumb src={entry.photoUrl} label={t("photo.bill")} className="size-12" />}
      </span>
      <span className="pointer-events-none relative min-w-16 shrink-0 text-end text-body font-semibold tabular-nums">{formatInr(entry.amount_inr)}</span>
    </li>
  );
}

/** ▶ / ■ for one saved voice clip (the driver may play only his own, the server checks). */
function ClipButton({ url }: { url: string }) {
  const { t } = useLang();
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);

  function toggle() {
    if (playing) {
      audio.current?.pause();
      setPlaying(false);
      return;
    }
    audio.current?.pause();
    const el = new Audio(url);
    audio.current = el;
    el.onended = () => setPlaying(false);
    el.onerror = () => setPlaying(false);
    setPlaying(true);
    el.play().catch(() => setPlaying(false));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t(playing ? "ledger.stop" : "ledger.play")}
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-full text-gk-subtle hover:bg-gk-raised hover:text-gk-text"
    >
      <Icon name={playing ? "stop" : "play"} size={20} />
    </button>
  );
}
