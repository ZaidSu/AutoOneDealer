// Customer portal data: sign-ins, and a safe view of a customer's own financing accounts (never staff notes, promises or history).
import { readyDb } from "@/lib/db";
import { randomToken } from "@/lib/auth/crypto";
import { hashPassword, hashToken, INVITE_DAYS, LOCK_MINUTES, MAX_FAILED, normalizePhone, passwordProblem, verifyPassword } from "./portal-core";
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

export async function activate(token: string, password: string): Promise<{ ok: true; phone: string } | { ok: false; error: string }> {
  const bad = passwordProblem(password);
  if (bad) return { ok: false, error: bad };
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "The portal isn't ready. Try again in a minute." };
  const [r] = await sql`update bhph_portal_users set password_hash = ${hashPassword(password)}, invite_hash = null, invite_expires = null, failed_logins = 0, locked_until = null, last_login = now()
    where invite_hash = ${hashToken(token)} and invite_expires > now() returning phone`;
  return r ? { ok: true, phone: r.phone as string } : { ok: false, error: "This link has expired or was already used. Ask the dealership for a new one." };
}

export async function login(phoneRaw: string, password: string): Promise<{ ok: true; phone: string } | { ok: false; error: string }> {
  const generic = { ok: false as const, error: "That phone number and password don't match." };
  const phone = normalizePhone(phoneRaw);
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "The portal isn't ready. Try again in a minute." };
  const [u] = phone ? await sql`select password_hash, failed_logins, locked_until > now() as locked from bhph_portal_users where phone = ${phone}` : [];
  if (u?.locked) return { ok: false, error: `Too many tries. Wait ${LOCK_MINUTES} minutes and try again.` };
  const ok = verifyPassword(password, (u?.password_hash as string) ?? null);
  if (!ok || !phone || !u) {
    if (u) await sql`update bhph_portal_users set
      failed_logins = case when failed_logins + 1 >= ${MAX_FAILED} then 0 else failed_logins + 1 end,
      locked_until = case when failed_logins + 1 >= ${MAX_FAILED} then now() + ${LOCK_MINUTES + " minutes"}::interval else locked_until end
      where phone = ${phone}`;
    return generic;
  }
  await sql`update bhph_portal_users set failed_logins = 0, locked_until = null, last_login = now() where phone = ${phone}`;
  return { ok: true, phone };
}

export async function changePassword(phone: string, current: string, next: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const bad = passwordProblem(next);
  if (bad) return { ok: false, error: bad };
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  const [u] = await sql`select password_hash from bhph_portal_users where phone = ${phone}`;
  if (!u || !verifyPassword(current, u.password_hash as string)) return { ok: false, error: "Your current password isn't right." };
  await sql`update bhph_portal_users set password_hash = ${hashPassword(next)} where phone = ${phone}`;
  return { ok: true };
}

export async function portalUserExists(phone: string): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) return false;
  const [r] = await sql`select 1 as x from bhph_portal_users where phone = ${phone} and password_hash is not null`;
  return Boolean(r);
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
