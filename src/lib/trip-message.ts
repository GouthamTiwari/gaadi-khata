// A trip's account as a WhatsApp message to the driver, in the driver's own
// language. It has his side only: advance, spends and who owes whom. Freight and
// the trip's earning are the owner's business and are left out. Pure (tested).

import { spendByCategory } from "@/lib/dashboard";
import type { Translate } from "@/lib/i18n/core";
import { langInfo, type AppLang } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import type { TripSheet } from "@/lib/owner-feed";

export function tripMessage(sheet: TripSheet, lang: AppLang, t: Translate): string {
  const { trip, settlement: s } = sheet;
  const day = new Intl.DateTimeFormat(langInfo(lang).bcp47, { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
  const line = (label: string, amount: number) => `${label}: ${formatInr(amount)}`;
  const due =
    s.due.direction === "none"
      ? t("settle.nothingDue")
      : line(t(s.due.direction === "owner_to_driver" ? "cash.ownerOwesYou" : "driver.balance"), s.due.amountInr);
  return [
    `*${sheet.fleetName}*`,
    `${trip.fromCity} → ${trip.toCity}`,
    trip.truckName ? `${trip.truckName} · ${trip.plate}` : trip.plate,
    [trip.driverName, `${day.format(trip.openedAt)} – ${trip.closedAt === null ? t("trip.onTrip") : day.format(trip.closedAt)}`]
      .filter(Boolean)
      .join(" · "),
    "",
    line(t("trip.advance"), s.totalAdvanceInr),
    "",
    ...spendByCategory(sheet.entries).map((c) => line(t(`cat.${c.category}`), c.amountInr)),
    line(t("settle.spends"), s.spendsInr),
    ...(s.ownerPaidInr > 0 ? [line(t("cash.paidByOwner"), s.ownerPaidInr)] : []),
    ...(s.creditInr > 0 ? [line(t("cash.onCredit"), s.creditInr)] : []),
    // The driver's own pay: what he earned on this trip, spelt out.
    ...(s.bhattaInr > 0 ? ["", line(t("settle.bhatta", { days: sheet.pay.days, rate: formatInr(sheet.pay.bhattaPerDayInr) }), s.bhattaInr)] : []),
    ...(s.bachatInr > 0 ? [line(t("settle.bachat", { litres: sheet.pay.bachat?.savedLitres ?? 0 }), s.bachatInr)] : []),
    "",
    `*${due}*`,
  ].join("\n");
}

/** Opens WhatsApp with the message ready; the sender picks the chat. No API and no account needed. */
export function whatsappUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
