import type { Metadata } from "next";
import Link from "next/link";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import LoansView, { type LoanListRow } from "@/components/loans/LoansView";
import { dbState, fresh } from "@/lib/db";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { dollars } from "@/lib/bhph/money";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { listLoans, paymentsBetween, summarize } from "@/lib/bhph/store";
import { collections, monthRange } from "@/lib/bhph/reports-core";
import Stat from "@/components/loans/Stat";

export const metadata: Metadata = { title: "Buy Here Pay Here" };
export const dynamic = "force-dynamic";

export default async function LoansPage() {
  await requireLoansStaff();
  const header = (
    <PageHeader
      title="Buy Here Pay Here"
      description="Cars we financed ourselves: who owes us, who is late, and a receipt for every payment."
      action={<Link href="/loans/new" className="btn btn-primary !h-11 px-5 shadow-card">+ Add loan</Link>}
    />
  );
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Buy Here Pay Here" /></>;

  const today = todayInTexas();
  const month = monthRange(today);
  const [loans, monthPays] = await fresh("Loans", () => Promise.all([listLoans(), paymentsBetween(month.from, month.to)]));
  const got = collections(monthPays, month.from, month.to);
  const sum = summarize(loans, today);
  const rows: LoanListRow[] = loans.map((l) => ({
    id: l.id, customerName: l.customerName, phone: l.phone, vehicle: l.vehicle, vinEnding: l.vinEnding, stockNumber: l.stockNumber,
    state: l.state, word: l.word, tone: l.tone, daysLate: l.money.daysLate, lateCents: l.money.lateCents, leftCents: l.money.leftCents,
    nextDue: l.money.next?.due ?? null, nextCents: l.money.next?.cents ?? null, lastPaidOn: l.lastPaidOn,
    promise: l.promise ? { amountCents: l.promise.amountCents, promisedFor: l.promise.promisedFor, kept: l.promise.kept, broken: !l.promise.kept && l.promise.promisedFor < today } : null,
  }));
  const owed = sum.open.reduce((t, l) => t + l.money.leftCents, 0);

  return (
    <div className="max-w-5xl">
      {header}
      {sum.unreleased.length > 0 && (
        <div role="status" className="mb-4 rounded-xl bg-sun-soft px-4 py-3 text-[15px] ring-1 ring-sun/40">
          <span className="font-semibold">Paid off, title not released:</span>{" "}
          {sum.unreleased.map((l, i) => <span key={l.id}>{i > 0 && ", "}<Link className="underline" href={`/loans/${l.id}`}>{l.customerName}</Link></span>)}
        </div>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Late" value={String(sum.late.length)} tone={sum.late.length ? "red" : "green"} note={sum.late.length ? "need a call" : "all caught up"} />
        <Stat label="Due today" value={String(sum.dueToday.length)} tone="amber" />
        <Stat label="Active loans" value={String(sum.active.length)} tone="blue" />
        <Stat label="Owed to us" value={dollars(owed)} tone="grey" note="tracked balance" />
        <Stat label="Collected this month" value={dollars(got.totalCents)} tone="green" note={`${got.count} payment${got.count === 1 ? "" : "s"}`} />
      </div>
      <LoansView rows={rows} today={today} />
    </div>
  );
}
