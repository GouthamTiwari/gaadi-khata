// Pure display helpers for the driver and owner screens: everything the user
// reads goes through t() in his chosen language (tested in tests/ui-screens.test.ts).

import type { IconName } from "@/components/ui/Icon";
import type { Chip } from "@/lib/dialogue";
import type { Translate, MsgKey } from "@/lib/i18n/core";
import { en } from "@/lib/i18n/dict/en";
import type { AppLang } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import type { NoticeKind } from "@/lib/speech/stt";
import type { Category, Lang, PaymentMode } from "@/lib/types";

/**
 * The parser, read-back and browser voice work in hi / te / en today (Task 19
 * and 20 add the rest). Other app languages speak and parse as Hindi, the
 * everyday mix most drivers use on the road.
 */
export function coreLang(lang: AppLang): Lang {
  return lang === "te" || lang === "en" ? lang : "hi";
}

/** One line-icon per spend category (no emoji). */
export const CATEGORY_ICON: Record<Category, IconName> = {
  diesel: "fuel",
  toll: "road",
  driver_advance: "cash",
  loading_unloading: "box",
  repair: "wrench",
  food: "food",
  police_rto: "shield",
  parking: "parking",
  freight_received: "rupee",
  other: "receipt",
};

export function categoryKey(c: Category): MsgKey {
  return `cat.${c}` as MsgKey;
}

export function paymentKey(m: PaymentMode): MsgKey {
  return `pay.${m}` as MsgKey;
}

export function isMsgKey(value: unknown): value is MsgKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(en, value);
}

/** Screen state may hold a message key (our own errors) or a ready sentence (the dialogue's). */
export function message(t: Translate, value: string): string {
  return isMsgKey(value) ? t(value) : value;
}

/** Labels of the dialogue's answer chips, by id, in the user's language. */
export function chipLabel(chip: Chip, askKind: string, t: Translate): string {
  const { id } = chip;
  if (id.startsWith("amount:")) {
    const n = Number(id.slice("amount:".length));
    return Number.isSafeInteger(n) ? formatInr(n) : chip.label;
  }
  if (id.startsWith("category:")) {
    const c = id.slice("category:".length) as Category;
    return c in CATEGORY_ICON ? t(categoryKey(c)) : chip.label;
  }
  if (id.startsWith("payment:")) return t(paymentKey(id.slice("payment:".length) as PaymentMode));
  if (id === "trip") return t("chip.trip");
  if (id === "personal") return t("chip.personal");
  if (id === "yes" || id === "no") {
    const yes = id === "yes";
    switch (askKind) {
      case "duplicate":
        return t(yes ? "ask.sameOne" : "ask.newOne");
      case "cancel":
        return t(yes ? "ask.yesCancel" : "ask.keepIt");
      case "edit_saved":
        return t(yes ? "ask.yesChange" : "ask.keepIt");
      default:
        return t(yes ? "common.yes" : "common.no");
    }
  }
  return chip.label;
}

/** Icon for a chip, where one helps (categories, trip / personal, yes / no). */
export function chipIcon(chip: Chip): IconName | undefined {
  if (chip.id.startsWith("category:")) return CATEGORY_ICON[chip.id.slice(9) as Category];
  if (chip.id === "trip") return "truck";
  if (chip.id === "personal") return "home";
  if (chip.id === "yes") return "check";
  if (chip.id === "no") return "xmark";
  return undefined;
}

/** Voice problems → one short line in the user's language. */
export const NOTICE_KEY: Record<NoticeKind, MsgKey> = {
  empty: "voice.empty",
  noisy: "voice.noisy",
  "not-allowed": "voice.blocked",
  "no-mic": "voice.noMic",
  network: "voice.network",
  language: "voice.language",
  unsupported: "voice.unsupported",
  insecure: "voice.insecure",
  error: "voice.network",
  ready: "entry.micReady",
};

/** POST /api/entries failure → message key (the dialogue keeps the cards for a retry). */
export function saveErrorKey(status: number): MsgKey {
  if (status === 409) return "empty.tripClosed";
  if (status === 0) return "err.network";
  return "entry.saveFailed";
}

/** PATCH cancel failure → message key. */
export function cancelErrorKey(status: number): MsgKey {
  if (status === 409) return "empty.tripClosed";
  if (status === 0) return "err.network";
  return "entry.cancelFailed";
}

/** Flag rule → reason line. Unknown rules fall back to the server's English text. */
export function flagKey(rule: string): MsgKey | null {
  if (rule === "diesel_over_mileage") return "flag.diesel";
  if (rule === "toll_repeat") return "flag.toll";
  if (rule === "big_spend") return "flag.bigSpend";
  return null;
}
