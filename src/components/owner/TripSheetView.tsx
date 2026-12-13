"use client";

// The trip sheet: route, every entry and the settlement on one page, made to
// print or save as a PDF (globals.css turns it dark-on-white on paper).

import { useEffect, useState, type ReactNode } from "react";
import { Button, ButtonLink, EmptyState, NavBar, Panel, PhotoThumb, Screen, SectionLabel, Skeleton } from "@/components/ui";
import { categoryKey, paymentKey } from "@/components/driver/labels";
import { api } from "@/components/ui/api";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import type { TripSheet } from "@/lib/owner-feed";
import { WhatsAppLink } from "./TripLinks";

export default function TripSheetView({ tripId }: { tripId: string }) {
  const { t } = useLang();
  // undefined = loading, null = not there (or no network)
  const [sheet, setSheet] = useState<TripSheet | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void api<TripSheet>(`/api/owner/trips/${encodeURIComponent(tripId)}`).then((res) => {
      if (live) setSheet(res.ok ? res.data : null);
    });
    return () => {
      live = false;
    };
  }, [tripId]);

  return (
    <Screen wide tabBar className="gap-5 lg:max-w-4xl">
      <NavBar
        title={t("sheet.title")}
        subtitle={sheet?.fleetName}
        leading={
          <ButtonLink href="/owner/reports" variant="plain" size="md" icon="chevron-back" className="gk-no-print">
            {t("tab.reports")}
          </ButtonLink>
        }
        controls={
          sheet ? (
            <div className="gk-no-print flex flex-wrap gap-2">
              <WhatsAppLink tripId={sheet.trip.id} />
              <Button variant="secondary" size="md" icon="printer" onClick={() => window.print()}>
                {t("sheet.print")}
              </Button>
            </div>
          ) : undefined
        }
      />
      {sheet === undefined && <Skeleton className="h-96" />}
      {sheet === null && <EmptyState icon="warning" title={t("err.loadFailed")} />}
      {sheet && <SheetBody sheet={sheet} />}
    </Screen>
  );
}

