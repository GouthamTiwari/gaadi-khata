// Pure pieces behind the owner's and driver's newer screens.

import { describe, expect, it } from "vitest";
import { shouldSend } from "@/components/driver/useShareLocation";
import { shortInr } from "@/components/owner/ColumnChart";
import { docAlertText } from "@/components/owner/OwnerScreen";
import { insightText } from "@/components/owner/ReportsView";
import { whereText } from "@/components/owner/where";
import { APP_LANGS } from "@/lib/langs";
import { DICTS, t, translator } from "@/lib/i18n";
import type { Insight } from "@/lib/reports";

const en = translator("en");

describe("English counts", () => {
  it("says 1 day and 11 days", () => {
    expect(t("report.days", "en", { days: 1 })).toBe("1 day");
    expect(t("report.days", "en", { days: 11 })).toBe("11 days");
    expect(t("report.tripCount", "en", { count: 1 })).toBe("1 trip");
    expect(t("attention.flags", "en", { count: 1 })).toBe("1 entry to check");
    expect(t("report.days", "hi", { days: 1 })).toBe("1 दिन");
  });
});

describe("amounts in Urdu", () => {
  it("are kept left-to-right inside the sentence, and only there", () => {
    expect(t("settle.ownerPays", "ur", { amount: "₹500" })).toContain("⁦₹500⁩");
    expect(t("settle.ownerPays", "hi", { amount: "₹500" })).not.toContain("⁦");
  });
});

describe("where a truck is", () => {
  const last = { lat: 18.1, lng: 78.2, accuracyM: 10, speedKmph: 40, at: 0 };
  it("names the town, the distance, or says why not", () => {
    expect(whereText({ sharing: true, last: { ...last, near: { city: "Nirmal", km: 3 } } }, en)).toBe("Near Nirmal");
    expect(whereText({ sharing: true, last: { ...last, near: { city: "Nirmal", km: 30 } } }, en)).toBe("30 km from Nirmal");
    expect(whereText({ sharing: true, last: { ...last, near: null } }, en)).toBe("18.100, 78.200");
    expect(whereText({ sharing: true, last: null }, en)).toBe(en("map.waiting"));
    expect(whereText({ sharing: false, last: null }, en)).toBe("Location is off");
  });
});

describe("sending the position", () => {
  const a = { lat: 17.385, lng: 78.487 };
  const far = { lat: 17.395, lng: 78.487 }; // about 1.1 km north
  it("is once a minute, sooner when moving, never too often", () => {
    expect(shouldSend(null, 0, a)).toBe(true);
    expect(shouldSend({ at: 0, p: a }, 30_000, a)).toBe(false);
    expect(shouldSend({ at: 0, p: a }, 60_000, a)).toBe(true);
    expect(shouldSend({ at: 0, p: a }, 30_000, far)).toBe(true);
    expect(shouldSend({ at: 0, p: a }, 10_000, far)).toBe(false);
  });
});

describe("owner sentences", () => {
  it("tell how long a paper has left", () => {
    const doc = { truckId: 1, kind: "insurance" as const, expiresOn: "2026-12-20" };
    expect(docAlertText({ ...doc, daysLeft: 12 }, en)).toBe("Insurance expires in 12 days");
    expect(docAlertText({ ...doc, daysLeft: 0 }, en)).toBe("Insurance expires today");
    expect(docAlertText({ ...doc, daysLeft: -1 }, en)).toBe("Insurance expired 1 day ago");
  });

  it("fill every blank of every insight in all ten languages", () => {
    const all: Insight[] = [
      { kind: "loss_trips", count: 2 },
      { kind: "low_mileage", truck: "Bahubali", kmpl: 2.5, ratedKmpl: 3 },
      { kind: "costly_truck", truck: "Bahubali", costPerKmInr: 54, fleetPerKmInr: 43 },
      { kind: "spend_up", percent: 12 },
      { kind: "spend_down", percent: 12 },
      { kind: "top_category", category: "diesel", percent: 63 },
    ];
    for (const { code } of APP_LANGS) {
      for (const i of all) {
        const text = insightText(i, translator(code));
        expect(text).not.toMatch(/[{}]/);
        if (code !== "en") expect(text).not.toBe(insightText(i, en));
      }
    }
    expect(Object.keys(DICTS)).toHaveLength(10);
  });

  it("shorten the chart's scale", () => {
    expect([0, 950, 25_000, 150_000].map(shortInr)).toEqual(["₹0", "₹950", "₹25k", "₹1.5L"]);
  });
});
