"use server";
// Buy Here Pay Here actions. Every one checks who is signed in and that their role may see loans.
// Money is read from what was typed into whole cents, and refused when it doesn't make sense.
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { FREQUENCIES, todayInTexas, type Freq } from "@/lib/bhph/loan-math";
import { centsFromTyped, centsFromTypedOrZero, isDay } from "@/lib/bhph/money";
import * as store from "@/lib/bhph/store";

export type LoanActionResult = { ok: true; message?: string; id?: string } | { ok: false; error: string };
const fail = (error: string): LoanActionResult => ({ ok: false, error });

async function staffOk() {
  const staff = await getStaffSession();
  if (!staff || !can.viewLoans(staff.role)) return null;
  return staff;
}
const NOT_ALLOWED = fail("Only the owner and managers can use Buy Here Pay Here. Sign in again if this is wrong.");

const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^1(\d{10})$/, "$1");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SYSTEMS = ["Desk Manager", "DealerCenter", "Paper", "Other"];

export type NewLoanInput = {
  customerName: string; phone: string; email: string; vehicle: string; vin: string; vinEnding: string; stockNumber: string; contractDate: string;
  startingBalance: string; balanceAsOf: string; payment: string; frequency: string; semiDay1: string; semiDay2: string; firstDue: string;
  behind: string; behindSince: string; officialSystem: string; officialAccount: string;
};

export async function createLoanAction(input: NewLoanInput): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  const today = todayInTexas();

  const customerName = clean(input.customerName, 80);
  if (customerName.length < 2) return fail("Enter the customer's name.");
  const phoneDigits = digits(input.phone);
  if (phoneDigits && phoneDigits.length !== 10) return fail("A phone number has 10 digits. Fix it or leave it blank.");
  const email = clean(input.email, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email doesn't look right. Fix it or leave it blank.");
  const vehicle = clean(input.vehicle, 100);
  if (vehicle.length < 4) return fail("Enter the car, like 2018 Infiniti Q50.");

  const { cleanVin } = await import("@/lib/inventory/store");
  const rawVin = clean(input.vin, 30);
  const vin = rawVin ? cleanVin(rawVin) : null;
  if (rawVin && !vin) return fail("That VIN doesn't look right. A VIN is 17 letters and numbers (no I, O or Q). Leave it blank if you only know the last 6.");
  const vinEnding = vin ? vin.slice(-6) : clean(input.vinEnding, 8).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!vinEnding) return fail("Enter the VIN, or at least the last 6 of it.");

  const startingCents = centsFromTyped(input.startingBalance);
  if (startingCents == null) return fail("Enter what is owed today, like 6300 or 6300.00. It has to be more than $0.");
  const paymentCents = centsFromTyped(input.payment);
  if (paymentCents == null) return fail("Enter the payment amount, like 450.");
  if (paymentCents > startingCents) return fail("The payment is more than what is owed. Check both amounts.");
  if (!FREQUENCIES.some((f) => f.value === input.frequency)) return fail("Pick how often payments are due.");
  const frequency = input.frequency as Freq;
  if (!isDay(input.firstDue)) return fail("Pick the first payment date the hub should expect.");
  if (!isDay(input.balanceAsOf)) return fail("Pick the date of the balance you typed.");
  if (input.balanceAsOf > today) return fail("The balance date can't be in the future.");
  const contractDate = isDay(input.contractDate) ? input.contractDate : null;

  let semimonthlyDays: [number, number] | null = null;
  if (frequency === "semimonthly") {
    const a = Number(input.semiDay1);
    const b = Number(input.semiDay2);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > 31 || b < 1 || b > 31 || a >= b) return fail("For twice a month, pick two days, like 1 and 15 (the smaller one first).");
    const firstDay = Number(input.firstDue.slice(8, 10));
    if (firstDay !== a && firstDay !== b) return fail(`For twice a month the first payment date has to fall on the ${a}th or the ${b}th.`);
    semimonthlyDays = [a, b];
  }

  const behindAtStartCents = centsFromTypedOrZero(input.behind);
  if (behindAtStartCents == null) return fail("Enter how much they are behind today, or 0.");
  if (behindAtStartCents > startingCents) return fail("They can't be behind by more than what is owed.");
  let behindSince: string | null = null;
  if (behindAtStartCents > 0) {
    if (!isDay(input.behindSince)) return fail("Pick the day they first fell behind. Late days count from there.");
    if (input.behindSince > today) return fail("The 'behind since' day can't be in the future.");
    behindSince = input.behindSince;
  }

  const officialSystem = SYSTEMS.includes(input.officialSystem) ? input.officialSystem : "Paper";
  const r = await store.createLoan({
    customerName, phone: phoneDigits || null, email: email || null, vehicle, vin, vinEnding, stockNumber: clean(input.stockNumber, 20) || null,
    contractDate, startingCents, balanceAsOf: input.balanceAsOf, paymentCents, frequency, semimonthlyDays, firstDue: input.firstDue,
    behindAtStartCents, behindSince, officialSystem, officialAccount: clean(input.officialAccount, 40) || null,
  }, staff.email);
  return r.ok ? { ok: true, id: r.id, message: "Loan added." } : fail(r.error);
}

