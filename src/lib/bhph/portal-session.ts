// The customer's signed-in cookie: sealed, HTTP-only, 30 days. Staff and customer cookies are separate; one never opens the other.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isConfigured, sessionSecret } from "@/lib/auth/config";
import { seal, unseal } from "@/lib/auth/crypto";
import { isPortalHost } from "./portal-core";
import { accountsFor, portalUserExists } from "./portal-store";

export const PORTAL_COOKIE = "__Host-ad_portal";
const MAX_AGE = 60 * 60 * 24 * 30;
type Session = { phone: string; exp: number };

export async function setPortalSession(phone: string) {
  const value: Session = { phone, exp: Date.now() + MAX_AGE * 1000 };
  (await cookies()).set(PORTAL_COOKIE, seal(value, sessionSecret()), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: MAX_AGE });
}
export async function clearPortalSession() {
  (await cookies()).set(PORTAL_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
}
/** The signed-in customer's phone, or null. Re-checks that the login still exists, so turning access off works at once. */
export async function getPortalPhone(): Promise<string | null> {
  if (!isConfigured()) return null;
  const s = unseal<Session>((await cookies()).get(PORTAL_COOKIE)?.value, sessionSecret());
  if (!s || s.exp < Date.now() || !(await portalUserExists(s.phone))) return null;
  return s.phone;
}
/** "" on the portal address (pay.autoonemotorstx.com/payments), "/portal" anywhere else. */
export async function portalBase(): Promise<string> {
  return isPortalHost((await headers()).get("host")) ? "" : "/portal";
}

/** For signed-in pages: the customer's accounts (open ones first), or send them to sign in. */
export async function requirePortal() {
  const base = await portalBase();
  const phone = await getPortalPhone();
  if (!phone) redirect(`${base}/login`);
  return { phone, base, accounts: await accountsFor(phone) };
}
