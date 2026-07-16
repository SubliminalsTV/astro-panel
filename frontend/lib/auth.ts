// Simple single-password app login for the panel. On success we set an httpOnly
// cookie whose value is an HMAC of a server-only secret, so it can't be forged
// without the secret. If ASTROPANEL_APP_PASSWORD is unset, auth is disabled
// (open mode) -- fine behind a private network, but set it for anything shared.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "ap_session";

function appPassword(): string {
  return process.env.ASTROPANEL_APP_PASSWORD ?? "";
}

function secret(): string {
  return process.env.ASTROPANEL_SESSION_SECRET || appPassword();
}

export function authEnabled(): boolean {
  return appPassword().length > 0;
}

export function sessionToken(): string {
  return createHmac("sha256", secret()).update("astropanel-session-v1").digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function isValidSession(value: string | undefined): boolean {
  if (!authEnabled()) return true;
  if (!value) return false;
  return safeEqual(value, sessionToken());
}

export function passwordOk(input: unknown): boolean {
  if (typeof input !== "string") return false;
  return safeEqual(input, appPassword());
}
