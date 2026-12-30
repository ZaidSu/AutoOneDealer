import type { Metadata } from "next";
import Link from "next/link";
import DbNotice from "@/components/ui/DbNotice";
import Metric from "@/components/fin/Metric";
import Icon from "@/components/fin/Icon";
import { CollectionsChart, ShareBars } from "@/components/fin/charts";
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
  const header = <div className="mb-6"><h1 className="page-title">Reports</h1><p className="mt-1 text-[var(--f-muted)]">Money collected, who is behind, and files for the books.</p></div>;
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Reports" /></>;

  const [payments, loans] = await fresh("Reports", () => Promise.all([paymentsBetween(from, to), listLoans()]));
  const c = collections(payments, from, to);
  const open = loans.filter((l) => l.state === "active" || l.state === "on_hold");
  const ag = aging(open.map((l) => ({ daysLate: l.money.daysLate, lateCents: l.money.lateCents, leftCents: l.money.leftCents })));
  const late = open.filter((l) => l.money.daysLate > 0).sort((a, b) => b.money.daysLate - a.money.daysLate);
  const qs = `from=${from}&to=${to}`;

  const series = c.byDay.slice().sort((a, b) => a.key.localeCompare(b.key)).map((d) => ({ day: d.key, collectedCents: d.cents, expectedCents: 0 }));
  const totalLate = late.reduce((t, l) => t + l.money.lateCents, 0);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="page-title">Reports</h1><p className="mt-1 text-[var(--f-muted)]">Money collected, who is behind, and files for the books.</p></div>
        <details className="relative">
          <summary className="btn cursor-pointer list-none"><Icon name="download" className="size-4" />Export</summary>
          <div className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-xl border border-[var(--f-line)] bg-white py-1 shadow-[0_12px_32px_-8px_rgba(16,24,40,0.2)]">
            <a className="block px-4 py-2 text-sm hover:bg-[#f9fafb]" href={`/api/bhph/export/payments?${qs}`}>Payments in this range (CSV)</a>
            <a className="block px-4 py-2 text-sm hover:bg-[#f9fafb]" href="/api/bhph/export/loans">All accounts (CSV)</a>
            <a className="block px-4 py-2 text-sm hover:bg-[#f9fafb]" href="/api/bhph/export/late">Past-due list (CSV)</a>
            <a className="block px-4 py-2 text-sm hover:bg-[#f9fafb]" href="/api/bhph/export/titles">Titles (CSV)</a>
          </div>
        </details>
      </div>

      <form className="f-card flex flex-wrap items-end gap-3 p-4" method="get">
        <label className="field">From<input type="date" name="from" className="input" defaultValue={from} /></label>
        <label className="field">To<input type="date" name="to" className="input" defaultValue={to} /></label>
        <button type="submit" className="btn btn-primary">Show</button>
        <Link className="btn" href="/reports">This month</Link>
      </form>

      <section className="grid gap-4 sm:grid-cols-3">
        <Metric label="Collected" value={dollars(c.totalCents)} icon="dollar" tone="good" note={`${dayShort(from)} to ${dayShort(to)}`} />
        <Metric label="Payments received" value={String(c.count)} icon="payments" />
        <Metric label="Past-due accounts now" value={String(late.length)} icon="alert" tone={late.length ? "late" : "good"} note={late.length ? `${dollars(totalLate)} behind` : "Everyone is current"} />
      </section>

      <section className="f-card p-5">
        <h2 className="section-title mb-4">Collected each day</h2>
        {series.length === 0 ? <p className="py-10 text-center text-sm text-[var(--f-muted)]">Nothing collected in this range.</p> : <CollectionsChart points={series} />}
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="f-card p-5"><h2 className="section-title mb-4">By how paid</h2>
          <ShareBars empty="Nothing collected in this range." rows={c.byMethod.map((m) => ({ label: `${METHOD[m.key] ?? m.key} (${m.count})`, value: dollars(m.cents), cents: m.cents }))} /></section>
        <section className="f-card p-5"><h2 className="section-title mb-4">By who took it</h2>
          <ShareBars empty="Nothing collected in this range." rows={c.byStaff.map((m) => ({ label: `${m.key} (${m.count})`, value: dollars(m.cents), cents: m.cents }))} /></section>
      </div>

      <section className="f-card overflow-x-auto"><h2 className="section-title px-5 pt-5">How late (right now)</h2>
        <table className="f-table mt-3 min-w-[480px]">
          <thead><tr><th>Group</th><th className="r">Accounts</th><th className="r">Behind</th><th className="r">Left to pay</th></tr></thead>
          <tbody>{ag.map((b) => <tr key={b.id}><td>{b.label}</td><td className="r num">{b.count}</td><td className="r num">{dollars(b.lateCents)}</td><td className="r num">{dollars(b.leftCents)}</td></tr>)}</tbody>
        </table>
      </section>

      {late.length > 0 && (
        <section className="f-card overflow-x-auto"><h2 className="section-title px-5 pt-5">Past-due accounts</h2>
          <table className="f-table mt-3 min-w-[560px]">
            <thead><tr><th>Customer</th><th>Vehicle</th><th className="r">Days late</th><th className="r">Behind</th></tr></thead>
            <tbody>{late.map((l) => (
              <tr key={l.id} className="f-row"><td><Link className="font-medium hover:underline" href={`/loans/${l.id}`}>{l.customerName}</Link><span className="block text-[13px] text-[var(--f-muted)]">{l.accountNo}</span></td><td>{l.vehicle}</td><td className="r num">{l.money.daysLate}</td><td className="r num font-semibold text-[var(--f-red-text)]">{dollars(l.money.lateCents)}</td></tr>))}</tbody>
          </table>
        </section>
      )}
      <p className="text-[13px] text-[var(--f-muted)]">Tracked amounts. The official balances are in Desk Manager, DealerCenter or on paper.</p>
    </div>
  );
}
