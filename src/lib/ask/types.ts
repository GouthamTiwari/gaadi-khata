// What a question can be about. Its own file so the owner's screen can use it
// without downloading the word lists.

import type { MsgKey } from "@/lib/i18n/core";
import type { Category, DocKind, PaymentMode } from "@/lib/types";

export const TOPICS = ["spend", "freight", "earning", "cash", "mileage", "check", "where", "papers"] as const;
export type Topic = (typeof TOPICS)[number];

export const PERIODS = ["today", "yesterday", "week", "month", "last_month"] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_KEY: Record<Period, MsgKey> = {
  today: "dash.today",
  yesterday: "when.yesterday",
  week: "dash.last7",
  month: "when.month",
  last_month: "when.lastMonth",
};

export interface Question {
  topic: Topic;
  category: Category | null;
  payment: PaymentMode | null;
  /** One paper ("insurance"); null = any of them. */
  doc: DocKind | null;
  period: Period;
  truckId: number | null;
  driverId: number | null;
}
