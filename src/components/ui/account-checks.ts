// Pure form checks and answer handling for the welcome / sign-in screens.
// The server checks everything again (V2_CONTRACT §3); these only give quick,
// friendly messages before sending.

import type { MsgKey } from "@/lib/i18n/core";
import { sanitizePin } from "./pin-logic";

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const PIN_RE = /^\d{4}$/;
export const JOIN_CODE_RE = /^[A-Z0-9]{6}$/;

/** Usernames are lowercase; people often type a capital or a space by mistake. */
export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Join codes are shown in capitals; accept them typed any way, ignore spaces and dashes. */
export function normalizeJoinCode(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, "").slice(0, 6);
}

export function isValidUsername(raw: string): boolean {
  return USERNAME_RE.test(normalizeUsername(raw));
}

export function isValidPin(raw: string): boolean {
  return PIN_RE.test(sanitizePin(raw));
}

export function isValidJoinCode(raw: string): boolean {
  return JOIN_CODE_RE.test(normalizeJoinCode(raw));
}

export type FieldErrors = Partial<Record<"name" | "fleetName" | "username" | "pin" | "joinCode", MsgKey>>;

export interface AccountForm {
  name?: string;
  fleetName?: string;
  username: string;
  pin: string;
  joinCode?: string;
}

/** Check the fields a form has; returns {} when everything is fine. */
export function checkAccountForm(form: AccountForm, mode: "login" | "owner" | "driver"): FieldErrors {
  const errors: FieldErrors = {};
  if (mode === "driver" && !isValidJoinCode(form.joinCode ?? "")) errors.joinCode = "err.joinCodeInvalid";
  if (mode !== "login" && !(form.name ?? "").trim()) errors.name = "err.nameRequired";
  if (mode === "owner" && !(form.fleetName ?? "").trim()) errors.fleetName = "err.fleetNameRequired";
  if (!isValidUsername(form.username)) errors.username = "err.usernameInvalid";
  if (!isValidPin(form.pin)) errors.pin = "err.pinInvalid";
  return errors;
}

/** Turn an API failure (HTTP status + `{ error }` code) into a message key. */
export function apiErrorKey(status: number, code: unknown): MsgKey {
  if (status === 0) return "err.network";
  switch (code) {
    case "wrong_pin":
      return "err.wrongPin";
    case "locked":
      return "err.locked";
    case "username_taken":
      return "err.usernameTaken";
    case "bad_join_code":
      return "err.joinCodeNotFound";
    case "driver_removed":
      return "err.accountRemoved";
  }
  if (status === 401) return "err.wrongPin";
  if (status === 429) return "err.locked";
  return "err.server";
}

/** Where a signed-in user lands. */
export function homeFor(role: unknown): "/owner" | "/driver" {
  return role === "owner" ? "/owner" : "/driver";
}

/** "Try again in 15 min" / "in 2 h": the lock grows (1 min, 15 min, 1 h, 24 h), so the wait is the server's. */
export function lockedText(t: (key: MsgKey, vars?: Record<string, string | number>) => string, seconds: number): string {
  return seconds < 3600
    ? t("err.lockedMinutes", { n: Math.max(1, Math.ceil(seconds / 60)) })
    : t("err.lockedHours", { n: Math.ceil(seconds / 3600) });
}
