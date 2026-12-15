import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);

export function normalizeEmail(value) {
  if (typeof value !== "string" || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) ? email : null;
}

export async function passwordHash(password, salt) {
  return (await derive(password, salt, 64, {
    N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024,
  })).toString("hex");
}

export async function verifyPassword(password, credentials) {
  const expected = credentials?.hash ?? "0".repeat(128);
  const actual = await passwordHash(password, credentials?.salt ?? "0".repeat(32));
  return timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex")) && !!credentials;
}
