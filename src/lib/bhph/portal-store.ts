// Customer portal data: sign-ins, and a safe view of a customer's own financing accounts (never staff notes, promises or history).
import { readyDb } from "@/lib/db";
import { randomToken } from "@/lib/auth/crypto";
import { cleanResetCode, hashPassword, hashResetCode, hashToken, INVITE_DAYS, LOCK_MINUTES, MAX_FAILED, newResetCode, normalizePhone, passwordProblem, RESET_GAP_SECONDS, RESET_MAX_TRIES, RESET_MINUTES, RESET_PER_HOUR, verifyPassword } from "./portal-core";
import { scheduleRows, todayInTexas, type ScheduleRow } from "./loan-math";
import { getLoanDetail, termsOf } from "./store";

export type PortalAccount = {
  id: string; accountNo: string; customerName: string; vehicle: string; vinEnding: string | null; state: string;
  financedCents: number; paidCents: number; leftCents: number; paymentCents: number; frequency: string;
  nextDue: string | null; nextCents: number | null; lateCents: number; daysLate: number;
  payments: { id: string; receiptNo: number; paidOn: string; amountCents: number; method: string }[];
  schedule: ScheduleRow[];
};

/** Staff: make (or renew) a sign-in link for the phone number on this account. The token is shown once and never stored. */
export async function createInvite(loanId: string, by: string): Promise<{ ok: true; token: string; phone: string } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "The database isn't ready." };
  const [l] = await sql`select phone from bhph_loans where id = ${loanId}`;
  const phone = normalizePhone(l?.phone);
  if (!phone) return { ok: false, error: "This account has no valid phone number. Add one first." };
  const token = randomToken(24);
  await sql`insert into bhph_portal_users (phone, invite_hash, invite_expires, created_by)
    values (${phone}, ${hashToken(token)}, now() + ${INVITE_DAYS + " days"}::interval, ${by})
    on conflict (phone) do update set invite_hash = excluded.invite_hash, invite_expires = excluded.invite_expires, created_by = excluded.created_by`;
  return { ok: true, token, phone };
}

export async function portalStatus(loanId: string): Promise<{ phone: string | null; hasLogin: boolean; lastLogin: string | null; invitePending: boolean }> {
  const sql = await readyDb();
  if (!sql) return { phone: null, hasLogin: false, lastLogin: null, invitePending: false };
  const [r] = await sql`select l.phone, u.password_hash is not null as has_login, u.last_login::text as last_login, (u.invite_hash is not null and u.invite_expires > now()) as pending
    from bhph_loans l left join bhph_portal_users u on u.phone = l.phone where l.id = ${loanId}`;
  return { phone: (r?.phone as string) ?? null, hasLogin: Boolean(r?.has_login), lastLogin: (r?.last_login as string) ?? null, invitePending: Boolean(r?.pending) };
}

export async function revokePortal(phone: string): Promise<void> {
  const sql = await readyDb();
  if (sql) await sql`delete from bhph_portal_users where phone = ${phone}`;
}

export async function inviteInfo(token: string): Promise<{ phone: string } | null> {
  const sql = await readyDb();
  if (!sql || token.length < 10) return null;
  const [r] = await sql`select phone from bhph_portal_users where invite_hash = ${hashToken(token)} and invite_expires > now()`;
  return r ? { phone: r.phone as string } : null;
}

export async function activate(token: string, password: string): Promise<{ ok: true; phone: string; v: number } | { ok: false; error: string }> {
  const bad = passwordProblem(password);
  if (bad) return { ok: false, error: bad };
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "The portal isn't ready. Try again in a minute." };
  const [r] = await sql`update bhph_portal_users set password_hash = ${hashPassword(password)}, invite_hash = null, invite_expires = null, failed_logins = 0, locked_until = null, last_login = now()
    where invite_hash = ${hashToken(token)} and invite_expires > now() returning phone, pw_version`;
  return r ? { ok: true, phone: r.phone as string, v: Number(r.pw_version) } : { ok: false, error: "This link has expired or was already used. Ask the dealership for a new one." };
}

