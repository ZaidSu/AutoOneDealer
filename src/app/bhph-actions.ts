"use server";
// Buy Here Pay Here actions. Every one checks who is signed in and that their role may see loans.
// Money is read from what was typed into whole cents, and refused when it doesn't make sense.
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { FREQUENCIES, todayInTexas, type Freq } from "@/lib/bhph/loan-math";
import { centsFromTyped, centsFromTypedOrZero, isDay } from "@/lib/bhph/money";
import * as store from "@/lib/bhph/store";
import { confirmClaim, denyClaim } from "@/lib/bhph/claims-store";
import { clearUrgent, removeAutopay } from "@/lib/bhph/autopay-store";
import { setFeeOn } from "@/lib/bhph/fee-store";
import { sendPortalInvite } from "@/lib/bhph/portal-send";

export type LoanActionResult = { ok: true; message?: string; id?: string; portal?: "sent" | "failed" | "off" } | { ok: false; error: string };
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

export type NewLoanInput = {
  customerName: string; phone: string; email: string; vehicle: string; vin: string; contractDate: string; sendPortal?: boolean;
  totalPrice: string; downPayment: string; payment: string; frequency: string; semiDay1: string; semiDay2: string; firstDue: string;
};

export async function createLoanAction(input: NewLoanInput): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  const today = todayInTexas();

  const customerName = clean(input.customerName, 80);
  if (customerName.length < 2) return fail("Enter the customer's name.");
  const phoneDigits = digits(input.phone);
  if (phoneDigits.length !== 10) return fail("Enter the customer's phone number (10 digits).");
  const email = clean(input.email, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email doesn't look right. Fix it or leave it blank.");
  const vehicle = clean(input.vehicle, 100);
  if (vehicle.length < 4) return fail("Enter the car, like 2018 Infiniti Q50.");

  const { cleanVin } = await import("@/lib/inventory/store");
  const rawVin = clean(input.vin, 30);
  if (!rawVin) return fail("Enter the car's VIN (17 letters and numbers).");
  const vin = cleanVin(rawVin);
  if (!vin) return fail("That VIN doesn't look right. A VIN is 17 letters and numbers (no I, O or Q).");
  const vinEnding = vin.slice(-6);

  const priceCents = centsFromTyped(input.totalPrice);
  if (priceCents == null) return fail("Enter the total price, like 9500 or 9500.00.");
  const downCents = centsFromTypedOrZero(input.downPayment);
  if (downCents == null) return fail("Enter the down payment, or leave it blank.");
  if (downCents >= priceCents) return fail("The down payment has to be less than the total price.");
  const startingCents = priceCents - downCents;
  const paymentCents = centsFromTyped(input.payment);
  if (paymentCents == null) return fail("Enter the payment amount, like 450.");
  if (paymentCents > startingCents) return fail("The payment is more than what is left to pay after the down payment.");
  if (!FREQUENCIES.some((f) => f.value === input.frequency)) return fail("Pick how often payments are due.");
  const frequency = input.frequency as Freq;
  if (!isDay(input.firstDue)) return fail("Pick the first payment date the hub should expect.");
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

  const r = await store.createLoan({
    customerName, phone: phoneDigits || null, email: email || null, vehicle, vin, vinEnding, stockNumber: null,
    contractDate, startingCents, balanceAsOf: today, paymentCents, frequency, semimonthlyDays, firstDue: input.firstDue,
    behindAtStartCents: 0, behindSince: null, officialSystem: "In-house", officialAccount: null,
  }, staff.email);
  if (!r.ok) return fail(r.error);
  // Text the customer a link to make their password (staff can untick this on the form).
  const portal = input.sendPortal === false ? "off" : (await sendPortalInvite(r.id, customerName, phoneDigits, staff.email)).status;
  return { ok: true, id: r.id, message: "Loan added.", portal };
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
  const method = ["cash", "check", "card", "transfer", "other", "zelle", "cashapp"].includes(input.method) ? (input.method as store.PayMethod) : null;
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

// ---- Customer info, urgent flag, autopay, fees ----
export async function editCustomerAction(loanId: string, input: { name: string; phone: string; email: string; sendLink: boolean }): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(loanId)) return fail("That loan isn't there anymore.");
  const name = clean(input.name, 120);
  const phone = digits(input.phone);
  const email = clean(input.email, 160).toLowerCase();
  if (name.length < 2) return fail("Enter the customer's name.");
  if (phone.length !== 10) return fail("Enter the customer's phone number (10 digits).");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email doesn't look right.");
  const r = await store.updateCustomer(loanId, { name, phone, email: email || null }, staff.email);
  if (!r.ok) return fail(r.error);
  if (r.phoneChanged && input.sendLink) {
    const sent = await sendPortalInvite(loanId, name, phone, staff.email);
    return { ok: true, message: sent.status === "sent" ? "Saved. The new number got a text with a link to create a password." : "Saved. The text with the password link did not go out: use More Actions, Customer sign-in." };
  }
  return { ok: true, message: r.phoneChanged ? "Saved. The old number's sign-in was turned off. Use Customer sign-in to give the new number a link." : "Saved." };
}

export async function clearUrgentAction(loanId: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(loanId)) return fail("That loan isn't there anymore.");
  await clearUrgent(loanId);
  return { ok: true, message: "Marked as contacted." };
}

export async function removeAutopayStaffAction(loanId: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(loanId)) return fail("That loan isn't there anymore.");
  await removeAutopay(loanId, staff.email);
  return { ok: true, message: "Autopay turned off and the saved cards were removed." };
}

export async function setCardFeeAction(on: boolean): Promise<LoanActionResult> {
  const staff = await getStaffSession();
  if (!staff || !(staff.role === "owner" || staff.role === "developer")) return fail("Only the owner can change this.");
  await setFeeOn(Boolean(on));
  return { ok: true, message: on ? "Customers pay the card fee." : "Card fee turned off." };
}

// ---- "I sent it" requests from customers ----
export async function confirmClaimAction(id: string, amount: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(id)) return fail("That request isn't there anymore.");
  const cents = Math.round(parseFloat(String(amount ?? "").replace(/[^0-9.]/g, "")) * 100);
  if (!Number.isFinite(cents) || cents < 100) return fail("Enter the amount you received.");
  const r = await confirmClaim(id, staff.email, cents);
  return r.ok ? { ok: true, message: "Confirmed and recorded." } : fail(r.error);
}
export async function denyClaimAction(id: string): Promise<LoanActionResult> {
  const staff = await staffOk();
  if (!staff) return NOT_ALLOWED;
  if (!UUID.test(id)) return fail("That request isn't there anymore.");
  const r = await denyClaim(id, staff.email, null);
  return r.ok ? { ok: true, message: "Denied." } : fail(r.error);
}
