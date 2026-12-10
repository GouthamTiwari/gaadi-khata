// The bhaada check's answer: the owner's own numbers go into bhaada.ts, and the
// result is worded for the card and for the voice. Server-only.

import { DAY_MS } from "@/lib/dashboard";
import { getDb, type DB } from "@/lib/db";
import { dieselLitres } from "@/lib/flags";
import { translator } from "@/lib/i18n";
import type { AppLang } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import { dieselUse } from "@/lib/pay";
import { listFleetTruckRows, rulesOf, type Fleet } from "@/lib/repo";
import { closedTrips, closedTripEntries, reportEntries } from "@/lib/repo-live";
import type { Category } from "@/lib/types";
import { ASK_PHRASES } from "@/lib/voice/ask-phrases";
import { spokenAmount } from "@/lib/voice/numbers";
import { ASSUMED_DIESEL_INR, bhaadaCost, type BhaadaInput, type BhaadaRates, type Verdict } from "@/lib/bhaada";

/** Tolls, repairs and road costs per km are learnt from trips settled this far back. */
const HISTORY_DAYS = 120;
/** The diesel price comes from fills this recent, when there are any. */
const PRICE_DAYS = 60;
/** A truck with no mileage figure (never in practice): a common loaded-truck value. */
const FALLBACK_KMPL_X10 = 35;

const ROAD_COSTS: readonly Category[] = ["police_rto", "loading_unloading", "parking", "food", "other"];

export interface BhaadaRow {
  label: string;
  value: string;
}

export interface BhaadaAnswer {
  status: "bhaada";
  verdict: Verdict;
  /** "Lakshmi · 700 km · Back empty" */
  about: string;
  label: string;
  headline: string;
  /** Lowest price without loss, and the price for a 10% margin. */
  prices: BhaadaRow[];
  /** What the trip costs, part by part. */
  rows: BhaadaRow[];
  /** Where the numbers came from, and what was guessed. */
  notes: string[];
  input: BhaadaInput;
  speech: string;
}

interface Found extends BhaadaRates {
  truckName: string | null;
  tripsLearnt: number;
  fixedSet: boolean;
}

/** The fleet's own numbers for a bhaada check: truck mileage and costs, diesel price, ₹/km from past trips. */
export function bhaadaRates(fleet: Fleet, truckId: number | null, now: number, db: DB = getDb()): Found {
  const trucks = listFleetTruckRows(fleet.id, db);
  const truck = trucks.find((x) => x.id === truckId) ?? null;
  const avg = (ns: number[]) => (ns.length ? Math.round(ns.reduce((a, b) => a + b, 0) / ns.length) : 0);
  const kmplX10 = truck?.mileage_kmpl_x10 ?? (avg(trucks.map((x) => x.mileage_kmpl_x10)) || FALLBACK_KMPL_X10);
  const fixedMonthlyInr = truck ? truck.fixed_monthly_inr : avg(trucks.map((x) => x.fixed_monthly_inr).filter((n) => n > 0));

  // Diesel: what this fleet really paid per litre lately (fills said with litres only).
  const priceOf = (from: number) =>
    dieselUse(
      reportEntries(fleet.id, from, now + 1, db)
        .filter((e) => e.category === "diesel")
        .map((e) => ({ amountInr: e.amount_inr, litres: dieselLitres(e) })),
    ).pricePerLitreInr;
  const price = priceOf(now - PRICE_DAYS * DAY_MS) ?? priceOf(0);

  // Tolls, repairs and other road costs per km of this fleet's settled trips.
  const from = now - HISTORY_DAYS * DAY_MS;
  const trips = closedTrips(fleet.id, from, now + 1, db);
  const km = trips.reduce((a, x) => a + x.distance_km, 0);
  const sums = { toll: 0, repair: 0, other: 0 };
  const ids = new Set(trips.map((x) => x.id));
  for (const e of closedTripEntries(fleet.id, from, now + 1, db)) {
    if (!ids.has(e.trip_id)) continue;
    if (e.category === "toll") sums.toll += e.amount_inr;
    else if (e.category === "repair") sums.repair += e.amount_inr;
    else if (ROAD_COSTS.includes(e.category)) sums.other += e.amount_inr;
  }
  const perKm = (n: number) => (km > 0 ? n / km : null);
  return {
    kmplX10,
    fixedMonthlyInr,
    dieselPerLitreInr: price ?? ASSUMED_DIESEL_INR,
    dieselAssumed: price === null,
    tollPerKm: perKm(sums.toll),
    repairPerKm: perKm(sums.repair),
    otherPerKm: perKm(sums.other),
    bhattaPerDayInr: rulesOf(fleet).bhattaPerDayInr,
    truckName: truck ? (truck.name ?? truck.plate) : null,
    tripsLearnt: trips.length,
    fixedSet: fixedMonthlyInr > 0,
  };
}

