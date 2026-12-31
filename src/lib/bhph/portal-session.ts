// The customer's signed-in cookie: sealed, HTTP-only, 30 days. Staff and customer cookies are separate; one never opens the other.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isConfigured, sessionSecret } from "@/lib/auth/config";
import { seal, unseal } from "@/lib/auth/crypto";
import { isPortalHost } from "./portal-core";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { accountsFor, portalSessionOk } from "./portal-store";

export const PORTAL_COOKIE = "__Host-ad_portal";
const MAX_AGE = 60 * 60 * 24 * 30;
type Session = { phone: string; exp: number; v?: number };

export async function setPortalSession(phone: string, v: number) {
  const value: Session = { phone, exp: Date.now() + MAX_AGE * 1000, v };
  (await cookies()).set(PORTAL_COOKIE, seal(value, sessionSecret()), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: MAX_AGE });
}
export async function clearPortalSession() {
  (await cookies()).set(PORTAL_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
}
/** The signed-in customer's phone, or null. Re-checks that the login still exists and the password has not changed since, so turning access off (or a password reset) signs old devices out at once. */
export async function getPortalPhone(): Promise<string | null> {
  if (!isConfigured()) return null;
  const s = unseal<Session>((await cookies()).get(PORTAL_COOKIE)?.value, sessionSecret());
  if (!s || s.exp < Date.now() || !(await portalSessionOk(s.phone, s.v ?? 0))) return null;
  return s.phone;
}
// Staff preview: lets a signed-in manager see exactly what one customer sees. Read-only: the customer's own buttons (pay, save card, change password)
// all use getPortalPhone(), which ignores this cookie, so nothing can be paid or changed from a preview. Expires after 30 minutes.
export const PREVIEW_COOKIE = "__Host-ad_preview";
type Preview = { phone: string; loanId: string; name: string; exp: number };

export async function setPreview(phone: string, loanId: string, name: string) {
  const value: Preview = { phone, loanId, name, exp: Date.now() + 30 * 60 * 1000 };
  (await cookies()).set(PREVIEW_COOKIE, seal(value, sessionSecret()), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * 60 });
}
export async function clearPreview() {
  (await cookies()).set(PREVIEW_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
}
/** The preview in progress, only while a staff member who may see loans is still signed in. */
export async function getPreview(): Promise<{ phone: string; loanId: string; name: string } | null> {
  if (!isConfigured()) return null;
  const s = unseal<Preview>((await cookies()).get(PREVIEW_COOKIE)?.value, sessionSecret());
  if (!s || s.exp < Date.now()) return null;
  const staff = await getStaffSession();
  if (!staff || !can.viewLoans(staff.role)) return null;
  return { phone: s.phone, loanId: s.loanId, name: s.name };
}

/** "" on the portal address (pay.autoonemotorstx.com/payments), "/portal" anywhere else. */
export async function portalBase(): Promise<string> {
  return isPortalHost((await headers()).get("host")) ? "" : "/portal";
}

/** For signed-in pages: the customer's accounts (open ones first), or send them to sign in. */
export async function requirePortal() {
  const base = await portalBase();
  const phone = (await getPortalPhone()) ?? (await getPreview())?.phone ?? null;
  if (!phone) redirect(`${base}/login`);
  return { phone, base, accounts: await accountsFor(phone) };
}
