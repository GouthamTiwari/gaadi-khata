// Demo seed from PROJECT_CONTEXT.md §3 and docs/V2_CONTRACT.md §3. Every name,
// plate, username and amount is fictional. The demo PINs are public on
// purpose (the sign-in screen has "Try the demo"). Plain data only; db.ts
// turns it into rows.

import type { AppLang } from "@/lib/langs";

export interface SeedAccount {
  name: string;
  username: string;
  pin: string;
  lang: AppLang;
}

export interface SeedTruck {
  plate: string;
  /** Friendly name shown above the plate (the owner can change it). */
  name?: string;
  /** km per litre × 10, so 3.5 km/l is stored as the integer 35. */
  mileage_kmpl_x10: number;
  driver: SeedAccount;
  trip: { from_city: string; to_city: string; distance_km: number; advance_inr: number };
}

export interface SeedData {
  owner: { name: string };
  fleet: { name: string; joinCode: string; owner: SeedAccount };
  trucks: SeedTruck[];
}

export const SEED: SeedData = {
  owner: { name: "Ramesh Transport" },
  fleet: {
    name: "Ramesh Transport",
    joinCode: "DEMO42",
    // English so judges can read the owner screen; PATCH /api/me changes it.
    owner: { name: "Ramesh", username: "ramesh", pin: "1234", lang: "en" },
  },
  trucks: [
    {
      plate: "TS08 UA 4521",
      name: "Lakshmi",
      mileage_kmpl_x10: 35,
      driver: { name: "Raju", username: "raju", pin: "1111", lang: "te" },
      trip: { from_city: "Hyderabad", to_city: "Nagpur", distance_km: 500, advance_inr: 10000 },
    },
    {
      plate: "AP39 TB 7788",
      name: "Bahubali",
      mileage_kmpl_x10: 30,
      driver: { name: "Suresh", username: "suresh", pin: "2222", lang: "hi" },
      trip: { from_city: "Nizamabad", to_city: "Vijayawada", distance_km: 420, advance_inr: 10000 },
    },
  ],
};

/** The sample owner's trip money rules and his trucks' EMI, insurance and permit per month. */
export const SAMPLE_MONEY = {
  bhattaPerDayInr: 500,
  bachatSharePct: 50,
  dieselMarginPct: 10,
  fixedByPlate: { "TS08 UA 4521": 62000, "AP39 TB 7788": 60000, "MH31 CQ 9087": 65000, "KA01 AF 3345": 58000 } as Record<string, number>,
  fixedOtherInr: 60000,
} as const;

/** "Try the demo" buttons → seeded usernames (POST /api/auth/demo { as }). */
export const DEMO_LOGINS = { owner: "ramesh", raju: "raju", suresh: "suresh" } as const;
export type DemoLogin = keyof typeof DEMO_LOGINS;