export type PaymentFormInput = {
  loanId: string; amount: string; paidOn: string; method: string; reference: string; takenBy: string; note: string; requestId: string;
  /** The person confirmed a date more than 30 days back. */
  confirmedOld?: boolean;
};

export async function takePaymentAction(input: PaymentFormInput): Promise<LoanActionResult & { paymentId?: string; receiptNo?: number }> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(input.loanId) || !UUID.test(input.requestId)) return fail("Something went wrong with the form. Refresh the page and try again.");
  const amountCents = centsFromTyped(input.amount);
  if (amountCents == null) return fail("Enter the amount, like 450 or 450.00. It has to be more than $0.");
  if (!isDay(input.paidOn)) return fail("Pick the date it was paid.");
  const today = todayInTexas();
  if (input.paidOn > today) return fail("The payment date can't be in the future.");
  const daysBack = Math.round((+new Date(`${today}T00:00:00Z`) - +new Date(`${input.paidOn}T00:00:00Z`)) / 86_400_000);
  if (daysBack > 30 && !input.confirmedOld) return fail(`That date is ${daysBack} days ago. Tick the box to confirm it is right.`);
  const method = ["cash", "check", "card", "transfer", "other"].includes(input.method) ? (input.method as store.PayMethod) : null;
  if (!method) return fail("Pick how it was paid.");
  const reference = clean(input.reference, 60) || null;
  if ((method === "check" || method === "card" || method === "transfer") && !reference) {
    return fail(method === "check" ? "Enter the check number." : "Enter the confirmation number from the card or transfer.");
  }
  const takenBy = clean(input.takenBy, 40);
  if (!takenBy) return fail("Pick who took the payment.");
  const r = await store.recordPayment({ loanId: input.loanId, amountCents, paidOn: input.paidOn, method, reference, takenBy, note: clean(input.note, 300) || null, requestId: input.requestId }, staff.email);
  if (!r.ok) return fail(r.error);
  return { ok: true, message: r.again ? "That payment was already recorded." : "Payment recorded.", paymentId: r.payment.id, receiptNo: r.payment.receiptNo };
}

export async function voidPaymentAction(paymentId: string, reason: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(paymentId)) return fail("That payment isn't there anymore.");
  const why = clean(reason, 200);
  if (why.length < 3) return fail("Say why it is being voided (for example: typed the wrong amount).");
  const r = await store.voidPayment(paymentId, why, staff.email);
  return r.ok ? { ok: true, message: "Payment voided. It stays on the list with a line through it." } : fail(r.error);
}

export async function adjustBalanceAction(loanId: string, amount: string, direction: "up" | "down", reason: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(loanId)) return fail("That loan isn't there anymore.");
  const cents = centsFromTyped(amount);
  if (cents == null) return fail("Enter the amount to change, like 50 or 50.00.");
  const why = clean(reason, 200);
  if (why.length < 3) return fail("Say why the balance is being changed (for example: official system shows a late fee).");
  const r = await store.addAdjustment(loanId, direction === "down" ? -cents : cents, why, staff.email);
  return r.ok ? { ok: true, message: "Balance adjusted. It shows in the history." } : fail(r.error);
}

export async function addPromiseAction(loanId: string, amount: string, promisedFor: string, note: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(loanId)) return fail("That loan isn't there anymore.");
  const cents = centsFromTyped(amount);
  if (cents == null) return fail("Enter the amount they promised, like 200.");
  if (!isDay(promisedFor)) return fail("Pick the day they promised to pay by.");
  if (promisedFor < todayInTexas()) return fail("The promised day can't be in the past.");
  const r = await store.addPromise(loanId, cents, promisedFor, clean(note, 200) || null, staff.email);
  return r.ok ? { ok: true, message: "Promise saved." } : fail(r.error);
}

export async function addNoteAction(loanId: string, body: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(loanId)) return fail("That loan isn't there anymore.");
  const text = String(body ?? "").trim().slice(0, 1000);
  if (text.length < 2) return fail("Type the note first.");
  // The handoff rule: note what was agreed, never card or bank numbers or other personal ID.
  if (/\b\d{13,19}\b/.test(text.replace(/[\s-]/g, ""))) return fail("That looks like a card or account number. Don't type those here. Write what was agreed instead.");
  const r = await store.addNote(loanId, text, staff.email);
  return r.ok ? { ok: true, message: "Note saved." } : fail(r.error);
}

export async function setLoanStateAction(loanId: string, to: string, note: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(loanId)) return fail("That loan isn't there anymore.");
  if (!["active", "on_hold", "paid_off", "repossessed", "closed"].includes(to)) return fail("Pick what to change it to.");
  const why = clean(note, 200);
  if ((to === "on_hold" || to === "closed" || to === "repossessed") && why.length < 3) return fail("Say why (a dispute, bankruptcy, an insurance claim, ...).");
  const r = await store.setLoanState(loanId, to as store.LoanState, why || null, staff.email);
  return r.ok ? { ok: true, message: "Saved." } : fail(r.error);
}

