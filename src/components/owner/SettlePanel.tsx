"use client";

import { useState } from "react";
import { Button, FieldError, Icon, TextField } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import type { Translate } from "@/lib/i18n/core";
import { cashStanding, formatInr } from "@/lib/money";
import type { OwnerTruck } from "@/lib/owner-data";
import type { TripPay } from "@/lib/pay";
import { computeSettlement, parseFreightInput, type Settlement } from "@/lib/settle";
import { cashLabel } from "./cash-label";

interface SettlePanelProps {
  truck: OwnerTruck;
  /** Called after a close (or an "already closed" answer) so the screen reloads. */
  onSettled: () => void;
}

type Step = "form" | "confirm" | "saving";

/**
 * Settle trip: the trip's numbers, a freight box (whole rupees), and a confirm
 * step before the trip is closed for good. A closed trip shows its final numbers only.
 */
export default function SettlePanel({ truck, onSettled }: SettlePanelProps) {
  const { t } = useLang();
  const [freightText, setFreightText] = useState("");
  const [step, setStep] = useState<Step>("form");
  const [error, setError] = useState<string | null>(null);
  // The server's answer, shown until the next poll brings the closed trip.
  const [justClosed, setJustClosed] = useState<{ tripId: number; settlement: Settlement } | null>(null);

  const { trip, totals } = truck;
  if (!trip || !totals) return null;

  if (trip.status === "closed" || justClosed?.tripId === trip.id) {
    const final = trip.status === "closed" ? computeSettlement(totals) : justClosed!.settlement;
    return (
      <section aria-label={t("settle.closed")} className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-body font-semibold text-gk-green">
          <Icon name="check" size={20} strokeWidth={2.4} />
          {t("settle.closed")}
        </p>
        <Numbers s={final} t={t} driverName={truck.driver?.name ?? null} pay={totals.pay} />
        {/* The driver is asked only when money goes to him, so only then is there an answer to wait for. */}
        {final.due.direction === "owner_to_driver" ? <AckLine pay={totals.pay} t={t} /> : null}
      </section>
    );
  }

  const freight = parseFreightInput(freightText);
  const preview = computeSettlement(totals, freight ?? 0);

  async function settle() {
    if (freight === null || !trip) return;
    setStep("saving");
    setError(null);
    try {
      const res = await fetch("/api/settle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tripId: trip.id, freightInr: freight }),
      });
      const body = (await res.json().catch(() => ({}))) as { settlement?: Settlement; error?: string };
      if (res.ok && body.settlement) {
        setJustClosed({ tripId: trip.id, settlement: body.settlement });
        onSettled();
        return;
      }
      if (res.status === 409) {
        setError(t("settle.alreadyClosed"));
        onSettled();
      } else {
        setError(t("settle.failed"));
      }
    } catch {
      setError(t("err.network"));
    }
    setStep("form");
  }

  return (
    <section aria-label={t("settle.title")} className="flex flex-col gap-4">
      <Numbers s={preview} t={t} driverName={truck.driver?.name ?? null} pay={totals.pay} />
      <TextField
        label={t("settle.freight")}
        inputMode="numeric"
        autoComplete="off"
        placeholder="45000"
        dir="ltr"
        value={freightText}
        disabled={step !== "form"}
        onChange={(e) => {
          setFreightText(e.target.value);
          setError(null);
        }}
        error={freight === null ? t("err.wholeRupees") : null}
      />
      {step === "form" ? (
        <Button fullWidth icon="lock" disabled={freight === null} onClick={() => setStep("confirm")}>
          {t("settle.title")}
        </Button>
      ) : (
        freight !== null && (
          <div role="alertdialog" aria-label={t("settle.title")} className="flex flex-col gap-3 rounded-[18px] bg-gk-raised/60 p-4">
            <p className="text-body font-medium text-gk-text">
              {t("settle.confirmQ", { plate: truck.truck.name ?? truck.truck.plate, amount: formatInr(freight) })}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setStep("form")} disabled={step === "saving"}>
                {t("common.back")}
              </Button>
              <Button variant="destructive" onClick={() => void settle()} loading={step === "saving"} loadingLabel={t("common.loading")}>
                {t("settle.confirm")}
              </Button>
            </div>
          </div>
        )
      )}
      {error && (
        <div role="alert">
          <FieldError>{error}</FieldError>
        </div>
      )}
    </section>
  );
}

