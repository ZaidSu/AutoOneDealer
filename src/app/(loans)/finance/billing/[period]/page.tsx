import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Wordmark from "@/components/fin/Wordmark";
import DbNotice from "@/components/ui/DbNotice";
import { dbState } from "@/lib/db";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { dayLabel, FIN_BILLED_BY, FIN_PLAN_NAME, firstOfPeriod, isPeriod, periodLabel } from "@/lib/bhph/finbill-core";
import { finInvoice } from "@/lib/bhph/finbill-store";
import { money } from "@/lib/billing/types";
import { dealership } from "@/lib/dealership";
import { InvoiceActions } from "./InvoiceActions";

export const metadata: Metadata = { title: "Invoice" };
export const dynamic = "force-dynamic";

export default async function FinInvoicePage({ params }: { params: Promise<{ period: string }> }) {
  const staff = await requireLoansStaff();
  const { period } = await params;
  if (!isPeriod(period)) notFound();
  const state = await dbState();
  if (state !== "ready") return <DbNotice state={state} what="Billing" />;
  const inv = await finInvoice(period);
  if (!inv) notFound();
  const paid = inv.status === "paid";
  return (
    <div className="mx-auto max-w-[760px] p-4 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <Link href="/finance/billing" className="text-[14px] font-medium text-[var(--f-muted)] underline underline-offset-2">Back to billing</Link>
        <InvoiceActions period={period} paid={paid} isDeveloper={staff.role === "developer"} />
      </div>
      <article className="f-card p-8 print:border-0 print:p-0 print:shadow-none">
        <div className="flex items-start justify-between gap-4">
          <Wordmark sub={FIN_PLAN_NAME} />
          <div className="text-right"><p className="text-[22px] font-semibold tracking-tight">Invoice</p><p className="text-[14px] text-[var(--f-muted)]">{inv.number}</p></div>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-3">
          <div><p className="text-[12px] font-semibold uppercase tracking-wider text-[#98a2b3]">Billed to</p><p className="mt-1 font-medium">{dealership.name}</p></div>
          <div><p className="text-[12px] font-semibold uppercase tracking-wider text-[#98a2b3]">From</p><p className="mt-1 font-medium">{FIN_BILLED_BY}</p></div>
          <div><p className="text-[12px] font-semibold uppercase tracking-wider text-[#98a2b3]">Bill date</p><p className="mt-1 font-medium">{dayLabel(firstOfPeriod(period))}</p></div>
        </div>
        <table className="mt-8 w-full text-[15px]">
          <thead><tr className="border-b border-[var(--f-line)] text-left text-[12px] uppercase tracking-wider text-[#98a2b3]"><th className="py-2 font-semibold">Description</th><th className="py-2 text-right font-semibold">Amount</th></tr></thead>
          <tbody><tr className="border-b border-[var(--f-line)]"><td className="py-4"><span className="block font-medium">{FIN_PLAN_NAME} software</span><span className="block text-[13px] text-[var(--f-muted)]">{periodLabel(period)}</span></td><td className="py-4 text-right tabular-nums">{money(inv.cents)}</td></tr></tbody>
          <tfoot><tr><td className="pt-4 text-right font-semibold">Total</td><td className="pt-4 text-right text-[18px] font-semibold tabular-nums">{money(inv.cents)}</td></tr></tfoot>
        </table>
        <p className="mt-8 text-[14px]">{paid ? <>Paid{inv.paidAt ? ` on ${dayLabel(inv.paidAt.slice(0, 10))}` : ""}{inv.method ? ` by ${inv.method}` : ""}. Thank you.</> : <>Taken on {dayLabel(firstOfPeriod(period))}.</>}</p>
        {inv.note && <p className="mt-1 text-[13px] text-[var(--f-muted)]">{inv.note}</p>}
      </article>
    </div>
  );
}
