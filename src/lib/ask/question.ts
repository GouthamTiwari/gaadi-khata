// The owner's question → a small, fixed description of what to look up. Rules
// only, no AI: the answer is then a sum over the ledger (answer.ts), so the app
// can fail to understand a question but cannot make up a number. Pure (tested).

import { istDayStart, DAY_MS } from "@/lib/dashboard";
import { CATEGORIES, DOC_KINDS, PAYMENT_MODES } from "@/lib/types";
import { PERIODS, TOPICS, type Period, type Question, type Topic } from "./types";
import { hasStranger, isTimeNumber, nameKeys, namesPlace, nameScore, oddPeriod, readWords, type Concept } from "./words";

/** Names the owner may say. */
export interface Names {
  trucks: readonly { id: number; name: string | null; plate: string }[];
  drivers: readonly { id: number; name: string }[];
}

export type Reading =
  | { kind: "question"; question: Question }
  /** Part of the question fits several things, or nothing we have: ask, never guess or leave it out. */
  | { kind: "which"; by: "name" | "period" | "category"; options: Question[] }
  | { kind: "unknown" };

type Who = { truckId: number } | { driverId: number };

interface Named {
  trucks: number[];
  drivers: number[];
  /** Names that fit equally well, or only nearly. */
  unsure: Who[];
  /** Positions of the words that were read as names. */
  at: Set<number>;
  /** A number that is no truck's. */
  strangeNumber: boolean;
}

/** The trucks and drivers a question names, best fits only. */
function findWho(text: ReturnType<typeof readWords>, names: Names): Named {
  const people: { who: Who; keys: string[] }[] = [
    ...names.trucks.map((t) => ({ who: { truckId: t.id }, keys: t.name ? nameKeys(t.name) : [] })),
    ...names.drivers.map((d) => ({ who: { driverId: d.id }, keys: nameKeys(d.name) })),
  ];
  const trucks = new Set<number>();
  const drivers = new Set<number>();
  const at = new Set<number>();
  let unsure: Who[] = [];
  let strangeNumber = false;
  const add = (who: Who) => ("truckId" in who ? trucks.add(who.truckId) : drivers.add(who.driverId));

  for (const token of text.tokens) {
    if (token.kind === "num") {
      if (text.used.has(token.i)) continue;
      // "4521": the last digits of a plate, the way people name a truck.
      const said = token.key;
      const byPlate = said.length >= 3 ? names.trucks.filter((t) => t.plate.replace(/\D/g, "").endsWith(said)) : [];
      if (byPlate.length === 1) add({ truckId: byPlate[0].id });
      else if (byPlate.length > 1) unsure = byPlate.map((t) => ({ truckId: t.id }));
      else if (!isTimeNumber(text.tokens, token.i)) strangeNumber = true;
      continue;
    }
    if (token.kind !== "word") continue;
    const scored = people
      .map((p) => ({ who: p.who, score: Math.max(0, ...p.keys.map((k) => nameScore(token, k))) }))
      // A word with its own meaning ("kal", "check") is a name only when it is exactly that name.
      .filter((s) => s.score > (text.used.has(token.i) ? 3 : 0));
    const best = Math.max(0, ...scored.map((s) => s.score));
    const top = scored.filter((s) => s.score === best);
    if (top.length === 0) continue;
    at.add(token.i);
    // Only nearly a name ("Laxman" for Lakshmi): offer it, do not assume it.
    if (top.length === 1 && best > 1) add(top[0].who);
    else unsure = top.map((s) => s.who);
  }
  // "Raju Yadav" when two people are called Yadav: the first name already settled it.
  if (unsure.some((w) => ("truckId" in w ? trucks.has(w.truckId) : drivers.has(w.driverId)))) unsure = [];
  return { trucks: [...trucks], drivers: [...drivers], unsure, at, strangeNumber };
}

function topicOf(words: ReturnType<typeof readWords>): Topic | null {
  const has = (c: Concept) => words.concepts.has(c);
  const [category = null] = words.categories;
  const filtered = category !== null || words.payments.length > 0;
  if (has("cannot")) return null;
  // "average" is the mileage, "average kharcha" is something we do not work out.
  if (has("mileage")) return has("spend") ? null : "mileage";
  if (has("earning")) return "earning";
  if (category === "freight_received" || (has("received") && !has("spend") && !filtered)) return "freight";
  if (has("where") && !has("spend") && (category === null || category === "loading_unloading")) return "where";
  if (has("papers") && !has("spend")) return "papers";
  if (has("check")) return "check";
  if (category === "driver_advance") return "cash";
  if ((has("cash") || has("left") || (has("have") && !has("paid"))) && !has("spend") && !filtered) return "cash";
  return has("spend") || has("paid") || filtered ? "spend" : null;
}

