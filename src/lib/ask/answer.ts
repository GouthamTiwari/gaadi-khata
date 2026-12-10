// Looks up the answer to an owner's question in his fleet's ledger and words it
// twice: short texts for the card, and one line for the voice with amounts the
// way people say them. Every number is a sum over saved rows. Server-only.

import { docAlertText, NEAR_KM, whereText } from "@/components/owner/where";
import { getDb, type DB } from "@/lib/db";
import { dieselLitres } from "@/lib/flags";
import { translator } from "@/lib/i18n";
import type { AppLang } from "@/lib/langs";
import { cashStanding, categoryEffect, formatInr } from "@/lib/money";
import { ownerEntries, ownerTrucks, type OwnerTruck } from "@/lib/owner-data";
import { daysUntil, fleetReport, liveTrucks } from "@/lib/owner-feed";
import { listFleetDrivers, listFleetTruckRows, type Fleet, type LedgerEntry } from "@/lib/repo";
import { closedTrips, listFleetDocs, reportEntries } from "@/lib/repo-live";
import { ASK_PHRASES, type AskPhrases } from "@/lib/voice/ask-phrases";
import { lexicon, placeName } from "@/lib/voice/lexicon";
import { indianDigits, spokenAmount, spokenCount, spokenNumber } from "@/lib/voice/numbers";
import { SUMMARY_PHRASES } from "@/lib/voice/summary-phrases";
import { cleanBhaada, readBhaada } from "@/lib/bhaada";
import { bhaadaAnswer, bhaadaNeed, type BhaadaAnswer } from "./bhaada-answer";
import { cleanQuestion, periodRange, readQuestion, type Names } from "./question";
import { PERIOD_KEY, type Question } from "./types";

export interface AnswerRow {
  label: string;
  value: string;
  /** The row is one entry: tapping it opens the entry in full. */
  entryId?: number;
}

export interface Answer {
  status: "answer";
  question: Question;
  /** "Lakshmi · This month", "All trucks · Today" */
  about: string;
  /** What the headline is: "Diesel", "Cash with driver". */
  label: string;
  headline: string;
  note: string | null;
  rows: AnswerRow[];
  /** Where the details are, if a screen shows them. */
  href: string | null;
  speech: string;
}

export type AskResult =
  | Answer
  | BhaadaAnswer
  | { status: "which"; options: { label: string; question: Question }[]; speech: string }
  /** hint: what to say instead, when part of the question was understood. */
  | { status: "unknown"; speech: string; hint?: string };

/** Rows on a card: enough to explain the number, few enough to read at a glance. */
const MAX_ROWS = 4;
/** Entries searched for flags: the same newest ones the ledger screen shows. */
const CHECK_ROWS = 300;
/** Mileage comes from finished trips, so it looks further back than a month. */
const MILEAGE_DAYS = 90;

const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);

export function fleetNames(fleetId: number, db: DB = getDb()): Names {
  return {
    trucks: listFleetTruckRows(fleetId, db).map(({ id, name, plate }) => ({ id, name, plate })),
    drivers: listFleetDrivers(fleetId, db)
      .filter((d) => d.status === "active")
      .map(({ id, name }) => ({ id, name })),
  };
}

