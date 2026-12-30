import type { Metadata } from "next";
import Link from "next/link";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import { dbState, fresh } from "@/lib/db";
import { isDay } from "@/lib/bhph/money";
import { dayShort, dollars } from "@/lib/bhph/money";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { aging, collections, monthRange } from "@/lib/bhph/reports-core";
import { listLoans, paymentsBetween } from "@/lib/bhph/store";

export const metadata: Metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

const METHOD: Record<string, string> = { cash: "Cash", check: "Check", card: "Card", transfer: "Transfer", other: "Other", square: "Online (Square)" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireLoansStaff();
  const sp = await searchParams;
  const today = todayInTexas();
  const month = monthRange(today);
  let from = sp.from && isDay(sp.from) ? sp.from : month.from;
  let to = sp.to && isDay(sp.to) ? sp.to : month.to;
  if (from > to) [from, to] = [to, from];
  const header = <PageHeader title="Reports" description="Money collected, who is late, and files for the books." />;
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Reports" /></>;

  const [payments, loans] = await fresh("Reports", () => Promise.all([paymentsBetween(from, to), listLoans()]));
  const c = collections(payments, from, to);
  const open = loans.filter((l) => l.state === "active" || l.state === "on_hold");
  const ag = aging(open.map((l) => ({ daysLate: l.money.daysLate, lateCents: l.money.lateCents, leftCents: l.money.leftCents })));
  const late = open.filter((l) => l.money.daysLate > 0).sort((a, b) => b.money.daysLate - a.money.daysLate);
  const qs = `from=${from}&to=${to}`;

  return (
    <div className="max-w-5xl">
      {header}
      <form className="panel flex flex-wrap items-end gap-3 p-4" method="get">
        <label className="field">From<input type="date" name="from" className="input" defaultValue={from} /></label>
        <label className="field">To<input type="date" name="to" className="input" defaultValue={to} /></label>
        <button type="submit" className="btn btn-primary">Show</button>
        <Link className="btn" href="/reports">This month</Link>
      </form>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-paper p-4"><p className="text-sm text-muted">Collected</p><p className="mt-1 text-2xl font-semibold tabular-nums">{dollars(c.totalCents)}</p></div>
        <div className="rounded-xl bg-paper p-4"><p className="text-sm text-muted">Payments</p><p className="mt-1 text-2xl font-semibold tabular-nums">{c.count}</p></div>
        <div className="rounded-xl bg-paper p-4"><p className="text-sm text-muted">Late loans now</p><p className="mt-1 text-2xl font-semibold tabular-nums">{late.length}</p></div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <a className="btn" href={`/api/bhph/export/payments?${qs}`}>Download payments (CSV)</a>
        <a className="btn" href="/api/bhph/export/loans">Download loans (CSV)</a>
        <a className="btn" href="/api/bhph/export/late">Download late list (CSV)</a>
        <a className="btn" href="/api/bhph/export/titles">Download titles (CSV)</a>
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <section><h2 className="section-title">By how paid</h2>
          <ul className="panel mt-2 divide-y divide-line">{c.byMethod.length === 0 ? <li className="p-4 text-muted">Nothing collected in this range.</li> : c.byMethod.map((m) => <li key={m.key} className="flex justify-between px-4 py-2.5"><span>{METHOD[m.key] ?? m.key} ({m.count})</span><span className="font-semibold tabular-nums">{dollars(m.cents)}</span></li>)}</ul>
        </section>
        <section><h2 className="section-title">By who took it</h2>
          <ul className="panel mt-2 divide-y divide-line">{c.byStaff.length === 0 ? <li className="p-4 text-muted">Nothing collected in this range.</li> : c.byStaff.map((m) => <li key={m.key} className="flex justify-between px-4 py-2.5"><span>{m.key} ({m.count})</span><span className="font-semibold tabular-nums">{dollars(m.cents)}</span></li>)}</ul>
        </section>
      </div>

      <section className="mt-6"><h2 className="section-title">Collected each day</h2>
        <ul className="panel mt-2 divide-y divide-line">{c.byDay.length === 0 ? <li className="p-4 text-muted">Nothing collected in this range.</li> : c.byDay.map((d) => <li key={d.key} className="flex justify-between px-4 py-2.5"><span>{dayShort(d.key)} ({d.count} payment{d.count === 1 ? "" : "s"})</span><span className="font-semibold tabular-nums">{dollars(d.cents)}</span></li>)}</ul>
      </section>

      <section className="mt-6"><h2 className="section-title">How late (right now)</h2>
        <div className="panel mt-2 overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-[15px]">
            <thead className="border-b border-line text-sm text-muted"><tr><th className="px-4 py-2.5 font-semibold">Group</th><th className="px-4 py-2.5 font-semibold">Loans</th><th className="px-4 py-2.5 font-semibold">Behind</th><th className="px-4 py-2.5 font-semibold">Left to pay</th></tr></thead>
            <tbody className="divide-y divide-line">{ag.map((b) => <tr key={b.id}><td className="px-4 py-2.5">{b.label}</td><td className="px-4 py-2.5 tabular-nums">{b.count}</td><td className="px-4 py-2.5 tabular-nums">{dollars(b.lateCents)}</td><td className="px-4 py-2.5 tabular-nums">{dollars(b.leftCents)}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      {late.length > 0 && (
        <section className="mt-6"><h2 className="section-title">Late loans</h2>
          <ul className="panel mt-2 divide-y divide-line">{late.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <Link className="font-semibold text-azure hover:underline" href={`/loans/${l.id}`}>{l.customerName}</Link>
              <span className="text-muted">{l.vehicle}</span>
              <span className="font-semibold text-signal-dark">{l.money.daysLate} days · {dollars(l.money.lateCents)} behind</span>
            </li>))}</ul>
        </section>
      )}
      <p className="mt-6 text-sm text-muted">These are the hub&apos;s tracked amounts. The official balances are in Desk Manager, DealerCenter or on paper.</p>
    </div>
  );
}