export async function login(phoneRaw: string, password: string): Promise<{ ok: true; phone: string; v: number } | { ok: false; error: string }> {
  const generic = { ok: false as const, error: "That phone number and password don't match." };
  const phone = normalizePhone(phoneRaw);
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "The portal isn't ready. Try again in a minute." };
  const [u] = phone ? await sql`select password_hash, pw_version, locked_until > now() as locked from bhph_portal_users where phone = ${phone}` : [];
  if (u?.locked) return { ok: false, error: `Too many tries. Wait ${LOCK_MINUTES} minutes, or tap "Forgot password?" to set a new one.` };
  const ok = verifyPassword(password, (u?.password_hash as string) ?? null);
  if (!ok || !phone || !u) {
    if (u) await sql`update bhph_portal_users set
      failed_logins = case when failed_logins + 1 >= ${MAX_FAILED} then 0 else failed_logins + 1 end,
      locked_until = case when failed_logins + 1 >= ${MAX_FAILED} then now() + ${LOCK_MINUTES + " minutes"}::interval else locked_until end
      where phone = ${phone}`;
    return generic;
  }
  await sql`update bhph_portal_users set failed_logins = 0, locked_until = null, last_login = now() where phone = ${phone}`;
  return { ok: true, phone, v: Number(u.pw_version) };
}

export async function changePassword(phone: string, current: string, next: string): Promise<{ ok: true; v: number } | { ok: false; error: string }> {
  const bad = passwordProblem(next);
  if (bad) return { ok: false, error: bad };
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  const [u] = await sql`select password_hash from bhph_portal_users where phone = ${phone}`;
  if (!u || !verifyPassword(current, u.password_hash as string)) return { ok: false, error: "Your current password isn't right." };
  // A new version signs out every other phone or computer that was signed in with the old password.
  const [n] = await sql`update bhph_portal_users set password_hash = ${hashPassword(next)}, pw_version = pw_version + 1 where phone = ${phone} returning pw_version`;
  return { ok: true, v: Number(n.pw_version) };
}

export async function portalUserExists(phone: string): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) return false;
  const [r] = await sql`select 1 as x from bhph_portal_users where phone = ${phone} and password_hash is not null`;
  return Boolean(r);
}

/** Is this signed-in cookie still good? False once access is turned off or the password was changed somewhere else. */
export async function portalSessionOk(phone: string, v: number): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) return false;
  const [r] = await sql`select 1 as x from bhph_portal_users where phone = ${phone} and password_hash is not null and pw_version = ${v}`;
  return Boolean(r);
}

export type ResetStart = { ok: true; code: string; phone: string } | { ok: false; reason: "invalid" | "none" | "wait" | "limit" };

/** Forgot password, step 1: make a 6-digit code for a customer who already has a password. The caller texts it. */
export async function startReset(phoneRaw: string): Promise<ResetStart> {
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { ok: false, reason: "invalid" };
  const sql = await readyDb();
  if (!sql) return { ok: false, reason: "none" };
  const code = newResetCode();
  const [r] = await sql`update bhph_portal_users set
      reset_hash = ${hashResetCode(phone, code)}, reset_expires = now() + ${RESET_MINUTES + " minutes"}::interval, reset_attempts = 0, reset_sent_at = now(),
      reset_sends = case when reset_window_start is null or reset_window_start < now() - interval '1 hour' then 1 else reset_sends + 1 end,
      reset_window_start = case when reset_window_start is null or reset_window_start < now() - interval '1 hour' then now() else reset_window_start end
    where phone = ${phone} and password_hash is not null
      and (reset_sent_at is null or reset_sent_at <= now() - ${RESET_GAP_SECONDS + " seconds"}::interval)
      and (reset_window_start is null or reset_window_start < now() - interval '1 hour' or reset_sends < ${RESET_PER_HOUR})
    returning phone`;
  if (r) return { ok: true, code, phone };
  const [u] = await sql`select reset_sent_at > now() - ${RESET_GAP_SECONDS + " seconds"}::interval as soon from bhph_portal_users where phone = ${phone} and password_hash is not null`;
  return { ok: false, reason: !u ? "none" : u.soon ? "wait" : "limit" };
}

