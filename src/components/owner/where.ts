// Short sentences about a truck: where it is and when a paper expires. Pure (tested).

import type { Translate } from "@/lib/i18n/core";
import type { DocAlert, LiveTruck } from "@/lib/owner-feed";

/** Within this many km of a town's centre the truck is simply "near" it. */
export const NEAR_KM = 8;

/** "Insurance expires in 12 days" for one paper. */
export function docAlertText(d: DocAlert, t: Translate): string {
  const doc = t(`doc.${d.kind}`);
  if (d.daysLeft === 0) return t("attention.today", { doc });
  return d.daysLeft < 0 ? t("attention.expired", { doc, days: -d.daysLeft }) : t("attention.soon", { doc, days: d.daysLeft });
}

/** "Near Adilabad" / "12 km from Adilabad" for a shared position. */
export function whereText(live: Pick<LiveTruck, "sharing" | "last">, t: Translate): string {
  if (!live.sharing) return t("map.off");
  if (!live.last) return t("map.waiting");
  const { near, lat, lng } = live.last;
  if (!near) return `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
  return near.km <= NEAR_KM ? t("map.near", { city: near.city }) : t("map.nearKm", { km: near.km, city: near.city });
}
