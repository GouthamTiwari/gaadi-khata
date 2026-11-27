// Demo seed from PROJECT_CONTEXT.md §3. Every name, plate and amount is fictional.
// Plain data only; db.ts turns it into rows.

import type { Lang } from "@/lib/types";

export interface SeedTruck {
  plate: string;
  /** km per litre × 10, so 3.5 km/l is stored as the integer 35. */
  mileage_kmpl_x10: number;
  driver: { name: string; lang: Lang };
  trip: { from_city: string; to_city: string; distance_km: number; advance_inr: number };
}

export interface SeedData {
  owner: { name: string };
  trucks: SeedTruck[];
}

export const SEED: SeedData = {
  owner: { name: "Ramesh Transport" },
  trucks: [
    {
      plate: "TS08 UA 4521",
      mileage_kmpl_x10: 35,
      driver: { name: "Raju", lang: "te" },
      trip: { from_city: "Hyderabad", to_city: "Nagpur", distance_km: 500, advance_inr: 10000 },
    },
    {
      plate: "AP39 TB 7788",
      mileage_kmpl_x10: 30,
      driver: { name: "Suresh", lang: "hi" },
      trip: { from_city: "Nizamabad", to_city: "Vijayawada", distance_km: 420, advance_inr: 10000 },
    },
  ],
};
