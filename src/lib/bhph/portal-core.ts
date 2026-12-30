// Pure helpers for the customer portal: phone numbers, passwords, invite tokens and which host is the portal.
// Relative imports only so these can be unit tested directly.
import crypto from "node:crypto";

export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;
export const INVITE_DAYS = 7;
export const RESET_MINUTES = 10; // how long a texted code works
export const RESET_MAX_TRIES = 5; // wrong guesses before the code is thrown away
export const RESET_GAP_SECONDS = 60; // minimum wait between codes
export const RESET_PER_HOUR = 5; // most codes one phone number can ask for in an hour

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

/** A random 6-digit code, e.g. "042917". */
export const newResetCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
/** What the customer typed, as 6 digits (spaces and dashes ignored), or null. */
export function cleanResetCode(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "");
  return /^\d{6}$/.test(d) ? d : null;
}
/** Codes are short, so the phone number is mixed in; the code itself is never stored. */
export const hashResetCode = (phone: string, code: string) => crypto.createHash("sha256").update(`reset:${phone}:${code}`).digest("hex");

export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export function resetCodeText(code: string): string {
  return `Your sign-in code is ${code}. It works for ${RESET_MINUTES} minutes. If you didn't ask for it, ignore this text.`;
}

export { isPortalHost, PORTAL_HOST, portalRewritePath } from "../portal-host.ts";
