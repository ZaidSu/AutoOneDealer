import type { Metadata } from "next";
import FinanceDashboard, { type DashData } from "@/components/fin/FinanceDashboard";
import DbNotice from "@/components/ui/DbNotice";
import { dbState, fresh } from "@/lib/db";
import { dailySeries, expectedByDay, addDays, portfolio } from "@/lib/bhph/dashboard-core";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { listLoans, paymentsBetween, termsOf } from "@/lib/bhph/store";

export const metadata: Metadata = { title: "Financing Overview" };
export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const staff = await requireLoansStaff();
  const state = await dbState();
  if (state !== "ready") return <DbNotice state={state} what="Financing" />;
  const today = todayInTexas();
  const from = addDays(today, -179);
  const [loans, pays] = await fresh("Finance overview", () => Promise.all([listLoans(), paymentsBetween(from, today)]));
  const open = loans.filter((l) => l.state === "active" || l.state === "on_hold");
  const active = loans.filter((l) => l.state === "active");
  const exp = expectedByDay(open.map((l) => ({ terms: termsOf(l), paidCents: l.paidCents, open: l.state === "active" })), from, today, today);
  const late = active.filter((l) => l.money.daysLate > 0).sort((a, b) => b.money.daysLate - a.money.daysLate);
  const nameOf = new Map(loans.map((l) => [l.id, l.customerName]));

  const data: DashData = {
    today, firstName: staff.name.split(" ")[0] ?? "", hasLoans: loans.length > 0,
    outstandingCents: open.reduce((t, l) => t + l.money.leftCents, 0),
    pastDueCents: active.reduce((t, l) => t + l.money.lateCents, 0),
    activeCount: open.length, lateCount: late.length,
    series: dailySeries(pays, exp, from, today),
    portfolio: portfolio(loans.map((l) => ({ state: l.state, daysLate: l.money.daysLate, tone: l.tone }))),
    attention: late.slice(0, 8).map((l) => ({ id: l.id, customerName: l.customerName, vehicle: l.vehicle, phone: l.phone, daysLate: l.money.daysLate, lateCents: l.money.lateCents, leftCents: l.money.leftCents, lastPaidOn: l.lastPaidOn })),
    upcoming: active.map((l) => ({ id: l.id, customerName: l.customerName, vehicle: l.vehicle, state: l.state, daysLate: l.money.daysLate, nextDue: l.money.next?.due ?? null, nextCents: l.money.next?.cents ?? null, tone: l.tone, word: l.word })),
    recent: pays.slice(0, 8).map((p) => ({ id: p.id, loanId: p.loanId, customerName: nameOf.get(p.loanId) ?? p.customerName, amountCents: p.amountCents, method: p.method, paidOn: p.paidOn, receiptNo: p.receiptNo, voided: p.voided })),
  };
  return <FinanceDashboard d={data} />;
}
