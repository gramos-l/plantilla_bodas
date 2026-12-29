import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "admin_session";

function getSecret(): string | null {
  const secret = import.meta.env.ADMIN_SESSION_SECRET;
  return secret || null;
}

export function checkPassword(password: string): boolean {
  const expected = import.meta.env.ADMIN_PASSWORD;
  if (!expected) return false;
  return password === expected;
}

export function createSessionToken(): string | null {
  const secret = getSecret();
  if (!secret) return null;
  return createHmac("sha256", secret).update("admin").digest("hex");
}

export function isValidSession(cookieValue: string | undefined): boolean {
  const expected = createSessionToken();
  if (!expected || !cookieValue) return false;
  const a = Buffer.from(cookieValue);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
