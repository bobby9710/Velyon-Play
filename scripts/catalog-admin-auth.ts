import { createHash, timingSafeEqual } from "node:crypto";

export function catalogAdminAuthorized(auth: string | undefined, key: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return typeof auth === "string" && auth.startsWith("Bearer ") &&
    timingSafeEqual(digest(auth.slice(7)), digest(key));
}
