import { createHmac, timingSafeEqual } from "node:crypto";

const accountOrigin = "https://velyon-play-git-preview-v2-roberts-projects-36e32c85.vercel.app";
export const cookieName = "__Host-velyon-password-session";
const accountId = /^[a-f0-9]{64}$/;

export function accountEnabled() {
  return process.env.VERCEL_ENV === "preview" ||
    (process.env.VERCEL_ENV === "production" && process.env.VITE_PROFILE_SYNC === "1");
}

export function isAccountOrigin(origin: unknown, host: unknown) {
  if (typeof host !== "string" || origin !== "https://" + host) return false;
  return (process.env.VERCEL_ENV === "production" && host === process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    origin === accountOrigin || host === process.env.VERCEL_URL || host === process.env.VERCEL_BRANCH_URL;
}

export function readCookie(header: string | undefined, name: string) {
  return header?.split(";").map(part => part.trim()).find(part => part.startsWith(name + "="))?.slice(name.length + 1);
}

export function signSession(id: string, expires: number, secret: string) {
  const value = id + "." + expires;
  return value + "." + createHmac("sha256",secret).update(value).digest("hex");
}

export function readAccount(header: string | undefined) {
  const secret = process.env.VELYON_ACCOUNT_SESSION_SECRET;
  const token = readCookie(header,cookieName);
  if (!secret || secret.length < 32 || !token) return null;
  const [id, expiry, signature, ...extra] = token.split(".");
  if (extra.length || !accountId.test(id) || !/^[0-9]+$/.test(expiry || "") ||
      !/^[a-f0-9]{64}$/.test(signature || "") || Number(expiry) <= Date.now()) return null;
  const expected = signSession(id,Number(expiry),secret).split(".")[2];
  return timingSafeEqual(Buffer.from(signature,"hex"),Buffer.from(expected,"hex")) ? id : null;
}

export function secureCookie(name: string, value: string, maxAge: number) {
  return name + "=" + value + "; Path=/; Max-Age=" + maxAge + "; Secure; HttpOnly; SameSite=Lax";
}
