// Task 18: pure helpers behind the driver / owner screens.
import { describe, expect, it } from "vitest";
import { CATEGORY_ICON, cancelErrorKey, chipIcon, chipLabel, coreLang, flagKey, isMsgKey, message, NOTICE_KEY, saveErrorKey } from "@/components/driver/labels";
import { idleReason, spokenLine } from "@/components/driver/speech";
import { cashLabel } from "@/components/owner/cash-label";
import { cleanPlate, fleetErrorKey, parseMileage, parseWhole } from "@/components/owner/fleet-logic";
import { activeTab, sessionRedirect, shownTab } from "@/components/ui/nav-logic";
import { ICON_NAMES } from "@/components/ui/Icon";
import { INITIAL_STATE, type DialogueState } from "@/lib/dialogue";
import { translator } from "@/lib/i18n";
import { parse } from "@/lib/parser";
import { CATEGORIES, type ParsedEntry } from "@/lib/types";

const en = translator("en");
const hi = translator("hi");

const DIESEL: ParsedEntry = {
  category: "diesel",
  amount_inr: 11400,
  quantity: 120,
  unit: "litre",
  place: "Nagpur",
  payment_mode: "upi",
  vehicle: null,
  counterparty: null,
} as ParsedEntry;

describe("nav-logic", () => {
  const tabs = [{ href: "/owner" }, { href: "/owner/ledger" }, { href: "/owner/fleet" }, { href: "/settings" }];

  it("picks the longest matching tab, so Fleet (not Today) is active on /owner/fleet", () => {
    expect(activeTab(tabs, "/owner")).toBe("/owner");
    expect(activeTab(tabs, "/owner/fleet")).toBe("/owner/fleet");
    expect(activeTab(tabs, "/owner/ledger/x")).toBe("/owner/ledger");
    expect(activeTab(tabs, "/settings")).toBe("/settings");
    expect(activeTab(tabs, "/driver")).toBeNull();
    expect(activeTab(tabs, "/ownerx")).toBeNull();
  });

  it("sends signed-out and removed users home, and the wrong role to its own screen", () => {
    expect(sessionRedirect(401, undefined, "driver")).toBe("/");
    expect(sessionRedirect(403, undefined, "owner")).toBe("/");
    expect(sessionRedirect(200, "owner", "driver")).toBe("/owner");
    expect(sessionRedirect(200, "driver", "owner")).toBe("/driver");
    expect(sessionRedirect(200, "driver", "driver")).toBeNull();
    expect(sessionRedirect(0, undefined, "driver")).toBeNull(); // offline: the screen shows a retry
    expect(sessionRedirect(500, undefined, "owner")).toBeNull();
  });
});

describe("driver labels", () => {
  it("maps the ten app languages onto the parser's hi / te / en", () => {
    expect(coreLang("te")).toBe("te");
    expect(coreLang("en")).toBe("en");
    for (const l of ["hi", "bn", "mr", "ta", "gu", "ur", "kn", "ml"] as const) expect(coreLang(l)).toBe("hi");
  });

  it("has a real icon for every category", () => {
    for (const c of CATEGORIES) expect(ICON_NAMES).toContain(CATEGORY_ICON[c]);
  });

  it("labels answer chips in the user's language only, never the dialogue's mixed text", () => {
    expect(chipLabel({ id: "amount:12500", label: "₹12,500" }, "choice", en)).toBe("₹12,500");
    expect(chipLabel({ id: "category:diesel", label: "⛽ Diesel / डीज़ल" }, "category", hi)).toBe("डीज़ल");
    expect(chipLabel({ id: "trip", label: "x" }, "personal", en)).toBe("Trip spend");
    expect(chipLabel({ id: "yes", label: "x" }, "duplicate", en)).toBe("Same one, don't save");
    expect(chipLabel({ id: "no", label: "x" }, "duplicate", en)).toBe("New one, save it");
    expect(chipLabel({ id: "yes", label: "x" }, "cancel", en)).toBe("Yes, cancel it");
    expect(chipLabel({ id: "no", label: "x" }, "edit_saved", en)).toBe("No, keep it");
    expect(chipLabel({ id: "yes", label: "x" }, "field", hi)).toBe(hi("common.yes"));
    expect(chipIcon({ id: "category:toll", label: "" })).toBe("road");
    expect(chipIcon({ id: "amount:5", label: "" })).toBeUndefined();
  });

  it("turns save / cancel failures and flag rules into message keys", () => {
    expect(saveErrorKey(409)).toBe("empty.tripClosed");
    expect(saveErrorKey(0)).toBe("err.network");
    expect(saveErrorKey(500)).toBe("entry.saveFailed");
    expect(cancelErrorKey(404)).toBe("entry.cancelFailed");
    expect(flagKey("toll_repeat")).toBe("flag.toll");
    expect(flagKey("big_spend")).toBe("flag.bigSpend");
    expect(flagKey("diesel_over_mileage")).toBe("flag.diesel");
    expect(flagKey("new_rule")).toBeNull();
    for (const key of Object.values(NOTICE_KEY)) expect(isMsgKey(key)).toBe(true);
  });

  it("translates a stored message key but leaves a ready sentence alone", () => {
    expect(message(en, "entry.saveFailed")).toBe("Not saved. Tap Yes to try again.");
    expect(message(en, "Theek hai")).toBe("Theek hai");
  });
});

