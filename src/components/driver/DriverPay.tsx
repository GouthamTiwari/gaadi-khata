"use client";

// "My pay": the driver's own side of the money. During a trip: bhatta so far,
// what each saved litre of diesel earns him, and what settlement would mean now.
// After settlement: what he gets or returns, his diesel reward, and one question:
// did you get it? His answer is shown to the owner. It can be read out aloud.

import { useState } from "react";
import { Button, Icon, Panel, SectionLabel } from "@/components/ui";
import { api } from "@/components/ui/api";
import { useLang } from "@/lib/i18n/LangProvider";
import { formatInr } from "@/lib/money";
import type { DriverOverview } from "@/lib/overview";
import type { PayAck } from "@/lib/pay";
import { speakNatural } from "@/lib/speech/natural";
import { paySentence } from "@/lib/voice/pay-phrases";

export function DriverPay({ data, cashInr, disabled }: { data: DriverOverview | null; cashInr: number | null; disabled: boolean }) {
  // The card is in the app language; what "Hear my pay" says is in the voice language.
  const { t, voiceLang: lang } = useLang();
  const settled = data?.settled ?? null;
  const [ack, setAck] = useState<PayAck | null>(settled?.ack ?? null);
  const [sending, setSending] = useState(false);
  // Another settled trip, or a newer answer from the server, replaces the one shown.
  const from = `${settled?.tripId}:${settled?.ack}`;
  const [shownFrom, setShownFrom] = useState(from);
  if (shownFrom !== from) {
    setShownFrom(from);
    setAck(settled?.ack ?? null);
  }

  const pay = data?.trip ? data.pay : null;
  const showTrip = pay !== null && (pay.bhattaPerDayInr > 0 || pay.rewardPerLitreInr !== null);
  // The last settled trip stays in view between trips, and during the next one until he says he got paid.
  const owed = settled?.due.direction === "owner_to_driver";
  const showSettled = settled !== null && (!showTrip || (owed && ack !== "got"));
  if (!showTrip && !showSettled) return null;

  async function answer(got: boolean) {
    if (!settled) return;
    setSending(true);
    const res = await api<{ ack: PayAck }>("/api/driver/ack", "POST", { tripId: settled.tripId, got });
    setSending(false);
    if (res.ok && res.data) setAck(res.data.ack);
  }

  // During a trip: settlement now would weigh the cash he holds against his bhatta.
  const balance = showTrip && cashInr !== null ? cashInr - pay!.bhattaInr : null;
  const tripSpeech = () => {
    if (!pay) return "";
    const lines = [];
    if (pay.bhattaPerDayInr > 0) lines.push(paySentence(lang, "soFar", { days: pay.days, amount: pay.bhattaInr }));
    if (pay.rewardPerLitreInr !== null) lines.push(paySentence(lang, "reward", { amount: pay.rewardPerLitreInr }));
    if (balance !== null) lines.push(balance < 0 ? paySentence(lang, "get", { amount: -balance }) : balance > 0 ? paySentence(lang, "give", { amount: balance }) : paySentence(lang, "even", {}));
    return lines.join(" ");
  };
  const settledSpeech = () => {
    if (!settled) return "";
    const { due } = settled;
    const lines = [
      due.direction === "owner_to_driver"
        ? paySentence(lang, "settledGet", { amount: due.amountInr })
        : due.direction === "driver_to_owner"
          ? paySentence(lang, "settledGive", { amount: due.amountInr })
          : paySentence(lang, "settledEven", {}),
    ];
    const b = settled.pay.bachat;
    if (b && b.inamInr > 0) lines.push(paySentence(lang, "inam", { litres: b.savedLitres, amount: b.inamInr }));
    return lines.join(" ");
  };

  return (
    <div className="mt-2 flex flex-col gap-3">
      {settled && showSettled && (
        <Panel aria-labelledby="pay-settled" className="flex flex-col gap-3" data-testid="driver-settled">
          <SectionLabel id="pay-settled" trailing={<Listen disabled={disabled} speech={settledSpeech} label={t("pay.listen")} />}>
            {t("pay.settled")}
          </SectionLabel>
          <p className="text-callout text-gk-subtle">
            <bdi>{settled.fromCity}</bdi> → <bdi>{settled.toCity}</bdi>
          </p>
          <p className="text-title2 font-semibold tabular-nums">
            {settled.due.direction === "owner_to_driver"
              ? t("pay.youGet", { amount: formatInr(settled.due.amountInr) })
              : settled.due.direction === "driver_to_owner"
                ? t("pay.youReturn", { amount: formatInr(settled.due.amountInr) })
                : t("pay.even")}
          </p>
          <Hisaab settled={settled} />
          {settled.pay.bachat && settled.pay.bachat.inamInr > 0 && (
            <p className="flex items-center gap-2 rounded-[14px] bg-gk-green/15 px-3 py-2 text-callout font-semibold text-gk-green">
              <Icon name="sparkle" size={18} />
              {t("pay.inam", { litres: settled.pay.bachat.savedLitres, amount: formatInr(settled.pay.bachat.inamInr) })}
            </p>
          )}
          {settled.due.direction === "owner_to_driver" &&
            (ack === "got" ? (
              <p className="flex items-center gap-2 text-callout text-gk-green">
                <Icon name="check" size={18} />
                {t("pay.ackGot")}
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-body font-medium">{t("pay.gotQ")}</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" disabled={sending || disabled} onClick={() => void answer(false)}>
                    {t("pay.notGot")}
                  </Button>
                  <Button icon="check" disabled={sending || disabled} onClick={() => void answer(true)}>
                    {t("pay.got")}
                  </Button>
                </div>
                {ack === "not" && <p className="text-caption text-gk-subtle">{t("pay.ackNot")}</p>}
              </div>
            ))}
        </Panel>
      )}

      {showTrip && pay && (
        <Panel aria-labelledby="pay-trip" className="flex flex-col gap-3" data-testid="driver-pay">
          <SectionLabel id="pay-trip" trailing={<Listen disabled={disabled} speech={tripSpeech} label={t("pay.listen")} />}>
            {t("pay.title")}
          </SectionLabel>
          {pay.bhattaPerDayInr > 0 && (
            <p className="flex justify-between gap-3 text-callout tabular-nums">
              <span className="text-gk-subtle">{t("pay.bhatta", { days: pay.days, rate: formatInr(pay.bhattaPerDayInr) })}</span>
              <span className="font-semibold">{formatInr(pay.bhattaInr)}</span>
            </p>
          )}
          {pay.rewardPerLitreInr !== null && (
            <p className="flex items-center gap-2 text-callout text-gk-green">
              <Icon name="fuel" size={18} />
              {t("pay.reward", { amount: formatInr(pay.rewardPerLitreInr) })}
            </p>
          )}
          {balance !== null && (
            <div className="border-t border-gk-text/[0.08] pt-2">
              <p className="text-caption text-gk-subtle">{t("pay.atSettle")}</p>
              <p className="text-body font-semibold tabular-nums">
                {balance < 0 ? t("pay.youGet", { amount: formatInr(-balance) }) : balance > 0 ? t("pay.youReturn", { amount: formatInr(balance) }) : t("pay.even")}
              </p>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}

/**
 * The account, line by line, so the total is never a mystery. From his side: what he
 * spent comes back to him (+), the advance he took goes back (−), then his bhatta and
 * reward (+). The lines add up to "You get" (or, below zero, "You return").
 */
function Hisaab({ settled }: { settled: NonNullable<DriverOverview["settled"]> }) {
  const { t } = useLang();
  const lines: { label: string; value: string; tone?: string }[] = [
    { label: t("pay.spentOwn"), value: `+ ${formatInr(settled.driverPaidInr)}` },
    { label: t("pay.advanceTaken"), value: `− ${formatInr(settled.advanceInr)}` },
    ...(settled.pay.bhattaInr > 0
      ? [{ label: t("pay.bhatta", { days: settled.pay.days, rate: formatInr(settled.pay.bhattaPerDayInr) }), value: `+ ${formatInr(settled.pay.bhattaInr)}` }]
      : []),
    ...(settled.pay.bachat && settled.pay.bachat.inamInr > 0
      ? [{ label: t("pay.rewardLine", { litres: settled.pay.bachat.savedLitres }), value: `+ ${formatInr(settled.pay.bachat.inamInr)}`, tone: "text-gk-green" }]
      : []),
  ];
  return (
    <dl className="flex flex-col rounded-[14px] bg-gk-raised/40 px-3 py-1 text-callout">
      {lines.map((l) => (
        <div key={l.label} className="flex justify-between gap-3 border-b border-gk-text/[0.06] py-2 last:border-b-0">
          <dt className="min-w-0 text-gk-subtle">{l.label}</dt>
          <dd className={`shrink-0 font-semibold tabular-nums ${l.tone ?? "text-gk-text"}`}>{l.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Listen({ speech, label, disabled }: { speech: () => string; label: string; disabled: boolean }) {
  const { voiceLang: lang } = useLang();
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={() => void speakNatural(speech(), lang)}
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-gk-raised text-gk-text disabled:opacity-50"
    >
      <Icon name="speaker" size={20} />
    </button>
  );
}
