"use client";

import { useState } from "react";
import { Button, FieldError, Icon, TextField } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import type { Translate } from "@/lib/i18n";
import { formatInr } from "@/lib/money";
import type { OwnerTruck } from "@/lib/owner-data";
import { computeSettlement, parseFreightInput, type Settlement } from "@/lib/settle";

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
        <Numbers s={final} t={t} />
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
      <Numbers s={preview} t={t} />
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

function Numbers({ s, t }: { s: Settlement; t: Translate }) {
  const rows: [string, number][] = [
    [t("trip.advance"), s.totalAdvanceInr],
    [t("settle.spends"), s.spendsInr],
    [t("owner.cashWithDriver"), s.cashWithDriverInr],
    [t("settle.freight"), s.freightReceivedInr],
    [t("settle.earning"), s.tripEarningInr],
  ];
  return (
    <div className="flex flex-col gap-3">
      <dl className="overflow-hidden rounded-[18px] bg-gk-raised/40">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 border-b border-gk-muted/30 px-4 py-2.5 last:border-b-0">
            <dt className="text-callout text-gk-subtle">{label}</dt>
            <dd className={`text-body font-semibold tabular-nums ${value < 0 ? "text-gk-red" : "text-gk-text"}`}>{formatInr(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="flex items-center gap-2 text-title2 font-semibold text-gk-text">
        <Icon name="rupee" size={22} className="text-gk-subtle" />
        {dueText(s, t)}
      </p>
    </div>
  );
}