/** `ask` is the owner's words, a question the screen sends back after a tap, or the bhaada form. */
export function askLedger(
  fleet: Fleet,
  ask: { text: string } | { question: unknown } | { bhaada: unknown },
  lang: AppLang,
  now: number = Date.now(),
  db: DB = getDb(),
): AskResult {
  const t = translator(lang);
  const names = fleetNames(fleet.id, db);
  // A load's price ("700 km, 32,000 bhaada, faayda hoga?") is its own kind of question.
  if ("bhaada" in ask) {
    const input = cleanBhaada(ask.bhaada, names.trucks.map((x) => x.id));
    return input ? bhaadaAnswer(fleet, input, lang, now, db) : { status: "unknown", speech: t("ask.unknown") };
  }
  if ("text" in ask) {
    const load = readBhaada(ask.text, names.trucks);
    if (load?.kind === "bhaada") return bhaadaAnswer(fleet, load.input, lang, now, db);
    if (load?.kind === "need") return bhaadaNeed(lang);
  }
  const reading =
    "text" in ask
      ? readQuestion(ask.text, names)
      : (() => {
          const question = cleanQuestion(ask.question, names);
          return question ? ({ kind: "question", question } as const) : ({ kind: "unknown" } as const);
        })();
  if (reading.kind === "unknown") return { status: "unknown", speech: t("ask.unknown") };
  const nameOf = (q: Question) => {
    const truck = names.trucks.find((x) => x.id === q.truckId);
    const driver = names.drivers.find((x) => x.id === q.driverId);
    return [driver?.name, truck && (truck.name ?? truck.plate)].filter(Boolean).join(" · ");
  };
  if (reading.kind === "which") {
    const labelOf = (q: Question) =>
      reading.by === "name" ? nameOf(q) : reading.by === "period" ? t(PERIOD_KEY[q.period]) : t(`cat.${q.category!}`);
    const options = reading.options.slice(0, 8).map((question) => ({ label: labelOf(question), question }));
    if (options.length === 0) return { status: "unknown", speech: t("ask.unknown") };
    return { status: "which", options, speech: `${t("ask.which")} ${options.map((o) => o.label).join(", ")}` };
  }
  const { question } = reading;
  const name = nameOf(question);
  const found = LOOKUPS[question.topic]({ fleet, q: question, name: name.replace(" · ", ", "), lang, now, db, t });
  // Say so when it is the whole fleet, so a name that was not heard is noticed.
  const about = [name || t("ledger.allTrucks"), found.when].filter(Boolean).join(" · ");
  return {
    status: "answer",
    question,
    about,
    label: found.label,
    headline: found.headline,
    note: found.note ?? null,
    rows: found.rows.slice(0, MAX_ROWS),
    href: found.href,
    speech: found.say.join(" "),
  };
}

interface Ctx {
  fleet: Fleet;
  q: Question;
  /** Who the question names ("Raju, Lakshmi"), or "". */
  name: string;
  lang: AppLang;
  now: number;
  db: DB;
  t: ReturnType<typeof translator>;
}

interface Found {
  /** The period the answer covers; null = right now. */
  when: string | null;
  label: string;
  headline: string;
  note?: string | null;
  rows: AnswerRow[];
  href: string | null;
  /** Whole sentences for the voice. */
  say: string[];
}

/** One spoken sentence. {in} and {when} say what it covers, so an answer is never just a number. */
function tell(c: Ctx, key: Exclude<keyof AskPhrases, "when">, vars: Record<string, string | number> = {}): string {
  const p = ASK_PHRASES[c.lang];
  const all: Record<string, string | number> = {
    in: c.name ? p.inAccount.replace("{name}", c.name) : p.allTrucks,
    when: p.when[c.q.period],
    ...vars,
  };
  const text = p[key].replace(/\{(\w+)\}/g, (_, k: string) => String(all[k] ?? ""));
  return c.lang === "en" ? text.replace(/\b1 days\b/, "1 day") : text;
}

const ofQuestion = (q: Question) => (e: LedgerEntry) =>
  (q.truckId === null || e.truck_id === q.truckId) && (q.driverId === null || e.driver_user_id === q.driverId);

/** The trucks a question is about: the named one, the named driver's, or all of them. */
function trucksOf({ fleet, q, db }: Ctx): OwnerTruck[] {
  return ownerTrucks({ fleetId: fleet.id }, db).filter(
    (x) => (q.truckId === null || x.truck.id === q.truckId) && (q.driverId === null || x.driver?.id === q.driverId),
  );
}

/** Totals by any key, biggest first. */
function totals<K>(entries: readonly LedgerEntry[], keyOf: (e: LedgerEntry) => K): [K, number][] {
  const by = new Map<K, number>();
  for (const e of entries) by.set(keyOf(e), (by.get(keyOf(e)) ?? 0) + e.amount_inr);
  return [...by].sort((a, b) => b[1] - a[1]);
}

