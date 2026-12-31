"use client";
// Payments: totals, filters, every transaction with its receipt, and the Record payment panel.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Badge from "./Badge";
import Icon from "./Icon";
import Metric from "./Metric";
import RecordPaymentSheet, { type PayAccount } from "./RecordPaymentSheet";
import { dayShort, dollars } from "@/lib/bhph/money";

export type PayRow = { id: string; loanId: string; receiptNo: number; paidOn: string; customerName: string; vehicle: string; amountCents: number; method: string; reference: string | null; takenBy: string; voided: boolean; voidReason: string | null };
const METHOD: Record<string, string> = { cash: "Cash", check: "Check", card: "Card", transfer: "Bank transfer", other: "Other", square: "Online", zelle: "Zelle", cashapp: "Cash App" };
const PAGE = 25;

export default function PaymentsView({ rows, accounts, staff, today, from, to, todayCents, monthCents, voidedCount, voidedCents }: {
  rows: PayRow[]; accounts: PayAccount[]; staff: string[]; today: string; from: string; to: string; todayCents: number; monthCents: number; voidedCount: number; voidedCents: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [method, setMethod] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(0);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return rows.filter((r) => (method === "all" || r.method === method) && (status === "all" || (status === "void" ? r.voided : !r.voided)) && (!n || r.customerName.toLowerCase().includes(n) || String(r.receiptNo) === n || (r.reference ?? "").toLowerCase().includes(n)));
  }, [rows, q, method, status]);
  const slice = shown.slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="page-title">Payments</h1><p className="mt-1 text-[var(--f-muted)]">Every payment received on financing accounts.</p></div>
        <div className="flex gap-2"><a className="btn" href={`/api/bhph/export/payments?from=${from}&to=${to}`} download><Icon name="download" className="size-4" />Export</a>
          <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" className="size-4" />Record Payment</button></div>
      </div>
      <section className="grid gap-4 sm:grid-cols-3">
        <Metric label="Received today" value={dollars(todayCents)} icon="payments" tone="good" />
        <Metric label="Received this month" value={dollars(monthCents)} icon="dollar" />
        <Metric label="Voided payments" value={String(voidedCount)} icon="alert" tone={voidedCount ? "soon" : "neutral"} note={voidedCount ? `${dollars(voidedCents)} in this range` : "None in this range"} />
      </section>

      <div className="f-card overflow-hidden">
        <form method="get" className="flex flex-wrap items-end gap-3 border-b border-[var(--f-line)] p-4">
          <label className="field">From<input type="date" name="from" defaultValue={from} className="input" /></label>
          <label className="field">To<input type="date" name="to" defaultValue={to} className="input" /></label>
          <button type="submit" className="btn">Apply dates</button>
          <span className="mx-1 hidden h-8 w-px bg-[var(--f-line)] md:block" />
          <label className="field min-w-[200px] flex-1">Customer or reference<input className="input" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search" autoComplete="off" /></label>
          <label className="field">Method<select className="input" value={method} onChange={(e) => { setMethod(e.target.value); setPage(0); }}><option value="all">All methods</option>{Object.entries(METHOD).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="field">Status<select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}><option value="all">All</option><option value="ok">Completed</option><option value="void">Voided</option></select></label>
        </form>
        {slice.length === 0 ? <p className="px-6 py-12 text-center text-[var(--f-muted)]">{rows.length === 0 ? "No payments in this date range." : "No payment matches those filters."}</p> : (
          <div className="overflow-x-auto">
            <table className="f-table min-w-[860px]">
              <thead><tr><th>Receipt</th><th>Date</th><th>Customer</th><th>Method</th><th className="r">Amount</th><th>Taken by</th><th>Status</th><th className="r">Receipt</th></tr></thead>
              <tbody>
                {slice.map((r) => (
                  <tr key={r.id} className="f-row">
                    <td className="num text-[var(--f-muted)]">#{r.receiptNo}</td>
                    <td>{dayShort(r.paidOn)}</td>
                    <td><Link href={`/loans/${r.loanId}`} className="block font-medium hover:underline">{r.customerName}</Link><span className="block text-[13px] text-[var(--f-muted)]">{r.vehicle}</span></td>
                    <td>{METHOD[r.method] ?? r.method}{r.reference ? <span className="block text-[13px] text-[var(--f-muted)]">{r.reference}</span> : null}</td>
                    <td className={`r num font-medium ${r.voided ? "text-[var(--f-muted)] line-through" : ""}`}>{dollars(r.amountCents)}</td>
                    <td className="text-[var(--f-muted)]">{r.takenBy}</td>
                    <td><Badge tone={r.voided ? "late" : "good"}>{r.voided ? "Voided" : "Completed"}</Badge></td>
                    <td className="r"><Link className="btn btn-ghost btn-sm" href={`/loans/${r.loanId}/receipt/${r.id}`}><Icon name="receipt" className="size-4" />View</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-[var(--f-line)] px-4 py-3 text-[13px] text-[var(--f-muted)]">
          <span>{shown.length ? `${page * PAGE + 1}–${Math.min(shown.length, page * PAGE + PAGE)} of ${shown.length}` : ""}</span>
          <span className="flex gap-2"><button type="button" className="btn btn-sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button><button type="button" className="btn btn-sm" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</button></span>
        </div>
      </div>
      <RecordPaymentSheet accounts={accounts} staff={staff} today={today} open={open} onClose={() => setOpen(false)} onDone={() => router.refresh()} />
    </div>
  );
}
