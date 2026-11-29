"use client";

import { useId, useState } from "react";
import { formatInr } from "@/lib/money";
import type { OwnerTruck } from "@/lib/owner-data";
import { computeSettlement, parseFreightInput, type Settlement } from "@/lib/settle";

interface SettlePanelProps {
  truck: OwnerTruck;
  /** Called after a close (or a "already closed" answer) so the screen reloads. */
  onSettled: () => void;
}

type Step = "form" | "confirm" | "saving";

/**
 * Settle trip: the trip's numbers, a freight box (whole rupees), one tap to
 * settle with a confirm step. A closed trip shows its final numbers only.
 */
export default function SettlePanel({ truck, onSettled }: SettlePanelProps) {
  const inputId = useId();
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
      <section aria-label="Final settlement / आख़िरी हिसाब" className="flex flex-col gap-2 rounded-xl border-2 border-neutral-500 bg-neutral-50 p-3">
        <h3 className="text-lg font-bold">Closed / बंद · Final settlement / आख़िरी हिसाब</h3>
        <Numbers s={final} />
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
        setError("This trip is already closed. / यह ट्रिप पहले से बंद है।");
        onSettled();
      } else {
        setError("Could not settle. Try again. / हिसाब बंद नहीं हुआ, फिर से कोशिश करें।");
      }
    } catch {
      setError("No connection. Try again. / कनेक्शन नहीं, फिर से कोशिश करें।");
    }
    setStep("form");
  }

  return (
    <section aria-label="Settle trip / ट्रिप का हिसाब" className="flex flex-col gap-3 rounded-xl border-2 border-neutral-900 p-3">
      <h3 className="text-lg font-bold">Settle trip / ट्रिप का हिसाब</h3>
      <Numbers s={preview} />

      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-base font-semibold">
          Freight at close (₹) / बंद करते समय भाड़ा (₹)
        </label>
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="45000"
          value={freightText}
          disabled={step !== "form"}
          onChange={(e) => {
            setFreightText(e.target.value);
            setError(null);
          }}
          aria-invalid={freight === null}
          aria-describedby={freight === null ? `${inputId}-err` : undefined}
          className="min-h-12 w-full rounded-xl border-2 border-neutral-900 px-3 text-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
        />
        {freight === null && (
          <p id={`${inputId}-err`} className="text-sm font-semibold text-red-800">
            Whole rupees only, e.g. 45000 / सिर्फ़ पूरे रुपये, जैसे 45000
          </p>
        )}
      </div>

      {step === "form" && (
        <button
          type="button"
          disabled={freight === null}
          onClick={() => setStep("confirm")}
          className="min-h-12 rounded-xl bg-neutral-900 px-4 text-base font-bold text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 disabled:opacity-50"
        >
          Settle trip / हिसाब बंद करें
        </button>
      )}

      {step !== "form" && freight !== null && (
        <div role="alertdialog" aria-label="Confirm settle / पक्का करें" className="flex flex-col gap-2 rounded-xl bg-amber-50 p-3">
          <p className="text-base font-semibold">
            Close {truck.truck.plate} with freight {formatInr(freight)}? It cannot be changed after this. /{" "}
            {formatInr(freight)} भाड़े के साथ ट्रिप बंद करें? इसके बाद बदलाव नहीं होगा।
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void settle()}
              disabled={step === "saving"}
              className="min-h-12 flex-1 rounded-xl bg-red-800 px-4 text-base font-bold text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 disabled:opacity-70"
            >
              {step === "saving" ? "Closing… / बंद हो रहा है…" : "Yes, close / हाँ, बंद करें"}
            </button>
            <button
              type="button"
              onClick={() => setStep("form")}
              disabled={step === "saving"}
              className="min-h-12 flex-1 rounded-xl border-2 border-neutral-900 bg-white px-4 text-base font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
            >
              Back / वापस
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-base font-semibold text-red-800">
          {error}
        </p>
      )}
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <dt className="text-sm text-neutral-800">{label}</dt>
      <dd className={strong ? "text-lg font-bold" : "text-base font-semibold"}>{value}</dd>
    </div>
  );
}

function dueText(s: Settlement): string {
  const amount = formatInr(s.due.amountInr);
  if (s.due.direction === "owner_to_driver") return `Owner pays driver ${amount} / मालिक ड्राइवर को ${amount} देगा`;
  if (s.due.direction === "driver_to_owner") return `Driver returns ${amount} to owner / ड्राइवर मालिक को ${amount} लौटाएगा`;
  return "Nothing due / कुछ बाकी नहीं";
}

function Numbers({ s }: { s: Settlement }) {
  const advanceLabel =
    s.advanceTopUpsInr > 0
      ? `Advance (incl. ${formatInr(s.advanceTopUpsInr)} top-up) / एडवांस`
      : "Advance / एडवांस";
  return (
    <>
      <dl className="flex flex-col gap-1">
        <Row label={advanceLabel} value={formatInr(s.totalAdvanceInr)} />
        <Row label="Spends / खर्चा" value={formatInr(s.spendsInr)} />
        <Row label="Cash with driver / ड्राइवर के पास" value={formatInr(s.cashWithDriverInr)} />
        <Row label="Freight received / मिला भाड़ा" value={formatInr(s.freightReceivedInr)} />
        <Row label="Trip earning / ट्रिप की कमाई" value={formatInr(s.tripEarningInr)} />
      </dl>
      <p
        className={`rounded-lg p-2 text-base font-bold ${
          s.due.direction === "owner_to_driver" ? "bg-red-50 text-red-900" : "bg-green-50 text-green-900"
        }`}
      >
        {dueText(s)}
      </p>
    </>
  );
}
