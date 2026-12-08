// Owner-side wording for a driver's cash (task 22). Pure, so tests can check it.

import type { Translate } from "@/lib/i18n/core";

/**
 * The owner's label for a driver's cash: "Cash with driver" at zero or above,
 * "You owe {driver}" below zero (the amount is then shown as a positive number).
 */
export function cashLabel(cashInr: number | null, driverName: string | null, t: Translate): string {
  if (cashInr === null || cashInr >= 0) return t("owner.cashWithDriver");
  return driverName ? t("cash.youOwe", { driver: driverName }) : t("cash.youOweDriver");
}
