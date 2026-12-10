"use client";

// The bhaada check on the owner's screen: a short form for when speaking is not
// handy (the same check can be asked out loud in "Ask your khata"), and the card
// that shows the verdict, the prices to ask for and what the trip costs.

import { useState, type FormEvent } from "react";
import { Button, Chip, Icon, StatusPill, SwitchRow, TextField } from "@/components/ui";
import type { BhaadaAnswer } from "@/lib/ask/bhaada-answer";
import { BHAADA_LIMITS, type BhaadaInput } from "@/lib/bhaada";
import { useLang } from "@/lib/i18n/LangProvider";
import { speakNatural } from "@/lib/speech/natural";
import { useOwner } from "./OwnerContext";

/** Whole number from a box: digits with or without commas; null when empty or not a number. */
function wholeOf(text: string): number | null {
  const clean = text.replace(/[\s,₹]/g, "");
  return /^\d+$/.test(clean) ? Number(clean) : null;
}

export function BhaadaForm({ disabled, onCheck, onClose }: { disabled: boolean; onCheck: (input: BhaadaInput) => void; onClose: () => void }) {
  const { t } = useLang();
  const { feed } = useOwner();
  const trucks = feed?.fleet.trucks ?? [];
  const [km, setKm] = useState("");
  const [freight, setFreight] = useState("");
  const [days, setDays] = useState("");
  const [commission, setCommission] = useState("");
  const [truckId, setTruckId] = useState<number | null>(null);
  const [returnEmpty, setReturnEmpty] = useState(false);
  const [tried, setTried] = useState(false);

  const kmN = wholeOf(km);
  const freightN = freight.trim() === "" ? null : wholeOf(freight);
  const daysN = days.trim() === "" ? null : wholeOf(days);
  const commissionN = commission.trim() === "" ? 0 : wholeOf(commission);
  const kmBad = kmN === null || kmN < 1 || kmN > BHAADA_LIMITS.km;
  const freightBad = freight.trim() !== "" && (freightN === null || freightN < 1 || freightN > BHAADA_LIMITS.freight);
  const daysBad = days.trim() !== "" && (daysN === null || daysN < 1 || daysN > BHAADA_LIMITS.days);
  const commissionBad = commissionN === null || commissionN > BHAADA_LIMITS.commission;

  function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (kmBad || freightBad || daysBad || commissionBad) return;
    onCheck({ km: kmN!, freightInr: freightN, returnEmpty, days: daysN, commissionPct: commissionN!, truckId });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-[18px] bg-gk-raised/40 p-4" aria-label={t("bhaada.title")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-body font-semibold">{t("bhaada.title")}</h3>
        <button type="button" onClick={onClose} aria-label={t("common.close")} className="inline-flex size-12 items-center justify-center rounded-full text-gk-subtle">
          <Icon name="xmark" size={18} />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t("bhaada.km")} inputMode="numeric" dir="ltr" placeholder="700" value={km} onChange={(e) => setKm(e.target.value)} error={tried && kmBad ? t("bhaada.km") : null} />
        <TextField
          label={t("bhaada.freight")}
          inputMode="numeric"
          dir="ltr"
          placeholder="32000"
          hint={t("bhaada.freightHint")}
          value={freight}
          onChange={(e) => setFreight(e.target.value)}
          error={tried && freightBad ? t("err.wholeRupees") : null}
        />
        <TextField label={t("bhaada.days")} inputMode="numeric" dir="ltr" placeholder="3" value={days} onChange={(e) => setDays(e.target.value)} error={tried && daysBad ? t("bhaada.days") : null} />
        <TextField
          label={t("bhaada.commission")}
          inputMode="numeric"
          dir="ltr"
          placeholder="0"
          value={commission}
          onChange={(e) => setCommission(e.target.value)}
          error={tried && commissionBad ? t("bhaada.commission") : null}
        />
      </div>
      {trucks.length > 1 && (
        <div role="group" aria-label={t("bhaada.truck")} className="flex flex-wrap gap-2">
          <Chip selected={truckId === null} onClick={() => setTruckId(null)}>
            {t("bhaada.anyTruck")}
          </Chip>
          {trucks.map((tr) => (
            <Chip key={tr.id} selected={truckId === tr.id} onClick={() => setTruckId(tr.id)}>
              <bdi>{tr.name ?? tr.plate}</bdi>
            </Chip>
          ))}
        </div>
      )}
      <SwitchRow icon="arrow" label={t("bhaada.returnEmpty")} checked={returnEmpty} onChange={setReturnEmpty} />
      <Button type="submit" fullWidth icon="rupee" disabled={disabled}>
        {t("bhaada.check")}
      </Button>
    </form>
  );
}

const TONE = { good: "saved", thin: "check", loss: "flag" } as const;

export function BhaadaCard({ answer, disabled }: { answer: BhaadaAnswer; disabled: boolean }) {
  const { t, lang } = useLang();
  const tone = answer.verdict === "quote" ? null : TONE[answer.verdict];
  const headTone = answer.verdict === "loss" ? "text-gk-red" : answer.verdict === "good" ? "text-gk-green" : "text-gk-text";
  return (
    <div className="flex flex-col gap-3 rounded-[18px] bg-gk-raised/50 p-4 motion-safe:animate-gk-fade-in" data-testid="bhaada-answer">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-callout text-gk-subtle">
            <bdi>{answer.about}</bdi>
          </p>
          {tone ? (
            <StatusPill tone={tone} className="self-start">
              {answer.label}
            </StatusPill>
          ) : (
            <span className="inline-flex min-h-7 items-center gap-1 self-start rounded-full bg-gk-sky/15 px-2.5 text-caption font-semibold text-gk-sky">
              <Icon name="rupee" size={15} strokeWidth={2.2} />
              {answer.label}
            </span>
          )}
          <p className={`break-words text-title font-semibold tabular-nums ${headTone}`}>{answer.headline}</p>
        </div>
        <button
          type="button"
          aria-label={t("ask.again")}
          disabled={disabled}
          onClick={() => void speakNatural(answer.speech, lang)}
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-gk-raised text-gk-text"
        >
          <Icon name="speaker" size={20} />
        </button>
      </div>
      <Rows rows={answer.prices} strong />
      <Rows rows={answer.rows} lastStrong />
      <ul className="flex flex-col gap-1 text-caption text-gk-subtle">
        {answer.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

function Rows({ rows, strong, lastStrong }: { rows: { label: string; value: string }[]; strong?: boolean; lastStrong?: boolean }) {
  return (
    <dl className="flex flex-col">
      {rows.map((r, i) => {
        const bold = strong || (lastStrong && i === rows.length - 1);
        return (
          <div key={r.label} className="flex justify-between gap-4 border-t border-gk-text/[0.08] py-2 text-callout">
            <dt className={`min-w-0 break-words ${bold ? "text-gk-text" : "text-gk-subtle"}`}>{r.label}</dt>
            <dd className={`text-end tabular-nums ${bold ? "font-semibold" : ""}`}>{r.value}</dd>
          </div>
        );
      })}
    </dl>
  );
}
