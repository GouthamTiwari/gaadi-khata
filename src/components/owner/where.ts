// "Near Adilabad" / "12 km from Adilabad" for a shared position. Pure (tested).

import type { Translate } from "@/lib/i18n/core";
import type { LiveTruck } from "@/lib/owner-feed";

/** Within this many km of a town's centre the truck is simply "near" it. */
const NEAR_KM = 8;

export function whereText(live: Pick<LiveTruck, "sharing" | "last">, t: Translate): string {
  if (!live.sharing) return t("map.off");
  if (!live.last) return t("map.waiting");
  const { near, lat, lng } = live.last;
  if (!near) return `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
  return near.km <= NEAR_KM ? t("map.near", { city: near.city }) : t("map.nearKm", { km: near.km, city: near.city });
}
