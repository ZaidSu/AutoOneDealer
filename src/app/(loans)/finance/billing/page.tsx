import type { Metadata } from "next";
import Link from "next/link";
import Badge from "@/components/fin/Badge";
import DbNotice from "@/components/ui/DbNotice";
import { dbState, fresh } from "@/lib/db";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { dayLabel, FIN_BILLED_BY, FIN_FIRST_MONTH, FIN_PLAN_NAME, termLabel } from "@/lib/bhph/finbill-core";
import { finInvoices, nextCharge } from "@/lib/bhph/finbill-store";
import { money } from "@/lib/billing/types";

export const metadata: Metadata = { title: "Billing" };
export const dynamic = "force-dynamic";

export default async function FinBillingPage() {
  await requireLoansStaff();
  const state = await dbState();
  if (state !== "ready") return <DbNotice state={state} what="Billing" />;
  const invoices = await fresh("Billing", () => finInvoices());
  const next = nextCharge();
  return (
    <div className="mx-auto max-w-[900px] space-y-6 p-4 sm:p-6">
      <section className="f-card p-6">
        <p className="text-[13px] font-medium text-[var(--f-muted)]">{FIN_PLAN_NAME}</p>
        <p className="mt-1 text-[2.25rem] font-semibold leading-none tracking-tight">{money(next.cents)}<span className="text-lg font-medium text-[var(--f-muted)]"> every 6 months</span></p><p className="mt-1 text-sm text-[var(--f-muted)]">That is $22.99 a month, billed 6 months at a time.</p>
        <p className="mt-3 text-[15px]">Taken on January 1 and July 1.</p>
        <p className="mt-1 text-[14px] text-[var(--f-muted)]">{invoices.length === 0 ? `First bill: ${dayLabel(next.day)}.` : `Next bill: ${dayLabel(next.day)}.`} Billed by {FIN_BILLED_BY}.</p>
      </section>

      <section className="f-card overflow-hidden">
        <div className="border-b border-[var(--f-line)] px-5 py-4"><h2 className="text-[16px] font-semibold">Invoices</h2><p className="text-[13px] text-[var(--f-muted)]">Open one to print it or save it as a PDF.</p></div>
        {invoices.length === 0 ? (
          <p className="px-5 py-8 text-center text-[var(--f-muted)]">Your first invoice will show up here on {dayLabel(`${FIN_FIRST_MONTH}-01`)}.</p>
        ) : (
          <ul className="divide-y divide-[var(--f-line)]">
            {invoices.map((i) => (
              <li key={i.period}>
                <Link href={`/finance/billing/${i.period}`} className="flex items-center gap-4 px-5 py-4 hover:bg-[#f9fafb]">
                  <span className="min-w-0 flex-1"><span className="block font-medium">{termLabel(i.period)}</span><span className="block text-[13px] text-[var(--f-muted)]">{i.number}</span></span>
                  <span className="font-medium tabular-nums">{money(i.cents)}</span>
                  <Badge tone={i.status === "paid" ? "paid" : "soon"}>{i.status === "paid" ? "Paid" : "Due"}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