function SheetBody({ sheet }: { sheet: TripSheet }) {
  const { t, lang } = useLang();
  const { trip, settlement: s } = sheet;
  const when = new Intl.DateTimeFormat(langInfo(lang).bcp47, {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const due =
    s.due.direction === "none"
      ? t("settle.nothingDue")
      : t(s.due.direction === "driver_to_owner" ? "settle.driverReturns" : "settle.ownerPays", { amount: formatInr(s.due.amountInr) });
  const cell = "border-b border-gk-text/[0.08] py-2.5 pe-3 align-top";
  return (
    <>
      <Panel className="flex flex-col gap-4">
        <h2 className="text-title2 font-semibold">
          <bdi>{trip.fromCity}</bdi> → <bdi>{trip.toCity}</bdi>
        </h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-callout sm:grid-cols-3">
          <Fact label={t("ledger.truck")}>
            <bdi>{trip.truckName ? `${trip.truckName} · ${trip.plate}` : trip.plate}</bdi>
          </Fact>
          <Fact label={t("ledger.driver")}>{trip.driverName ?? "—"}</Fact>
          <Fact label={t("trip.distance")}>{trip.distanceKm}</Fact>
          <Fact label={t("sheet.started")}>{when.format(trip.openedAt)}</Fact>
          <Fact label={t("sheet.closed")}>{trip.closedAt === null ? "—" : when.format(trip.closedAt)}</Fact>
        </dl>
      </Panel>

      {/* No entries: just say so, without an empty table (its headers would be cut off on a phone). */}
      {sheet.entries.length === 0 ? (
        <Panel>
          <p className="text-callout text-gk-subtle">{t("dash.noEntries")}</p>
        </Panel>
      ) : (
      <Panel className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-start text-callout">
          <thead className="text-caption text-gk-subtle">
            <tr>
              {(["ledger.time", "field.category", "field.payment", "field.place"] as const).map((k) => (
                <th key={k} scope="col" className={`${cell} text-start font-medium`}>
                  {t(k)}
                </th>
              ))}
              <th scope="col" className={`${cell} pe-0 text-end font-medium`}>
                {t("field.amount")}
              </th>
            </tr>
          </thead>
          <tbody>
            {sheet.entries.map((e) => (
              <tr key={e.id} className={e.status === "cancelled" ? "text-gk-subtle line-through" : ""}>
                <td className={`${cell} whitespace-nowrap text-gk-subtle`}>{when.format(e.created_at)}</td>
                <td className={cell}>
                  {t(categoryKey(e.category))}
                  {e.quantity !== null && e.unit === "litre" ? ` · ${e.quantity} ${t("unit.litre")}` : ""}
                </td>
                <td className={cell}>{t(paymentKey(e.payment_mode))}</td>
                <td className={cell}>{e.place ?? ""}</td>
                <td className={`${cell} pe-0 text-end font-semibold tabular-nums`}>{formatInr(e.amount_inr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      )}

      <Photos title={t("pod.title")} photos={sheet.slips.map((p) => ({ src: p.url, label: `${t("pod.title")}, ${when.format(p.at)}` }))} />
      <Photos
        title={t("photo.bill")}
        photos={sheet.entries
          .filter((e) => e.photo_url !== null && e.status === "confirmed")
          .map((e) => ({ src: e.photo_url!, label: `${t(categoryKey(e.category))}, ${formatInr(e.amount_inr)}` }))}
      />

      {/* Two sides of one trip: what the owner made, and the driver's own account. */}
      <Panel className="grid gap-6 sm:grid-cols-2">
        <dl className="flex flex-col gap-2 text-callout">
          <Sum label={t("settle.freight")} value={s.freightReceivedInr} />
          <Sum label={t("settle.spends")} value={s.spendsInr} />
          {s.driverPayInr > 0 && <Sum label={t("report.driverPay")} value={s.driverPayInr} />}
          {s.creditInr > 0 && <Sum label={t("settle.credit")} value={s.creditInr} />}
          <Sum label={t("settle.earning")} value={s.tripEarningInr} strong />
        </dl>
        <dl className="flex flex-col gap-2 text-callout">
          <Sum label={t("trip.advance")} value={s.totalAdvanceInr} />
          <Sum label={t("settle.driverPaid")} value={s.driverPaidInr} />
          {s.bhattaInr > 0 && <Sum label={t("settle.bhatta", { days: sheet.pay.days, rate: formatInr(sheet.pay.bhattaPerDayInr) })} value={s.bhattaInr} />}
          {s.bachatInr > 0 && <Sum label={t("settle.bachat", { litres: sheet.pay.bachat?.savedLitres ?? 0 })} value={s.bachatInr} />}
          <div className="border-y border-gk-text/[0.08] py-2 font-semibold">
            <dt className="sr-only">{t("settle.title")}</dt>
            <dd>{due}</dd>
          </div>
        </dl>
      </Panel>
    </>
  );
}

/** Pictures of the trip; they print too, so the sheet carries its proof. */
function Photos({ title, photos }: { title: string; photos: { src: string; label: string }[] }) {
  if (photos.length === 0) return null;
  return (
    <Panel className="flex flex-col gap-3">
      <SectionLabel>{title}</SectionLabel>
      <ul className="flex flex-wrap gap-4">
        {photos.map((p) => (
          <li key={p.src} className="flex w-32 flex-col gap-1.5">
            <PhotoThumb src={p.src} label={p.label} className="h-40 w-32" />
            <span className="text-caption text-gk-subtle">{p.label}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-gk-subtle">{label}</dt>
      <dd className="break-words font-medium">{children}</dd>
    </div>
  );
}

function Sum({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "border-y border-gk-text/[0.08] py-2 font-semibold" : ""}`}>
      <dt className={strong ? "" : "text-gk-subtle"}>{label}</dt>
      <dd className="tabular-nums">{value < 0 ? `−${formatInr(-value)}` : formatInr(value)}</dd>
    </div>
  );
}
