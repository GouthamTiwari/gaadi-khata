// Task 27: the owner's trip money rules, the driver's bhatta and diesel reward,
// "did you get it?", the softer diesel check and the bhaada check.
// DB tests use a temp DATA_DIR and closeDb() so ./data is never touched.

import { signedIn } from "./support/session";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as postAck } from "@/app/api/driver/ack/route";
import { PATCH as patchRules } from "@/app/api/fleet/rules/route";
import { PATCH as patchTruck } from "@/app/api/fleet/trucks/[id]/route";
import { POST as postAsk } from "@/app/api/owner/ask/route";
import type { AskResult } from "@/lib/ask/answer";
import type { BhaadaAnswer } from "@/lib/ask/bhaada-answer";
import { bhaadaCost, cleanBhaada, readBhaada, type BhaadaRates } from "@/lib/bhaada";
import { closeDb } from "@/lib/db";
import { computeFlags, type FlagEntry } from "@/lib/flags";
import { driverOverview } from "@/lib/overview";
import { bachatFor, cleanRules, DEFAULT_RULES } from "@/lib/pay";
import { closeTrip, getTripTotals, getUserByUsername, insertConfirmedEntries, listTrucks, setDriverAck, setFleetRules } from "@/lib/repo";
import { computeSettlement } from "@/lib/settle";
import type { ParsedEntry } from "@/lib/types";

// ---- pure ---------------------------------------------------------------------------

describe("bachatFor: the diesel savings reward", () => {
  const trip = { distanceKm: 500, mileageKmplX10: 35, sharePct: 50 }; // should need 142 L
  const fill = (amountInr: number, litres: number | null) => ({ amountInr, litres });

  it("pays the driver his share of what was saved, at the trip's own price", () => {
    const b = bachatFor({ ...trip, fills: [fill(12090, 130)] })!; // ₹93 a litre
    expect(b).toMatchObject({ expectedLitres: 142, usedLitres: 130, savedLitres: 12, capped: false, estimatedFills: 0, pricePerLitreInr: 93 });
    expect(b.inamInr).toBe(560); // 12 × 93 × 50% = 558, paid in tens
  });

  it("is zero, not negative, when the trip used more", () => {
    expect(bachatFor({ ...trip, fills: [fill(13950, 150)] })).toMatchObject({ savedLitres: 0, inamInr: 0 });
  });

  it("counts at most a fifth of the trip's diesel as saved: more looks like a fill that was not said", () => {
    const b = bachatFor({ ...trip, fills: [fill(9300, 100)] })!;
    expect(b.savedLitres).toBe(28.4);
    expect(b.capped).toBe(true);
    expect(b.inamInr).toBe(1320);
  });

  it("counts a fill said without litres at the trip's own price, so leaving litres out is never a saving", () => {
    // 700 km at 3.5 km/l needs 200 L: 170 L said, and ₹2,700 more without litres (30 L at ₹90).
    const b = bachatFor({ distanceKm: 700, mileageKmplX10: 35, sharePct: 50, fills: [fill(15300, 170), fill(2700, null)] })!;
    expect(b).toMatchObject({ usedLitres: 200, savedLitres: 0, inamInr: 0, estimatedFills: 1 });
  });

  it("does not believe an impossible price per litre (a misheard amount or litres)", () => {
    expect(bachatFor({ ...trip, fills: [fill(12000, 80)] })).toBeNull(); // ₹150 a litre: no price to pay a reward at
    const b = bachatFor({ ...trip, fills: [fill(12090, 130), fill(12000, 80)] })!;
    expect(b).toMatchObject({ pricePerLitreInr: 93, estimatedFills: 1 }); // the ₹12,000 fill counts as about 129 L
    expect(b.savedLitres).toBe(0);
  });

  it("is off without a share, or when no fill had litres", () => {
    expect(bachatFor({ ...trip, sharePct: 0, fills: [fill(12090, 130)] })).toBeNull();
    expect(bachatFor({ ...trip, fills: [fill(12090, null)] })).toBeNull();
  });
});