export function readQuestion(text: string, names: Names): Reading {
  const words = readWords(text);
  const { concepts, categories, payments } = words;
  const topic = topicOf(words);
  if (topic === null || payments.length > 1) return { kind: "unknown" };

  // "last" belongs to the word right after it: "pichle mahine", not "kitna diesel gaya".
  const lastAt = concepts.get("last");
  const monthAt = concepts.get("month");
  const periods: Period[] = [
    ...(["today", "yesterday", "week"] as const).filter((p) => concepts.has(p)),
    ...(monthAt === undefined ? [] : [lastAt === monthAt - 1 ? ("last_month" as const) : ("month" as const)]),
  ];
  const base: Question = {
    topic,
    category: topic === "spend" ? (categories[0] ?? null) : null,
    // "cash mein kitna kharcha": cash as the way of paying, not the cash in hand.
    payment: topic === "spend" ? (payments[0] ?? (concepts.has("cash") ? "cash" : null)) : null,
    doc: topic === "papers" ? words.doc : null,
    period: periods[0] ?? "month",
    truckId: null,
    driverId: null,
  };

  const who = findWho(words, names);
  const about = (w: Who): Question => ({ ...base, ...w });
  const named = { ...base, truckId: who.trucks[0] ?? null, driverId: who.drivers[0] ?? null };
  const askWho = (options: Who[]): Reading => ({ kind: "which", by: "name", options: options.map(about) });

  const isName = (i: number) => who.at.has(i);
  if (namesPlace(words, isName)) return { kind: "unknown" };

  // Everything that needs asking back. Each one left out would give a wrong number.
  const asks: Reading[] = [];
  if (who.unsure.length > 0) asks.push(askWho(who.unsure));
  // Two names of one kind ("Lakshmi or Rani?"): one answer at a time.
  if (who.trucks.length > 1) asks.push(askWho(who.trucks.map((truckId) => ({ truckId }))));
  if (who.drivers.length > 1) asks.push(askWho(who.drivers.map((driverId) => ({ driverId }))));
  // A name or number we do not have.
  if (who.strangeNumber || hasStranger(words, isName)) {
    const trucks = names.trucks.map((t) => ({ truckId: t.id }));
    const drivers = names.drivers.map((d) => ({ driverId: d.id }));
    asks.push(askWho(topic === "cash" ? drivers : [...trucks.slice(0, 4), ...drivers.slice(0, 4)]));
  }
  const hasPeriod = topic === "spend" || topic === "freight" || topic === "earning";
  const oddTime = hasPeriod && (periods.length > 1 || concepts.has("otherTime") || oddPeriod(words));
  if (oddTime) asks.push({ kind: "which", by: "period", options: PERIODS.map((period) => ({ ...named, period })) });
  if (topic === "spend" && categories.length > 1) {
    asks.push({ kind: "which", by: "category", options: categories.map((category) => ({ ...named, category })) });
  }
  // The buttons settle one thing. With two unclear, a tap would silently drop the other.
  if (asks.length > 1) return { kind: "unknown" };
  if (asks.length === 1) return asks[0];
  return { kind: "question", question: named };
}

/** A question sent back by the screen (a tapped chip), checked field by field; null if it is not one. */
export function cleanQuestion(raw: unknown, names: Names): Question | null {
  if (!raw || typeof raw !== "object") return null;
  const q = raw as Record<string, unknown>;
  const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => list.includes(v as T);
  if (!oneOf(q.topic, TOPICS) || !oneOf(q.period, PERIODS)) return null;
  const category = q.category ?? null;
  const payment = q.payment ?? null;
  const doc = q.doc ?? null;
  const truckId = q.truckId ?? null;
  const driverId = q.driverId ?? null;
  if (category !== null && !oneOf(category, CATEGORIES)) return null;
  if (payment !== null && !oneOf(payment, PAYMENT_MODES)) return null;
  if (doc !== null && !oneOf(doc, DOC_KINDS)) return null;
  if (truckId !== null && !names.trucks.some((t) => t.id === truckId)) return null;
  if (driverId !== null && !names.drivers.some((d) => d.id === driverId)) return null;
  return { topic: q.topic, period: q.period, category, payment, doc, truckId: truckId as number | null, driverId: driverId as number | null };
}

const IST_MS = 330 * 60_000;

/** The India time range of a period, end not included. */
export function periodRange(period: Period, now: number): { from: number; to: number } {
  const today = istDayStart(now);
  const tomorrow = today + DAY_MS;
  // Midnight in India on the 1st, `back` months ago.
  const monthStart = (back: number) => {
    const d = new Date(now + IST_MS);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1) - IST_MS;
  };
  switch (period) {
    case "today":
      return { from: today, to: tomorrow };
    case "yesterday":
      return { from: today - DAY_MS, to: today };
    case "week":
      return { from: tomorrow - 7 * DAY_MS, to: tomorrow };
    case "month":
      return { from: monthStart(0), to: tomorrow };
    case "last_month":
      return { from: monthStart(1), to: monthStart(0) };
  }
}
