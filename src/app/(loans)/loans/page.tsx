import type { Metadata } from "next";
import Link from "next/link";
import DbNotice from "@/components/ui/DbNotice";
import LoansView, { type LoanListRow } from "@/components/loans/LoansView";
import Icon from "@/components/fin/Icon";
import { dbState, fresh } from "@/lib/db";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { listLoans, summarize } from "@/lib/bhph/store";

export const metadata: Metadata = { title: "Financing Accounts" };
export const dynamic = "force-dynamic";

const TABS = new Set(["all", "urgent", "current", "soon", "late", "hold", "paid"]);

export default async function LoansPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireLoansStaff();
  const { view } = await searchParams;
  const initial = (view && TABS.has(view) ? view : "all") as "all" | "urgent" | "current" | "soon" | "late" | "hold" | "paid";
  const header = (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="page-title">Financing Accounts</h1><p className="mt-1 text-[var(--f-muted)]">Every financed vehicle: balances, next payments, and who is behind.</p></div>
      <Link href="/loans/new" className="btn btn-primary !h-10"><Icon name="plus" className="size-4" />New Financing Account</Link>
    </div>
  );
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Financing" /></>;

  const today = todayInTexas();
  const loans = await fresh("Loans", () => listLoans());
  const sum = summarize(loans, today);
  const rows: LoanListRow[] = loans.map((l) => ({
    id: l.id, accountNo: l.accountNo, customerName: l.customerName, phone: l.phone, vehicle: l.vehicle, vin: l.vin, vinEnding: l.vinEnding,
    state: l.state, word: l.word, tone: l.tone, daysLate: l.money.daysLate, lateCents: l.money.lateCents, leftCents: l.money.leftCents,
    nextDue: l.money.next?.due ?? null, nextCents: l.money.next?.cents ?? null, lastPaidOn: l.lastPaidOn, urgent: l.urgent?.reason ?? null, autopayOn: l.autopayOn,
    promise: l.promise ? { amountCents: l.promise.amountCents, promisedFor: l.promise.promisedFor, kept: l.promise.kept, broken: !l.promise.kept && l.promise.promisedFor < today } : null,
  }));
  return (
    <div>
      {header}
      <LoansView rows={rows} today={today} initialTab={initial} />
      <p className="mt-4 text-[13px] text-[var(--f-muted)]">Tracked balances. </p>
    </div>
  );
}