const VERDICT_KEY = { good: "bhaada.good", thin: "bhaada.thin", loss: "bhaada.loss", quote: "bhaada.quote" } as const;

export function bhaadaAnswer(fleet: Fleet, input: BhaadaInput, lang: AppLang, now: number = Date.now(), db: DB = getDb()): BhaadaAnswer {
  const t = translator(lang);
  const rates = bhaadaRates(fleet, input.truckId, now, db);
  const c = bhaadaCost(input, rates);
  const p = ASK_PHRASES[lang];
  const say = (text: string, vars: Record<string, number>) =>
    text.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? spokenAmount(vars[k], lang) : ""));

  const headline =
    c.verdict === "quote"
      ? t("bhaada.askAtLeast", { amount: formatInr(c.breakEvenInr) })
      : c.profitInr! < 0
        ? t("bhaada.lossBy", { amount: formatInr(-c.profitInr!) })
        : t("bhaada.keep", { amount: formatInr(c.profitInr!) });

  const rows: BhaadaRow[] = [
    { label: t("bhaada.diesel", { litres: c.dieselLitres, price: formatInr(rates.dieselPerLitreInr) }), value: formatInr(c.dieselInr) },
    ...(c.tollInr > 0 ? [{ label: t("bhaada.toll"), value: formatInr(c.tollInr) }] : []),
    ...(c.repairInr > 0 ? [{ label: t("bhaada.repair"), value: formatInr(c.repairInr) }] : []),
    ...(c.otherInr > 0 ? [{ label: t("bhaada.other"), value: formatInr(c.otherInr) }] : []),
    ...(c.bhattaInr > 0 ? [{ label: t("bhaada.bhatta", { days: c.days }), value: formatInr(c.bhattaInr) }] : []),
    ...(c.fixedInr > 0 ? [{ label: t("bhaada.fixed", { days: c.days }), value: formatInr(c.fixedInr) }] : []),
    ...(c.brokerInr > 0 ? [{ label: t("bhaada.broker"), value: formatInr(c.brokerInr) }] : []),
    { label: t("bhaada.cost"), value: formatInr(c.totalInr) },
  ];
  const prices: BhaadaRow[] = [
    { label: t("bhaada.minPrice"), value: formatInr(c.breakEvenInr) },
    { label: t("bhaada.goodPrice"), value: formatInr(c.goodPriceInr) },
  ];
  const notes = [
    rates.dieselAssumed ? t("bhaada.priceAssumed", { price: formatInr(rates.dieselPerLitreInr) }) : t("bhaada.dieselFrom", { price: formatInr(rates.dieselPerLitreInr) }),
    rates.tripsLearnt > 0 ? t("bhaada.fromHistory", { trips: rates.tripsLearnt }) : t("bhaada.noHistory"),
    ...(c.daysGuessed ? [t("bhaada.daysGuessed", { days: c.days })] : []),
    ...(rates.fixedSet ? [] : [t("bhaada.noFixed", { tab: t("tab.fleet") })]),
  ];

  const vars = {
    cost: c.totalInr,
    profit: Math.max(0, c.profitInr ?? 0),
    loss: Math.max(0, -(c.profitInr ?? 0)),
    min: c.breakEvenInr,
    good: c.goodPriceInr,
  };
  const verdictLine = { good: p.bhaadaGood, thin: p.bhaadaThin, loss: p.bhaadaLoss, quote: p.bhaadaQuote }[c.verdict];
  const speech = [say(verdictLine, vars), input.returnEmpty ? p.bhaadaEmpty : p.bhaadaOneWay].join(" ");

  return {
    status: "bhaada",
    verdict: c.verdict,
    about: [rates.truckName ?? t("bhaada.anyTruck"), `${input.km} km`, t(input.returnEmpty ? "bhaada.backEmpty" : "bhaada.oneWay")].join(" · "),
    label: t(VERDICT_KEY[c.verdict]),
    headline,
    prices,
    rows,
    notes,
    input,
    speech,
  };
}

/** The bhaada words were heard, but not the km and the bhaada. */
export function bhaadaNeed(lang: AppLang): { status: "unknown"; speech: string; hint: string } {
  return { status: "unknown", speech: ASK_PHRASES[lang].bhaadaNeed, hint: translator(lang)("bhaada.need") };
}
