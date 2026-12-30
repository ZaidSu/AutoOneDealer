"use server";
import { redirect } from "next/navigation";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { PORTAL_HOST } from "@/lib/portal-host";
import { clearPortalSession, getPortalPhone, portalBase, setPortalSession } from "@/lib/bhph/portal-session";
import * as portal from "@/lib/bhph/portal-store";

export type PortalResult = { ok: true; message?: string; url?: string } | { ok: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// --- staff side ---
export async function createPortalInviteAction(loanId: string): Promise<PortalResult> {
  const staff = await getStaffSession();
  if (!staff || !can.viewLoans(staff.role)) return { ok: false, error: "Only the owner and managers can do this." };
  if (!UUID.test(loanId)) return { ok: false, error: "Refresh the page and try again." };
  const r = await portal.createInvite(loanId, staff.email);
  if (!r.ok) return r;
  const host = process.env.PORTAL_HOST || PORTAL_HOST;
  return { ok: true, url: `https://${host}/activate/${r.token}`, message: "Link ready. It works for 7 days, one time." };
}
export async function revokePortalAction(loanId: string): Promise<PortalResult> {
  const staff = await getStaffSession();
  if (!staff || !can.viewLoans(staff.role)) return { ok: false, error: "Only the owner and managers can do this." };
  const st = await portal.portalStatus(loanId);
  if (!st.phone) return { ok: false, error: "No phone number on this account." };
  await portal.revokePortal(st.phone);
  return { ok: true, message: "Customer sign-in turned off." };
}

// --- customer side ---
export async function portalLoginAction(_prev: PortalResult | null, form: FormData): Promise<PortalResult> {
  const r = await portal.login(String(form.get("phone") ?? ""), String(form.get("password") ?? ""));
  if (!r.ok) return r;
  await setPortalSession(r.phone);
  redirect((await portalBase()) || "/");
}
export async function portalActivateAction(token: string, _prev: PortalResult | null, form: FormData): Promise<PortalResult> {
  const pw = String(form.get("password") ?? "");
  if (pw !== String(form.get("again") ?? "")) return { ok: false, error: "The two passwords don't match." };
  const r = await portal.activate(token, pw);
  if (!r.ok) return r;
  await setPortalSession(r.phone);
  redirect((await portalBase()) || "/");
}
export async function portalLogoutAction() {
  await clearPortalSession();
  redirect(`${await portalBase()}/login`);
}
export async function portalChangePasswordAction(_prev: PortalResult | null, form: FormData): Promise<PortalResult> {
  const phone = await getPortalPhone();
  if (!phone) return { ok: false, error: "Please sign in again." };
  const next = String(form.get("next") ?? "");
  if (next !== String(form.get("again") ?? "")) return { ok: false, error: "The two new passwords don't match." };
  const r = await portal.changePassword(phone, String(form.get("current") ?? ""), next);
  return r.ok ? { ok: true, message: "Password changed." } : r;
}
