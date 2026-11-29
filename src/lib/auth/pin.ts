// PIN hashing. Server-only (node:crypto). A 4-digit PIN has only 10,000
// values, so the hash alone cannot protect it; scrypt makes each guess slow
// and the per-username lockout (lockout.ts) stops online guessing.

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/** What a users row stores: both hex strings. */
export interface PinHash {
  pin_hash: string;
  pin_salt: string;
}

const KEY_BYTES = 32;
const SALT_BYTES = 16;
// Node's defaults (N = 2^14, r = 8, p = 1): about 16 MB and tens of ms per
// hash. Written out so a Node upgrade cannot silently change stored hashes.
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function derive(pin: string, saltHex: string): Buffer {
  return scryptSync(pin, Buffer.from(saltHex, "hex"), KEY_BYTES, SCRYPT_OPTIONS);
}

/** Hashes a PIN with a fresh random salt (one salt per user). */
export function hashPin(pin: string): PinHash {
  const pin_salt = randomBytes(SALT_BYTES).toString("hex");
  return { pin_hash: derive(pin, pin_salt).toString("hex"), pin_salt };
}

/** Constant-time check of a PIN against a stored hash. */
export function verifyPin(pin: string, stored: PinHash): boolean {
  const expected = Buffer.from(stored.pin_hash, "hex");
  if (expected.length !== KEY_BYTES || !/^[0-9a-f]+$/i.test(stored.pin_salt)) return false;
  return timingSafeEqual(derive(pin, stored.pin_salt), expected);
}

let dummy: PinHash | null = null;

/**
 * Runs one scrypt for an unknown username, so "no such user" takes as long
 * as "wrong PIN" and the answer time does not reveal which usernames exist.
 */
export function burnPinCheck(pin: string): void {
  dummy ??= hashPin("0000");
  verifyPin(pin, dummy);
}
