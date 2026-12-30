// Pure helpers for the customer portal: phone numbers, passwords, invite tokens and which host is the portal.
// Relative imports only so these can be unit tested directly.
import crypto from "node:crypto";

export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;
export const INVITE_DAYS = 7;

/** 10 digits or null. Accepts (214) 555-0100, 214-555-0100, +1 214 555 0100. */
export function normalizePhone(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "").replace(/^1(\d{10})$/, "$1");
  return /^\d{10}$/.test(d) ? d : null;
}

export function passwordProblem(p: string): string | null {
  if (p.length < 8) return "Use at least 8 characters.";
  if (p.length > 100) return "That password is too long.";
  if (/^(.)\1+$/.test(p) || /^(12345678|password|password1|qwertyui)/i.test(p)) return "That password is too easy to guess. Pick another.";
  return null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64);
  return `s1.${salt.toString("base64url")}.${key.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  // Always do the same work, so an unknown phone number can't be told apart by speed.
  const [tag, salt, key] = (stored ?? "s1.AAAAAAAAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA").split(".");
  const expected = Buffer.from(key ?? "", "base64url");
  const actual = crypto.scryptSync(password, Buffer.from(salt ?? "", "base64url"), expected.length || 64);
  return Boolean(stored) && tag === "s1" && expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export { isPortalHost, PORTAL_HOST, portalRewritePath } from "../portal-host.ts";