describe("cleanRules", () => {
  it("takes any part alone and refuses anything outside the choices", () => {
    expect(cleanRules({ bhattaPerDayInr: 500 }, DEFAULT_RULES)).toEqual({ ...DEFAULT_RULES, bhattaPerDayInr: 500 });
    expect(cleanRules({ bachatSharePct: 50, dieselCheck: false }, DEFAULT_RULES)).toMatchObject({ bachatSharePct: 50, dieselCheck: false });
    for (const bad of [{ bhattaPerDayInr: -1 }, { bhattaPerDayInr: 500.5 }, { bhattaPerDayInr: 9000 }, { bachatSharePct: 40 }, { dieselCheck: "no" }, { dieselMarginPct: 15 }, null, []]) {
      expect(cleanRules(bad, DEFAULT_RULES), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("the diesel check is the owner's", () => {
  const fill = (id: number, litres: number): FlagEntry => ({
    id, trip_id: 1, truck_id: 1, category: "diesel", amount_inr: litres * 93, quantity: litres, unit: "litre", status: "confirmed", created_at: id,
  });
  const trip = { id: 1, distance_km: 500, mileage_kmpl_x10: 35 }; // should need 142 L

  it("says nothing when he switched it off", () => {
    expect(computeFlags([fill(1, 200)], [{ ...trip, diesel_check: false }]).filter((f) => f.rule === "diesel_over_mileage")).toEqual([]);
  });

  it("allows his margin before marking a trip", () => {
    const withMargin = { ...trip, diesel_margin_pct: 10 }; // up to 156 L
    expect(computeFlags([fill(1, 150)], [withMargin])).toEqual([]);
    expect(computeFlags([fill(1, 160)], [withMargin])[0]).toMatchObject({ rule: "diesel_over_mileage" });
  });

  it("asks to check the truck first instead of accusing anyone", () => {
    const [f] = computeFlags([fill(1, 160)], [trip]);
    expect(f.en).toContain("Check the tyres, air filter and load first.");
    expect(f.hi).toContain("पहले टायर, एयर फ़िल्टर और लोड देख लें।");
  });
});

describe("bhaadaCost", () => {
  const rates: BhaadaRates = {
    kmplX10: 35, fixedMonthlyInr: 60000, dieselPerLitreInr: 93, dieselAssumed: false,
    tollPerKm: 3, repairPerKm: 1, otherPerKm: 0.5, bhattaPerDayInr: 500,
  };

  it("counts the empty trip back and every cost from the owner's own numbers", () => {
    const c = bhaadaCost({ km: 700, freightInr: 32000, returnEmpty: true, days: null, commissionPct: 0, truckId: null }, rates);
    expect(c).toMatchObject({
      runKm: 1400, days: 4, daysGuessed: true, dieselLitres: 400, dieselInr: 37200, tollInr: 4200, repairInr: 1400,
      otherInr: 700, bhattaInr: 2000, fixedInr: 8000, brokerInr: 0, totalInr: 53500, profitInr: -21500, verdict: "loss",
      breakEvenInr: 53500, goodPriceInr: 59500,
    });
  });

  it("solves for the broker's cut, which is a share of the bhaada itself", () => {
    const c = bhaadaCost({ km: 500, freightInr: 60000, returnEmpty: false, days: 2, commissionPct: 5, truckId: null }, rates);
    expect(c.brokerInr).toBe(3000);
    // At the break-even price, after the broker's 5%, the running costs are covered.
    const running = c.totalInr - c.brokerInr;
    expect(c.breakEvenInr * 0.95).toBeGreaterThanOrEqual(running);
    expect((c.breakEvenInr - 500) * 0.95).toBeLessThan(running);
  });

  it("says good, only just, or loss against a 10% margin", () => {
    const at = (freightInr: number) => bhaadaCost({ km: 500, freightInr, returnEmpty: false, days: 2, commissionPct: 0, truckId: null }, rates).verdict;
    const cost = bhaadaCost({ km: 500, freightInr: 1, returnEmpty: false, days: 2, commissionPct: 0, truckId: null }, rates).totalInr;
    expect(at(cost - 1)).toBe("loss");
    expect(at(cost + 1)).toBe("thin");
    expect(at(Math.ceil(cost / 0.85))).toBe("good");
  });

  it("gives the price to ask when no bhaada was offered", () => {
    const c = bhaadaCost({ km: 500, freightInr: null, returnEmpty: false, days: null, commissionPct: 0, truckId: null }, rates);
    expect(c.verdict).toBe("quote");
    expect(c.profitInr).toBeNull();
    expect(c.goodPriceInr).toBeGreaterThan(c.breakEvenInr);
  });
});

describe("readBhaada", () => {
  const trucks = [
    { id: 1, name: "Lakshmi", plate: "TS08 UA 4521" },
    { id: 2, name: "Bahubali", plate: "MH12 AB 7788" },
  ];
  const input = (text: string) => {
    const r = readBhaada(text, trucks);
    return r?.kind === "bhaada" ? r.input : r;
  };

  it.each([
    ["MH12 Pune se Indore 700 km, 32,000 bhaada, return khaali, 3 din, faayda hoga?", { km: 700, freightInr: 32000, returnEmpty: true, days: 3, truckId: 2 }],
    ["Lakshmi Hyderabad to Nagpur 500 km 28 hazar bhaada 5% commission", { km: 500, freightInr: 28000, commissionPct: 5, truckId: 1 }],
    ["पुणे से इंदौर 700 किलोमीटर, 32,000 भाड़ा, वापसी खाली, फायदा होगा?", { km: 700, freightInr: 32000, returnEmpty: true, truckId: null }],
    ["4521 హైదరాబాద్ నుండి 500 km 30000 కిరాయి", { km: 500, freightInr: 30000, truckId: 1 }],
    ["Delhi 1200 km load, 1.5 lakh bhaada", { km: 1200, freightInr: 150000 }],
  ])("reads %s", (text, expected) => {
    expect(input(text)).toMatchObject(expected);
  });

  it("answers with the price to ask when there is a km but no bhaada", () => {
    expect(input("Nagpur 500 km ka load hai, kitna bhaada lu?")).toMatchObject({ km: 500, freightInr: null });
  });

  it("asks for the km when only the bhaada was said", () => {
    expect(readBhaada("32000 bhaada mil raha hai, faayda hoga?", trucks)).toEqual({ kind: "need" });
  });

  it("leaves every other question alone, also one that names a truck by its plate", () => {
    for (const q of [
      "is mahine diesel kitna hua", "loading ka kharcha kitna", "Lakshmi kahan hai", "Raju ke paas kitna cash hai",
      "4521 ka bhaada kitna aaya", "4521 का भाड़ा कितना आया", "4521 ka profit kitna hua",
    ]) {
      expect(readBhaada(q, trucks), q).toBeNull();
    }
  });

  it("never takes the km, days or % for a plate", () => {
    const fleet = [...trucks, { id: 3, name: null, plate: "MH31 CQ 1700" }];
    expect(readBhaada("Pune se Indore 700 km, 32,000 bhaada", fleet)).toMatchObject({ input: { km: 700, truckId: null } });
  });

  it("checks the form's numbers", () => {
    expect(cleanBhaada({ km: 700, freightInr: null, returnEmpty: false }, [1])).toMatchObject({ km: 700, freightInr: null, days: null, commissionPct: 0, truckId: null });
    for (const bad of [{ km: 0, returnEmpty: false }, { km: 700, freightInr: 1.5, returnEmpty: false }, { km: 700, returnEmpty: "yes" }, { km: 700, returnEmpty: false, truckId: 9 }, { km: 700, returnEmpty: false, commissionPct: 50 }]) {
      expect(cleanBhaada(bad, [1]), JSON.stringify(bad)).toBeNull();
    }
  });
});

// ---- with the database ---------------------------------------------------------------

let dir: string;
let previousDataDir: string | undefined;

beforeEach(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = mkdtempSync(path.join(os.tmpdir(), "gk-money-"));
  process.env.DATA_DIR = dir;
  closeDb();
});

afterEach(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(dir, { recursive: true, force: true });
});

const RULES = { bhattaPerDayInr: 500, bachatSharePct: 50, dieselCheck: true, dieselMarginPct: 10 };
const entry = (category: ParsedEntry["category"], amount_inr: number, litres: number | null = null): ParsedEntry => ({
  category, amount_inr, quantity: litres, unit: litres ? "litre" : null, place: null, vehicle: null, payment_mode: "cash", counterparty: null,
});
/** Raju's open trip on TS08 UA 4521: Hyderabad → Nagpur, 500 km at 3.5 km/l, advance ₹10,000. */
const rajuTrip = () => listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!.trip!.id;
const json = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("the driver's pay on a trip", () => {
  it("adds bhatta while the trip is open and shows what a saved litre earns", () => {
    setFleetRules(1, RULES);
    const tripId = rajuTrip();
    expect(getTripTotals(tripId)!.pay).toMatchObject({ days: 1, bhattaInr: 500, rewardPerLitreInr: null, final: false });
    insertConfirmedEntries(tripId, [entry("diesel", 12090, 130)], "130 litre diesel 12090", null);
    expect(getTripTotals(tripId)!.pay.rewardPerLitreInr).toBe(47); // half of ₹93
  });

  it("settles bhatta and reward with the cash the driver holds, and keeps them when the rules change later", () => {
    setFleetRules(1, RULES);
    const tripId = rajuTrip();
    insertConfirmedEntries(tripId, [entry("diesel", 12090, 130)], "130 litre diesel 12090", null);
    const totals = closeTrip(tripId, 45000);
    expect(totals.pay).toMatchObject({ final: true, days: 1, bhattaInr: 500, payInr: 1060 });
    expect(totals.pay.bachat).toMatchObject({ savedLitres: 12, inamInr: 560 });
    const s = computeSettlement(totals);
    // He paid ₹2,090 more than his advance, and is owed ₹500 bhatta and ₹560 reward.
    expect(s).toMatchObject({ cashWithDriverInr: -2090, bhattaInr: 500, bachatInr: 560, driverPayInr: 1060 });
    expect(s.due).toEqual({ direction: "owner_to_driver", amountInr: 3150 });
    expect(s.tripEarningInr).toBe(45000 - 12090 - 1060);

    setFleetRules(1, { ...RULES, bhattaPerDayInr: 900, bachatSharePct: 0 });
    expect(getTripTotals(tripId)!.pay).toMatchObject({ bhattaInr: 500, payInr: 1060 });
  });

  it("previews exactly what settling will pay, reward included", () => {
    setFleetRules(1, RULES);
    const tripId = rajuTrip();
    insertConfirmedEntries(tripId, [entry("diesel", 12090, 130)], "130 litre diesel 12090", null);
    const preview = computeSettlement(getTripTotals(tripId)!, 45000);
    expect(preview.bachatInr).toBe(560);
    expect(computeSettlement(closeTrip(tripId, 45000))).toEqual(preview);
  });

  it("pays nothing extra with the default rules (the task 22 settlement stands)", () => {
    const tripId = rajuTrip();
    insertConfirmedEntries(tripId, [entry("diesel", 12090, 130)], "diesel", null);
    const s = computeSettlement(closeTrip(tripId, 45000));
    expect(s).toMatchObject({ driverPayInr: 0, due: { direction: "owner_to_driver", amountInr: 2090 } });
  });

  it("lets only the trip's own driver answer, and only once it is settled", () => {
    const tripId = rajuTrip();
    const raju = getUserByUsername("raju")!.id;
    const suresh = getUserByUsername("suresh")!.id;
    expect(() => setDriverAck(raju, tripId, "got")).toThrow(expect.objectContaining({ code: "invalid" }));
    closeTrip(tripId, 0);
    expect(() => setDriverAck(suresh, tripId, "got")).toThrow(expect.objectContaining({ code: "not_found" }));
    expect(setDriverAck(raju, tripId, "not").driver_ack).toBe("not");
    expect(setDriverAck(raju, tripId, "got").driver_ack).toBe("got");
  });

  it("shows the settled trip on the driver's own screen only", () => {
    setFleetRules(1, RULES);
    const tripId = rajuTrip();
    closeTrip(tripId, 0);
    const raju = driverOverview(getUserByUsername("raju")!.id);
    // He still holds the ₹10,000 advance; ₹500 bhatta is his, so he returns ₹9,500.
    expect(raju.settled).toMatchObject({ tripId, ack: null, due: { direction: "driver_to_owner", amountInr: 9500 } });
    expect(raju.settled!.pay.bhattaInr).toBe(500);
    expect(driverOverview(getUserByUsername("suresh")!.id).settled).toBeNull();
  });
});

describe("routes", () => {
  it("PATCH /api/fleet/rules: the owner only, with checked values", async () => {
    const send = (user: string, body: unknown) => patchRules(signedIn(user, "http://localhost/api/fleet/rules", { ...json(body), method: "PATCH" }));
    const ok = await send("ramesh", { bhattaPerDayInr: 450, dieselCheck: false });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { rules: unknown }).rules).toMatchObject({ bhattaPerDayInr: 450, dieselCheck: false, bachatSharePct: 0 });
    expect((await send("ramesh", { bachatSharePct: 33 })).status).toBe(400);
    expect((await send("raju", { bhattaPerDayInr: 450 })).status).toBe(403);
  });

  it("PATCH /api/fleet/trucks/<id> keeps the truck's fixed monthly cost", async () => {
    const id = listTrucks().find((t) => t.truck.plate === "TS08 UA 4521")!.truck.id;
    const res = await patchTruck(signedIn("ramesh", `http://localhost/api/fleet/trucks/${id}`, { ...json({ fixedMonthlyInr: 62000 }), method: "PATCH" }), {
      params: Promise.resolve({ id: String(id) }),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { truck: { fixedMonthlyInr: number } }).truck.fixedMonthlyInr).toBe(62000);
    const bad = await patchTruck(signedIn("ramesh", `http://localhost/api/fleet/trucks/${id}`, { ...json({ fixedMonthlyInr: -5 }), method: "PATCH" }), {
      params: Promise.resolve({ id: String(id) }),
    });
    expect(bad.status).toBe(400);
  });

  it("POST /api/driver/ack: the driver says he got his money", async () => {
    const tripId = rajuTrip();
    closeTrip(tripId, 0);
    const res = await postAck(signedIn("raju", "http://localhost/api/driver/ack", json({ tripId, got: true })));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ack: "got" });
    expect((await postAck(signedIn("suresh", "http://localhost/api/driver/ack", json({ tripId, got: true })))).status).toBe(404);
    expect((await postAck(signedIn("raju", "http://localhost/api/driver/ack", json({ tripId, got: "yes" })))).status).toBe(400);
  });

  it("POST /api/owner/ask: a spoken bhaada question gets a verdict, prices and the parts of the cost", async () => {
    setFleetRules(1, RULES);
    const res = await postAsk(signedIn("ramesh", "http://localhost/api/owner/ask", json({ text: "Lakshmi Hyderabad se Nagpur 500 km, 30,000 bhaada, return khaali", lang: "hi" })));
    expect(res.status).toBe(200);
    const a = (await res.json()) as BhaadaAnswer;
    expect(a.status).toBe("bhaada");
    expect(a.input).toMatchObject({ km: 500, freightInr: 30000, returnEmpty: true });
    expect(a.prices).toHaveLength(2);
    expect(a.rows.at(-1)!.label).toBe("ट्रिप का खर्चा");
    expect(a.speech).toContain("खाली वापसी");
    // No fills with litres and no settled trips in the plain seed: both are said, not hidden.
    expect(a.notes.join(" ")).toContain("माना");
  });

  it("POST /api/owner/ask: the bhaada form, and a bhaada without km", async () => {
    const form = (await (await postAsk(signedIn("ramesh", "http://localhost/api/owner/ask", json({ bhaada: { km: 420, freightInr: null, returnEmpty: false }, lang: "en" })))).json()) as BhaadaAnswer;
    expect(form).toMatchObject({ status: "bhaada", verdict: "quote", label: "Price to ask" });
    expect(form.headline).toMatch(/^Ask at least ₹/);
    const need = (await (await postAsk(signedIn("ramesh", "http://localhost/api/owner/ask", json({ text: "30000 bhaada, faayda hoga?", lang: "en" })))).json()) as AskResult;
    expect(need).toMatchObject({ status: "unknown", hint: expect.stringContaining("700 km") });
  });
});