describe("spoken lines (Task 19 phrase books)", () => {
  const review: DialogueState = {
    phase: "review",
    draft: { entries: [DIESEL], confidence: [{}] } as never,
    prompt: { text: "Diesel 11400 UPI. Sahi hai?" },
    asked: 1,
    error: null,
    unclear: null,
  };

  it("reads back in the driver's own script", () => {
    const line = spokenLine(review, "hi");
    expect(line).toMatch(/[ऀ-ॿ]/);
    expect(line).not.toMatch(/Sahi hai/);
    expect(spokenLine(review, "en")).toMatch(/Diesel/);
  });

  it("asks the question for the ask kind, and leaves unknown idle lines to the dialogue", () => {
    const asking: DialogueState = {
      phase: "asking",
      ask: { kind: "personal", draft: { entries: [], confidence: [] }, pending: { category: "food", amount_inr: 200 } } as never,
      prompt: { text: "Personal ya trip?" },
      chips: [],
      asked: 1,
      unclear: null,
    };
    expect(spokenLine(asking, "te")).toMatch(/[ఀ-౿]/);
    expect(spokenLine(INITIAL_STATE, "hi")).toBeNull();
    expect(spokenLine({ phase: "idle", message: { text: "x" } }, "hi")).toBeNull();
    expect(spokenLine({ phase: "idle", message: { text: "x" } }, "hi", "discarded")).toMatch(/[ऀ-ॿ]/);
  });

  it("knows a no in review is a discard", () => {
    expect(idleReason(review, { type: "tap_no" })).toBe("discarded");
    expect(idleReason(INITIAL_STATE, { type: "tap_no" })).toBeNull();
    const nothing = parse("kuch kharcha nahi hua", "hi");
    if (nothing.intent === "no_expense") expect(idleReason(INITIAL_STATE, { type: "utterance", text: "", result: nothing })).toBe("no_expense");
  });
});

describe("fleet forms", () => {
  it("reads mileage, whole numbers and plates the way owners type them", () => {
    expect(parseMileage("3.5")).toBe(3.5);
    expect(parseMileage("3,5")).toBe(3.5);
    expect(parseMileage("0.2")).toBeNull();
    expect(parseMileage("abc")).toBeNull();
    expect(parseWhole("1,200", 1, 99999)).toBe(1200);
    expect(parseWhole("0", 1, 10)).toBeNull();
    expect(parseWhole("12.5", 0, 100)).toBeNull();
    expect(cleanPlate("  mh12   ab 1234 ")).toBe("MH12 AB 1234");
  });

  it("maps fleet API errors to messages", () => {
    expect(fleetErrorKey(409, "plate_taken")).toBe("err.plateTaken");
    expect(fleetErrorKey(409, "trip_open")).toBe("trip.alreadyOpen");
    expect(fleetErrorKey(0, null)).toBe("err.network");
    expect(fleetErrorKey(500, "boom")).toBe("err.server");
  });
});

describe("cashLabel (task 22)", () => {
  it("says cash with driver at zero or above, and who the owner owes below zero", () => {
    expect(cashLabel(5280, "Raju", en)).toBe("Cash with driver");
    expect(cashLabel(0, "Raju", en)).toBe("Cash with driver");
    expect(cashLabel(null, null, en)).toBe("Cash with driver");
    expect(cashLabel(-25900, "Raju", en)).toBe("You owe Raju");
    expect(cashLabel(-25900, null, en)).toBe("You owe the driver");
    expect(cashLabel(-100, "Raju", hi)).toBe("Raju को देने हैं");
  });
});

describe("a tapped tab lights up before its page arrives", () => {
  it("shows the tapped tab while the old page is still on screen", () => {
    expect(shownTab("/owner", { href: "/owner/fleet", from: "/owner" }, "/owner")).toBe("/owner/fleet");
  });
  it("follows the page once it has changed", () => {
    expect(shownTab("/owner/fleet", { href: "/owner/fleet", from: "/owner" }, "/owner/fleet")).toBe("/owner/fleet");
    expect(shownTab("/owner/map", { href: "/owner/fleet", from: "/owner" }, "/owner/map")).toBe("/owner/map");
  });
  it("with no tap, or a tap on the tab already shown, the page decides", () => {
    expect(shownTab("/owner/ledger", null, "/owner/ledger")).toBe("/owner/ledger");
    expect(shownTab("/owner", { href: "/owner", from: "/owner" }, "/owner")).toBe("/owner");
  });
});
