// Input rules for accounts and fleet (docs/V2_CONTRACT.md §3). Pure functions:
// each returns the cleaned value or null, and the route turns null into a 400.

import { randomInt } from "node:crypto";
import { isAppLang, type AppLang } from "@/lib/langs";

/** 3–20 lowercase letters, digits or underscore. Input is trimmed and lower-cased first. */
export function cleanUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const u = raw.trim().toLowerCase();
  return /^[a-z0-9_]{3,20}$/.test(u) ? u : null;
}

/** Exactly 4 digits. A JSON number like 1234 is accepted too (a leading 0 cannot be a number). */
export function cleanPin(raw: unknown): string | null {
  const s = typeof raw === "number" && Number.isInteger(raw) ? String(raw) : raw;
  if (typeof s !== "string") return null;
  return /^\d{4}$/.test(s) ? s : null;
}

/**
 * A person, fleet or city name: any script, trimmed, inner spaces collapsed,
 * 1..max characters, no control characters.
 */
export function cleanName(raw: unknown, max = 40): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\s+/g, " ").trim();
  if (s.length === 0 || [...s].length > max) return null;
  if (/[\u0000-\u001f\u007f]/.test(s)) return null;
  return s;
}

export function cleanLang(raw: unknown): AppLang | null {
  return isAppLang(raw) ? raw : null;
}

/**
 * Vehicle number: upper case, single spaces, 4–15 characters of A–Z, 0–9 and
 * spaces, with at least one letter and one digit. Lenient on layout on
 * purpose (old, new and BH-series plates differ); uniqueness ignores spaces.
 */
export function cleanPlate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const p = raw.replace(/\s+/g, " ").trim().toUpperCase();
  if (!/^[A-Z0-9 ]{4,15}$/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return null;
  return p;
}

/** The plate with spaces removed, for "same truck?" checks ("TS08UA4521" = "TS08 UA 4521"). */
export function plateKey(plate: string): string {
  return plate.replace(/ /g, "");
}

/** km per litre, 0.5–30 with at most one decimal → stored ×10 as an integer (3.5 → 35). */
export function cleanMileageX10(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const x10 = Math.round(raw * 10);
  if (Math.abs(raw * 10 - x10) > 1e-6) return null; // more than one decimal place
  return x10 >= 5 && x10 <= 300 ? x10 : null;
}

/** A whole number in [min, max] (JSON number only). */
export function cleanInt(raw: unknown, min: number, max: number): number | null {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw >= min && raw <= max ? raw : null;
}

/** A positive whole-number id from JSON or from a URL segment. */
export function cleanId(raw: unknown): number | null {
  if (typeof raw === "string") {
    if (!/^\d{1,9}$/.test(raw)) return null;
    raw = Number(raw);
  }
  return cleanInt(raw, 1, 999_999_999);
}

// Join codes ------------------------------------------------------------------

/** No 0/O, 1/I/L: the characters people misread when a code is said or written down. */
export const JOIN_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const JOIN_CODE_LENGTH = 6;

export function generateJoinCode(): string {
  let code = "";
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) code += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)];
  return code;
}

/**
 * What a driver typed: upper-cased, spaces and dashes dropped. Any 6 letters
 * or digits are accepted here (the seeded demo code DEMO42 has an O); the
 * lookup decides whether the code exists.
 */
export function cleanJoinCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const c = raw.replace(/[\s-]+/g, "").toUpperCase();
  return /^[A-Z0-9]{6}$/.test(c) ? c : null;
}