// ---- Titles ----
import { cleanEnding, fullVinOrNull, parseTitlesCsv } from "@/lib/bhph/titles-core";
import * as titles from "@/lib/bhph/titles-store";

const actor = (s: { email: string }) => s.email;
const folderOf = (v: unknown) => { const f = Number(v); return Number.isInteger(f) && f >= 1 && f <= 8 ? f : null; };

export type NewTitleInput = { vin: string; vinEnding: string; year: string; make: string; model: string; state: string; brand: string; stockNumber: string; folder: string; note: string; ownerOnTitle: string; lienholder: string };

export async function addTitleAction(i: NewTitleInput): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  const rawVin = clean(i.vin, 30);
  const vin = rawVin ? fullVinOrNull(rawVin) : null;
  if (rawVin && !vin) return fail("That VIN doesn't look right. A VIN is 17 letters and numbers (no I, O or Q). Leave it blank if you only know the last 6.");
  const vinEnding = vin ? vin.slice(-6) : cleanEnding(i.vinEnding);
  if (vinEnding.length < 4) return fail("Enter the VIN, or at least the last 6 of it.");
  const folder = folderOf(i.folder);
  if (!folder) return fail("Pick a folder.");
  const year = Number(i.year);
  if (i.year && !(year >= 1950 && year <= 2100)) return fail("The year should be 4 digits, like 2018.");
  const opt = (v: string, max: number) => clean(v, max) || null;
  const r = await titles.addTitle({ vin, vinEnding, year: i.year ? year : null, make: opt(i.make, 40), model: opt(i.model, 60), state: opt(i.state, 30), brand: opt(i.brand, 40),
    stockNumber: opt(i.stockNumber, 30), folder, note: opt(i.note, 300), ownerOnTitle: opt(i.ownerOnTitle, 80), lienholder: opt(i.lienholder, 80) }, actor(staff));
  return r.ok ? { ok: true, id: r.id } : fail(r.error);
}

export async function importTitlesAction(text: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (String(text).length > 400_000) return fail("That file is too big to be the titles list.");
  const parsed = parseTitlesCsv(String(text));
  if (parsed.rows.length === 0) return fail(parsed.errors[0] ?? "No titles found in that file.");
  const r = await titles.importTitles(parsed.rows, actor(staff));
  const bad = parsed.errors.length ? ` ${parsed.errors.length} line(s) were skipped: ${parsed.errors.slice(0, 3).join(" ")}` : "";
  return { ok: true, message: `Added ${r.added} titles. ${r.skipped} were already filed.${bad}` };
}

export async function moveTitleAction(id: string, folder: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  const f = folderOf(folder);
  if (!f || !UUID.test(id)) return fail("Pick a folder.");
  const r = await titles.moveTitle(id, f, actor(staff));
  return r.ok ? { ok: true } : fail(r.error);
}

export async function checkOutTitleAction(id: string, to: string, reason: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  const who = clean(to, 80), why = clean(reason, 200);
  if (!UUID.test(id)) return fail("That title isn't there anymore.");
  if (!who) return fail("Who is taking it?");
  if (!why) return fail("Why is it going out?");
  const r = await titles.checkOutTitle(id, who, why, actor(staff));
  return r.ok ? { ok: true, message: `Checked out to ${who}. Put a sheet with their name and today's date in its place.` } : fail(r.error);
}

export async function checkInTitleAction(id: string, folder: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  const f = folderOf(folder);
  if (!f || !UUID.test(id)) return fail("Pick the folder it goes back into.");
  const r = await titles.checkInTitle(id, f, actor(staff));
  return r.ok ? { ok: true, message: "Checked in." } : fail(r.error);
}

export async function releaseTitleAction(id: string, to: string, on: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  const who = clean(to, 80);
  if (!UUID.test(id)) return fail("That title isn't there anymore.");
  if (!who) return fail("Who is it released to?");
  if (!isDay(on) || on > todayInTexas()) return fail("Pick the day it was released (not a future day).");
  const r = await titles.releaseTitle(id, who, on, actor(staff));
  return r.ok ? { ok: true, message: "Released." } : fail(r.error);
}

export async function editTitleAction(id: string, f: { note: string; brand: string; ownerOnTitle: string; lienholder: string; state: string; stockNumber: string }): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(id)) return fail("That title isn't there anymore.");
  const opt = (v: string, max: number) => clean(v, max) || null;
  const r = await titles.editTitle(id, { note: opt(f.note, 300), brand: opt(f.brand, 40), ownerOnTitle: opt(f.ownerOnTitle, 80), lienholder: opt(f.lienholder, 80), state: opt(f.state, 30), stockNumber: opt(f.stockNumber, 30) }, actor(staff));
  return r.ok ? { ok: true, message: "Saved." } : fail(r.error);
}