/** The text didn't go out, so the code is useless: throw it away and let them ask again at once. */
export async function cancelReset(phone: string): Promise<void> {
  const sql = await readyDb();
  if (sql) await sql`update bhph_portal_users set reset_hash = null, reset_expires = null, reset_sent_at = null, reset_sends = greatest(reset_sends - 1, 0) where phone = ${phone}`;
}

/** Forgot password, step 2: the code from the text plus a new password. Signs every older device out. */
export async function finishReset(phoneRaw: string, codeRaw: string, next: string): Promise<{ ok: true; phone: string; v: number } | { ok: false; error: string }> {
  const phone = normalizePhone(phoneRaw);
  const code = cleanResetCode(codeRaw);
  if (!phone) return { ok: false, error: "Enter the phone number the code was sent to." };
  if (!code) return { ok: false, error: "The code is 6 numbers." };
  const bad = passwordProblem(next);
  if (bad) return { ok: false, error: bad };
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "The portal isn't ready. Try again in a minute." };
  const [r] = await sql`update bhph_portal_users set
      password_hash = ${hashPassword(next)}, pw_version = pw_version + 1, invite_hash = null, invite_expires = null,
      reset_hash = null, reset_expires = null, reset_attempts = 0, failed_logins = 0, locked_until = null, last_login = now()
    where phone = ${phone} and reset_hash = ${hashResetCode(phone, code)} and reset_expires > now() and reset_attempts < ${RESET_MAX_TRIES}
    returning phone, pw_version`;
  if (r) return { ok: true, phone, v: Number(r.pw_version) };
  // A wrong guess uses up one try; after the last one the code is thrown away.
  await sql`update bhph_portal_users set
      reset_attempts = reset_attempts + 1,
      reset_hash = case when reset_attempts + 1 >= ${RESET_MAX_TRIES} then null else reset_hash end
    where phone = ${phone} and reset_hash is not null and reset_expires > now()`;
  return { ok: false, error: "That code isn't right, or it ran out. Check the text, or ask for a new code." };
}

/** Every financing account on this phone number, in the portal's safe shape. */
export async function accountsFor(phone: string, now = new Date()): Promise<PortalAccount[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const ids = await sql`select id from bhph_loans where phone = ${phone} order by (status = 'active') desc, created_at desc`;
  const today = todayInTexas(now);
  const out: PortalAccount[] = [];
  for (const { id } of ids) {
    const d = await getLoanDetail(id as string, now);
    if (!d) continue;
    const l = d.loan;
    out.push({
      id: l.id, accountNo: l.accountNo, customerName: l.customerName, vehicle: l.vehicle, vinEnding: l.vinEnding, state: l.state,
      financedCents: l.startingCents + l.adjustmentCents, paidCents: l.paidCents, leftCents: l.money.leftCents, paymentCents: l.paymentCents, frequency: l.frequency,
      nextDue: l.money.next?.due ?? null, nextCents: l.money.next?.cents ?? null, lateCents: l.money.lateCents, daysLate: l.money.daysLate,
      payments: d.payments.filter((p) => !p.voidedAt).map((p) => ({ id: p.id, receiptNo: p.receiptNo, paidOn: p.paidOn, amountCents: p.amountCents, method: p.method })),
      schedule: scheduleRows(termsOf(l), l.paidCents, today, 12).filter((r) => r.state !== "paid").slice(0, 6),
    });
  }
  return out;
}

/** The email on the customer's accounts (they may not have one). */
export async function getPortalEmail(phone: string): Promise<string | null> {
  const sql = await readyDb();
  if (!sql) return null;
  const [r] = await sql`select email from bhph_loans where phone = ${phone} and email is not null and email <> '' order by created_at desc limit 1`;
  return (r?.email as string) ?? null;
}

/** The customer adds, changes or clears their email. It is saved on all of their accounts. */
export async function setPortalEmail(phone: string, email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  const e = email.trim().toLowerCase();
  if (e.length > 160 || (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))) return { ok: false, error: "That email doesn't look right." };
  await sql`update bhph_loans set email = ${e || null} where phone = ${phone}`;
  return { ok: true };
}