function spend(c: Ctx): Found {
  const { q, t, lang } = c;
  const { from, to } = periodRange(q.period, c.now);
  const entries = reportEntries(c.fleet.id, from, to, c.db)
    .filter(ofQuestion(q))
    .filter(
      (e) =>
        categoryEffect(e.category) === "spend" &&
        (q.category === null || e.category === q.category) &&
        (q.payment === null || e.payment_mode === q.payment),
    );
  const total = sum(entries.map((e) => e.amount_inr));
  const litres = Math.round(sum(entries.map((e) => dieselLitres(e) ?? 0)));
  const label = [q.category ? t(`cat.${q.category}`) : t("settle.spends"), q.payment && t(`pay.${q.payment}`)].filter(Boolean).join(" · ");
  // Explain the number by what was not asked: trucks for the fleet, categories for one truck.
  const oneTruck = q.truckId !== null || q.driverId !== null;
  const byTruck = totals(entries, (e) => e.truck_name ?? e.truck_plate);
  const byCategory = totals(entries, (e) => t(`cat.${e.category}`));
  const parts = oneTruck ? (q.category ? [] : byCategory) : byTruck;
  const showLitres = q.category === "diesel" && litres > 0;
  const amount = spokenAmount(total, lang);
  const what = q.category ? lexicon(lang).categories[q.category] : "";
  const say = [total === 0 ? tell(c, "none") : q.category ? tell(c, "spentOn", { what: lang === "en" ? what.toLowerCase() : what, amount }) : tell(c, "spent", { amount })];
  if (showLitres) say.push(tell(c, "litres", { litres: spokenNumber(litres, lang) }));
  if (q.payment && q.payment !== "unknown") say.push(tell(c, "onlyPaidBy", { pay: lexicon(lang).payments[q.payment] }));
  if (parts.length > 1) say.push(tell(c, "most", { name: parts[0][0], amount: spokenAmount(parts[0][1], lang) }));
  return {
    when: t(PERIOD_KEY[q.period]),
    label,
    headline: formatInr(total),
    note: total === 0 ? t("ask.none") : showLitres ? `${indianDigits(litres)} ${t("unit.litre")}` : null,
    rows: parts.length > 1 ? parts.map(([name, amount]) => ({ label: name, value: formatInr(amount) })) : [],
    href: "/owner/ledger",
    say,
  };
}

/** Freight and spends by date, like the Reports screen: voice entries plus freight typed when a trip was closed. */
function moneyInOut(c: Ctx): { freight: number; spent: number; pay: number } {
  const { from, to } = periodRange(c.q.period, c.now);
  const entries = reportEntries(c.fleet.id, from, to, c.db).filter(ofQuestion(c.q));
  const trips = closedTrips(c.fleet.id, from, to, c.db).filter(
    (x) => (c.q.truckId === null || x.truck_id === c.q.truckId) && (c.q.driverId === null || x.driver_id === c.q.driverId),
  );
  const of = (effect: string) => sum(entries.filter((e) => categoryEffect(e.category) === effect).map((e) => e.amount_inr));
  // Bhatta and diesel rewards are paid when a trip is settled, so they count on that day.
  const pay = sum(trips.map((x) => (x.bhatta_inr ?? 0) + (x.bachat_inr ?? 0)));
  return { freight: of("income") + sum(trips.map((x) => x.freight_inr)), spent: of("spend"), pay };
}

function freight(c: Ctx): Found {
  const { freight: total } = moneyInOut(c);
  const label = c.t("settle.freight");
  return {
    when: c.t(PERIOD_KEY[c.q.period]),
    label,
    headline: formatInr(total),
    rows: [],
    href: "/owner/reports",
    say: [tell(c, "freight", { amount: spokenAmount(total, c.lang) })],
  };
}

function earning(c: Ctx): Found {
  const { t, lang } = c;
  const { freight: got, spent, pay } = moneyInOut(c);
  const left = got - spent - pay;
  const label = t(left < 0 ? "ask.loss" : "report.earning");
  return {
    when: t(PERIOD_KEY[c.q.period]),
    label,
    headline: formatInr(Math.abs(left)),
    rows: [
      { label: t("settle.freight"), value: formatInr(got) },
      { label: t("settle.spends"), value: formatInr(spent) },
      ...(pay > 0 ? [{ label: t("report.driverPay"), value: formatInr(pay) }] : []),
    ],
    href: "/owner/reports",
    say: [
      tell(c, left < 0 ? "lost" : "earned", { amount: spokenAmount(Math.abs(left), lang) }),
      tell(c, "inAndOut", { in: spokenAmount(got, lang), out: spokenAmount(spent + pay, lang) }),
    ],
  };
}