function dueText(s: Settlement, t: Translate): string {
  const amount = formatInr(s.due.amountInr);
  if (s.due.direction === "owner_to_driver") return t("settle.ownerPays", { amount });
  if (s.due.direction === "driver_to_owner") return t("settle.driverReturns", { amount });
  return t("settle.nothingDue");
}

/** After settlement: did the driver say he got his money? */
function AckLine({ pay, t }: { pay: TripPay; t: Translate }) {
  if (pay.ack === "got") return <p className="flex items-center gap-2 text-callout font-medium text-gk-green"><Icon name="check" size={18} />{t("settle.ackGot")}</p>;
  if (pay.ack === "not") return <p className="flex items-center gap-2 text-callout font-medium text-gk-yellow"><Icon name="warning" size={18} />{t("settle.ackNot")}</p>;
  return <p className="text-callout text-gk-subtle">{t("settle.ackWait")}</p>;
}

function Numbers({ s, t, driverName, pay }: { s: Settlement; t: Translate; driverName: string | null; pay?: TripPay }) {
  // Cash with the driver is never shown negative: below zero it reads "You owe {driver} ₹X" in amber.
  // Owner-paid and credit lines only appear when there are any; credit is the owner's, not the driver's.
  const rows: { label: string; value: number; tone?: string }[] = [
    { label: t("trip.advance"), value: s.totalAdvanceInr },
    { label: t("settle.spends"), value: s.spendsInr },
    { label: t("settle.driverPaid"), value: s.driverPaidInr },
    ...(s.ownerPaidInr > 0 ? [{ label: t("cash.paidByOwner"), value: s.ownerPaidInr }] : []),
    ...(s.creditInr > 0 ? [{ label: t("settle.credit"), value: s.creditInr }] : []),
    {
      label: cashLabel(s.cashWithDriverInr, driverName, t),
      value: cashStanding(s.cashWithDriverInr).amountInr,
      tone: s.cashWithDriverInr < 0 ? "text-gk-yellow" : undefined,
    },
    ...(pay && s.bhattaInr > 0
      ? [{ label: t("settle.bhatta", { days: pay.days, rate: formatInr(pay.bhattaPerDayInr) }), value: s.bhattaInr }]
      : []),
    ...(pay?.bachat && s.bachatInr > 0
      ? [{ label: t("settle.bachat", { litres: pay.bachat.savedLitres }), value: s.bachatInr, tone: "text-gk-green" }]
      : []),
    { label: t("settle.freight"), value: s.freightReceivedInr },
    { label: t("settle.earning"), value: s.tripEarningInr, tone: s.tripEarningInr < 0 ? "text-gk-red" : undefined },
  ];
  return (
    <div className="flex flex-col gap-3">
      <dl className="overflow-hidden rounded-[18px] bg-gk-raised/40">
        {rows.map(({ label, value, tone }) => (
          <div key={label} className="flex items-center justify-between gap-3 border-b border-gk-muted/30 px-4 py-2.5 last:border-b-0">
            <dt className="text-callout text-gk-subtle">{label}</dt>
            <dd className={`text-body font-semibold tabular-nums ${tone ?? "text-gk-text"}`}>{formatInr(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="flex items-center gap-2 text-title2 font-semibold text-gk-text">
        <Icon name="rupee" size={22} className="text-gk-subtle" />
        {dueText(s, t)}
      </p>
      {pay?.bachat?.capped && <p className="text-callout text-gk-yellow">{t("settle.capped")}</p>}
      {pay?.bachat && pay.bachat.estimatedFills > 0 && <p className="text-callout text-gk-subtle">{t("settle.estimated", { count: pay.bachat.estimatedFills })}</p>}
    </div>
  );
}
