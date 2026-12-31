"use server";
import { redirect } from "next/navigation";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { PORTAL_HOST } from "@/lib/portal-host";
import { clearPortalSession, getPortalPhone, portalBase, setPortalSession } from "@/lib/bhph/portal-session";
import { sendResetCode } from "@/lib/bhph/portal-send";
import * as portal from "@/lib/bhph/portal-store";
import { createClaim } from "@/lib/bhph/claims-store";
import { finishBank, removeAutopay, saveCard, startBank } from "@/lib/bhph/autopay-store";
import { createCheckout } from "@/lib/bhph/square-store";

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
  await setPortalSession(r.phone, r.v);
  redirect((await portalBase()) || "/");
}
export async function portalActivateAction(token: string, _prev: PortalResult | null, form: FormData): Promise<PortalResult> {
  const pw = String(form.get("password") ?? "");
  if (pw !== String(form.get("again") ?? "")) return { ok: false, error: "The two passwords don't match." };
  const r = await portal.activate(token, pw);
  if (!r.ok) return r;
  await setPortalSession(r.phone, r.v);
  redirect((await portalBase()) || "/");
}

// Forgot password. The answer is the same whether or not the number has a sign-in, so nobody can use this to find out who is a customer.
const CODE_SENT = "If that number has a sign-in, we just texted it a 6-digit code. It can take a minute.";
export async function portalForgotAction(_prev: PortalResult | null, form: FormData): Promise<PortalResult> {
  const s = await portal.startReset(String(form.get("phone") ?? ""));
  if (!s.ok) return s.reason === "invalid" ? { ok: false, error: "Enter the 10-digit phone number you signed up with." } : { ok: true, message: CODE_SENT };
  const sent = await sendResetCode(s.phone, s.code);
  if (sent.status === "failed") {
    await portal.cancelReset(s.phone); // so they can ask again right away
    console.error("portal reset text failed:", sent.error);
  }
  return { ok: true, message: CODE_SENT };
}
export async function portalResetAction(_prev: PortalResult | null, form: FormData): Promise<PortalResult> {
  const pw = String(form.get("password") ?? "");
  if (pw !== String(form.get("again") ?? "")) return { ok: false, error: "The two passwords don't match." };
  const r = await portal.finishReset(String(form.get("phone") ?? ""), String(form.get("code") ?? ""), pw);
  if (!r.ok) return r;
  await setPortalSession(r.phone, r.v);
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
  if (!r.ok) return r;
  await setPortalSession(phone, r.v); // this device stays signed in; every other one is signed out
  return { ok: true, message: "Password changed. Other phones and computers were signed out." };
}

// --- online payment (Square) ---
export async function startOnlinePaymentAction(loanId: string, cents: number): Promise<PortalResult> {
  const phone = await getPortalPhone();
  if (!phone) return { ok: false, error: "Please sign in again." };
  if (!UUID.test(loanId)) return { ok: false, error: "Refresh the page and try again." };
  const r = await createCheckout(phone, loanId, Math.round(Number(cents)));
  return r.ok ? { ok: true, url: r.url } : r;
}

// --- autopay (customer side) ---
const LOAN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function saveCardAction(loanId: string, role: "main" | "backup", token: string, agreed: boolean): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const phone = await getPortalPhone();
  if (!phone) return { ok: false, error: "Please sign in again." };
  if (!LOAN_ID.test(loanId) || (role !== "main" && role !== "backup")) return { ok: false, error: "Refresh the page and try again." };
  const r = await saveCard(phone, loanId, role, String(token ?? ""), Boolean(agreed));
  return r.ok ? { ok: true, message: `${r.label} saved.` } : r;
}
export async function startBankAction(loanId: string, role: "main" | "backup", token: string): Promise<{ ok: true; bankAccountId: string; label: string } | { ok: false; error: string }> {
  const phone = await getPortalPhone();
  if (!phone) return { ok: false, error: "Please sign in again." };
  if (!LOAN_ID.test(loanId) || (role !== "main" && role !== "backup")) return { ok: false, error: "Refresh the page and try again." };
  return startBank(phone, loanId, role, String(token ?? ""));
}
export async function finishBankAction(loanId: string, role: "main" | "backup", bankAccountId: string, authToken: string, agreed: boolean): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const phone = await getPortalPhone();
  if (!phone) return { ok: false, error: "Please sign in again." };
  if (!LOAN_ID.test(loanId) || (role !== "main" && role !== "backup")) return { ok: false, error: "Refresh the page and try again." };
  const r = await finishBank(phone, loanId, role, String(bankAccountId ?? ""), String(authToken ?? ""), Boolean(agreed));
  return r.ok ? { ok: true, message: `${r.label} saved.` } : r;
}
export async function turnOffAutopayAction(loanId: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const phone = await getPortalPhone();
  if (!phone) return { ok: false, error: "Please sign in again." };
  const own = (await portal.accountsFor(phone)).some((a) => a.id === loanId);
  if (!own) return { ok: false, error: "Refresh the page and try again." };
  await removeAutopay(loanId, `portal:${phone}`);
  return { ok: true, message: "Autopay is off." };
}

// --- "I sent it" (Zelle / Cash App): staff confirm before it counts ---
export async function claimPaymentAction(loanId: string, method: string, amount: string): Promise<PortalResult> {
  const phone = await getPortalPhone();
  if (!phone) return { ok: false, error: "Please sign in again." };
  if (!UUID.test(loanId)) return { ok: false, error: "Refresh the page and try again." };
  const cents = Math.round(parseFloat(String(amount ?? "").replace(/[^0-9.]/g, "")) * 100);
  const r = await createClaim(phone, loanId, cents, String(method));
  return r.ok ? { ok: true, message: "Sent." } : r;
}

export async function portalEmailAction(_prev: PortalResult | null, form: FormData): Promise<PortalResult> {
  const phone = await getPortalPhone();
  if (!phone) return { ok: false, error: "Please sign in again." };
  const email = String(form.get("email") ?? "");
  const r = await portal.setPortalEmail(phone, email);
  return r.ok ? { ok: true, message: email.trim() ? "Email saved." : "Email removed." } : r;
}