function cash(c: Ctx): Found {
  const { t, lang } = c;
  const open = trucksOf(c).filter((x) => x.trip?.status === "open" && x.totals);
  const line = (x: OwnerTruck) => {
    const s = cashStanding(x.totals!.cashWithDriverInr);
    const driver = x.driver?.name ?? x.truck.name ?? x.truck.plate;
    return { driver, owed: s.kind === "owner_owes", amount: s.amountInr };
  };
  if (open.length === 0) {
    return { when: null, label: t("owner.cashWithDriver"), headline: "—", note: t("trip.none"), rows: [], href: null, say: [tell(c, "noTrip")] };
  }
  const sayLine = (l: ReturnType<typeof line>) => tell(c, l.owed ? "youOwe" : "cash", { name: l.driver, amount: spokenAmount(l.amount, lang) });
  if (open.length === 1) {
    const { driver, owed, amount } = line(open[0]);
    const m = open[0].totals!;
    const label = owed ? t("cash.youOwe", { driver }) : t("owner.cashWithDriver");
    return {
      when: null,
      label,
      headline: formatInr(amount),
      rows: [
        { label: t("trip.advance"), value: formatInr(m.totalAdvanceInr) },
        { label: t("settle.driverPaid"), value: formatInr(m.driverPaidInr) },
      ],
      href: null,
      say: [sayLine({ driver, owed, amount })],
    };
  }
  const lines = open.map(line).sort((a, b) => Number(a.owed) - Number(b.owed) || b.amount - a.amount);
  const out = sum(lines.filter((l) => !l.owed).map((l) => l.amount));
  const rows = lines.map((l) => ({ label: l.owed ? t("cash.youOwe", { driver: l.driver }) : l.driver, value: formatInr(l.amount) }));
  return {
    when: null,
    label: t("owner.cashWithDriver"),
    headline: formatInr(out),
    rows,
    href: "/owner",
    // The card has everyone; the voice says the total, who holds the most and whom he owes.
    say: [
      tell(c, "cashTotal", { amount: spokenAmount(out, lang) }),
      ...lines.filter((l) => !l.owed).slice(0, 1).map(sayLine),
      ...lines.filter((l) => l.owed).slice(0, 2).map(sayLine),
    ],
  };
}

function mileage(c: Ctx): Found {
  const { t } = c;
  const ids = new Set(trucksOf(c).map((x) => x.truck.id));
  const lines = fleetReport(c.fleet.id, MILEAGE_DAYS, c.now, c.db)
    .trucks.filter((x) => ids.has(x.truckId) && x.kmpl !== null)
    .sort((a, b) => a.kmpl! / a.ratedKmpl - b.kmpl! / b.ratedKmpl);
  const base = { when: t("report.days", { days: MILEAGE_DAYS }), label: t("ask.mileage"), href: "/owner/reports" };
  if (lines.length === 0) return { ...base, headline: "—", note: t("ask.noMileage"), rows: [], say: [t("ask.noMileage")] };
  const worst = lines[0];
  const name = worst.name ?? worst.plate;
  const text = (kmpl: number) => t("report.kmpl", { kmpl });
  const sayTruck = (x: (typeof lines)[number]) => tell(c, "mileage", { name: x.name ?? x.plate, kmpl: x.kmpl!, rated: x.ratedKmpl });
  if (lines.length === 1) {
    const should = t("ask.rated", { kmpl: worst.ratedKmpl });
    return { ...base, headline: text(worst.kmpl!), note: should, rows: [], say: [sayTruck(worst)] };
  }
  return {
    ...base,
    headline: `${name}: ${text(worst.kmpl!)}`,
    note: t("ask.rated", { kmpl: worst.ratedKmpl }),
    rows: lines.map((x) => ({ label: x.name ?? x.plate, value: `${x.kmpl} / ${x.ratedKmpl}` })),
    // The card lists them all; the voice says the one to look at.
    say: [sayTruck(worst)],
  };
}