describe("the sample fleet's rules", () => {
  it("come with the sample history, and an owner's own choices survive a restart", async () => {
    const { ensureSampleHistory } = await import("@/lib/sample-fleet");
    const { getFleet, rulesOf } = await import("@/lib/repo");
    expect(ensureSampleHistory()).toBe(true);
    expect(rulesOf(getFleet(1)!)).toMatchObject({ bhattaPerDayInr: 500, bachatSharePct: 50 });
    setFleetRules(1, { bhattaPerDayInr: 0, bachatSharePct: 0, dieselCheck: false, dieselMarginPct: 20 });
    // A restart runs this again: it must not put the sample rules back.
    expect(ensureSampleHistory()).toBe(false);
    closeDb();
    expect(rulesOf(getFleet(1)!)).toEqual({ bhattaPerDayInr: 0, bachatSharePct: 0, dieselCheck: false, dieselMarginPct: 20 });
  });
});

describe("the driver's account adds up", () => {
  it.each([
    ["the owner pays him", [entry("diesel", 12090, 130), entry("toll", 600)], 0],
    ["he returns money", [entry("food", 300)], 0],
    ["nothing is due", [entry("diesel", 9000, 100)], 1000],
  ] as const)("%s: spent − advance + bhatta + reward = what he is shown", (_, spends, topUp) => {
    setFleetRules(1, RULES);
    const tripId = rajuTrip();
    insertConfirmedEntries(tripId, [...spends], "spends", null);
    if (topUp > 0) insertConfirmedEntries(tripId, [{ ...entry("driver_advance", topUp), payment_mode: "cash" }], "advance", null);
    closeTrip(tripId, 0);
    const s = driverOverview(getUserByUsername("raju")!.id).settled!;
    const sum = s.driverPaidInr - s.advanceInr + s.pay.bhattaInr + (s.pay.bachat?.inamInr ?? 0);
    const shown = s.due.direction === "owner_to_driver" ? s.due.amountInr : s.due.direction === "driver_to_owner" ? -s.due.amountInr : 0;
    expect(sum).toBe(shown);
  });
});