function check(c: Ctx): Found {
  const { t, lang } = c;
  const open = new Set(trucksOf(c).flatMap((x) => (x.trip ? [x.trip.id] : [])));
  const flagged = ownerEntries({ fleetId: c.fleet.id, limit: CHECK_ROWS }, c.db).filter(
    (e) => e.status === "confirmed" && e.flags.length > 0 && open.has(e.trip_id),
  );
  const none = flagged.length === 0;
  return {
    when: null,
    label: t("dash.toCheck"),
    headline: none ? t("flag.none") : String(flagged.length),
    rows: flagged.map((e) => ({
      label: `${e.truck_name ?? e.truck_plate} · ${t(`cat.${e.category}`)}`,
      value: formatInr(e.amount_inr),
      entryId: e.id,
    })),
    href: none ? null : "/owner/ledger",
    say: none
      ? [SUMMARY_PHRASES[lang].noFlags]
      : [
          SUMMARY_PHRASES[lang].flags(spokenCount(flagged.length, lang), flagged.length),
          ...flagged
            .slice(0, 2)
            .map((e) => tell(c, "item", { name: e.truck_name ?? e.truck_plate, what: lexicon(lang).categories[e.category], amount: spokenAmount(e.amount_inr, lang) })),
        ],
  };
}

function where(c: Ctx): Found {
  const { t } = c;
  const open = trucksOf(c).filter((x) => x.trip?.status === "open");
  const live = liveTrucks(open, c.db);
  const lines = open.map((x) => {
    const at = live.find((l) => l.truckId === x.truck.id);
    const name = x.truck.name ?? x.truck.plate;
    const near = at?.last?.near;
    const percent = at && at.progress !== null ? Math.round(at.progress * 100) : null;
    return {
      name,
      route: `${x.trip!.from_city} → ${x.trip!.to_city}`,
      place: at ? whereText(at, t) : t("map.off"),
      percent,
      known: Boolean(near),
      say: near
        ? tell(c, near.km <= NEAR_KM ? "near" : "kmFrom", { name, city: placeName(near.city, c.lang), km: near.km })
        : tell(c, "locationOff", { name }),
    };
  });
  const base = { when: null, label: t("tab.map"), href: "/owner/map" };
  if (lines.length === 0) return { ...base, headline: t("trip.none"), rows: [], href: null, say: [tell(c, "noTrip")] };
  if (lines.length === 1) {
    const [l] = lines;
    return {
      ...base,
      label: l.route,
      headline: l.place,
      note: l.percent === null ? null : t("map.progress", { percent: l.percent }),
      rows: [],
      say: [l.say, ...(l.percent === null ? [] : [tell(c, "progress", { percent: l.percent })])],
    };
  }
  lines.sort((x, y) => Number(y.known) - Number(x.known));
  return {
    ...base,
    headline: `${t("dash.openTrips")}: ${lines.length}`,
    rows: lines.map((l) => ({ label: l.name, value: l.place })),
    say: lines.filter((l, i) => l.known || i === 0).slice(0, 3).map((l) => l.say),
  };
}

function papers(c: Ctx): Found {
  const { t } = c;
  const trucks = new Map(trucksOf(c).map((x) => [x.truck.id, x.truck.name ?? x.truck.plate]));
  const docs = listFleetDocs(c.fleet.id, c.db)
    .filter((d) => trucks.has(d.truck_id) && (c.q.doc === null || d.kind === c.q.doc))
    .map((d) => {
      const daysLeft = daysUntil(d.expires_on, c.now);
      const truck = trucks.get(d.truck_id)!;
      return {
        truck,
        text: docAlertText({ truckId: d.truck_id, kind: d.kind, expiresOn: d.expires_on, daysLeft }, t),
        say: tell(c, daysLeft === 0 ? "paperToday" : daysLeft < 0 ? "paperExpired" : "paperSoon", {
          name: truck,
          doc: c.lang === "en" && d.kind !== "puc" ? t(`doc.${d.kind}`).toLowerCase() : t(`doc.${d.kind}`),
          days: Math.abs(daysLeft),
        }),
      };
    });
  const base = { when: null, label: t("doc.title"), href: "/owner/fleet" };
  if (docs.length === 0) return { ...base, headline: "—", note: t("doc.hint"), rows: [], say: [t("doc.hint")] };
  return {
    ...base,
    headline: trucks.size > 1 ? `${docs[0].truck}: ${docs[0].text}` : docs[0].text,
    rows: docs.slice(1).map((d) => ({ label: trucks.size > 1 ? d.truck : "", value: d.text })),
    say: docs.slice(0, 2).map((d) => d.say),
  };
}

const LOOKUPS: Record<Question["topic"], (c: Ctx) => Found> = { spend, freight, earning, cash, mileage, check, where, papers };
