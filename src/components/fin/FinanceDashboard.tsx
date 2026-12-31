"use client";
// Financing Overview: how much is owed, collected, overdue, who needs attention and who pays today. All numbers come from real accounts.
import Link from "next/link";
import { useMemo, useState } from "react";
import Badge from "./Badge";
import { CollectionsChart, PortfolioRing, type Point } from "./charts";
import Icon from "./Icon";
import Metric from "./Metric";
import { addDays, change, upcoming, type PortfolioSlice, type UpcomingLoan } from "@/lib/bhph/dashboard-core";
import type { Tone } from "@/lib/bhph/loan-math";
import { dayShort, dollars } from "@/lib/bhph/money";

export type Attention = { id: string; customerName: string; vehicle: string; phone: string | null; daysLate: number; lateCents: number; leftCents: number; lastPaidOn: string | null };
export type Recent = { id: string; loanId: string; customerName: string; amountCents: number; method: string; paidOn: string; receiptNo: number; voided: boolean };
export type DashData = {
  today: string; firstName: string; hasLoans: boolean; outstandingCents: number; pastDueCents: number; activeCount: number; lateCount: number;
  series: Point[]; portfolio: PortfolioSlice[]; attention: Attention[]; upcoming: (UpcomingLoan & { tone: Tone; word: string })[]; recent: Recent[];
};

const RANGES = [{ id: "7", label: "Last 7 days", days: 7 }, { id: "30", label: "Last 30 days", days: 30 }, { id: "90", label: "Last 90 days", days: 90 }] as const;
const METHOD: Record<string, string> = { cash: "Cash", check: "Check", card: "Card", transfer: "Bank transfer", other: "Other", square: "Online", zelle: "Zelle", cashapp: "Cash App" };

export default function FinanceDashboard({ d }: { d: DashData }) {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("30");
  const [soon, setSoon] = useState<0 | 7 | 30>(7);
  const days = RANGES.find((r) => r.id === range)!.days;

  const { points, collected, prevCollected, expected } = useMemo(() => {
    const from = addDays(d.today, -(days - 1));
    const prevFrom = addDays(from, -days);
    const cur = d.series.filter((p) => p.day >= from && p.day <= d.today);
    const prev = d.series.filter((p) => p.day >= prevFrom && p.day < from);
    const sum = (a: Point[], k: "collectedCents" | "expectedCents") => a.reduce((t, p) => t + p[k], 0);
    return { points: cur, collected: sum(cur, "collectedCents"), prevCollected: prev.length === days ? sum(prev, "collectedCents") : 0, expected: sum(cur, "expectedCents") };
  }, [d.series, d.today, days]);

  const list = useMemo(() => upcoming(d.upcoming, d.today, soon), [d.upcoming, d.today, soon]);
  const toneOf = new Map(d.upcoming.map((u) => [u.id, u]));

  if (!d.hasLoans) {
    return (
      <div className="f-card mx-auto mt-4 max-w-xl px-8 py-14 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--f-brand-soft)] text-[var(--f-brand)]"><Icon name="accounts" className="size-7" /></span>
        <h2 className="mt-5 text-xl font-semibold tracking-tight">Start your financing portfolio</h2>
        <p className="mx-auto mt-2 max-w-sm text-[var(--f-muted)]">Add your first financing account and this page fills in with balances, collections, past-due accounts and upcoming payments.</p>
        <Link href="/loans/new" className="btn btn-primary mt-6 !h-11 px-6"><Icon name="plus" className="size-4" />New Financing Account</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Financing Overview</h1>
          <p className="mt-1 text-[var(--f-muted)]">Track your financing portfolio, collections, and upcoming payments.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="range">Date range</label>
          <select id="range" className="input !mt-0 !h-10 !w-auto" value={range} onChange={(e) => setRange(e.target.value as typeof range)}>{RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
          <Link href="/loans/new" className="btn btn-primary !h-10"><Icon name="plus" className="size-4" />New Financing Account</Link>
        </div>
      </div>

      <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Outstanding Balance" value={dollars(d.outstandingCents)} icon="dollar" note={`across ${d.activeCount} open account${d.activeCount === 1 ? "" : "s"}`} />
        <Metric label={`Collected, ${RANGES.find((r) => r.id === range)!.label.toLowerCase()}`} value={dollars(collected)} icon="payments" tone="good" delta={change(collected, prevCollected)} note={expected > 0 ? `${dollars(expected)} scheduled` : undefined} />
        <Metric label="Past-Due Balance" value={dollars(d.pastDueCents)} icon="alert" tone={d.pastDueCents > 0 ? "late" : "good"} note={d.lateCount ? `${d.lateCount} account${d.lateCount === 1 ? "" : "s"} behind` : "Everyone is caught up"} />
        <Metric label="Active Financing Accounts" value={String(d.activeCount)} icon="accounts" note={`${d.portfolio.find((s) => s.id === "hold")?.count ?? 0} on hold`} />
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="f-card p-5 lg:col-span-2">
          <div className="mb-3 flex items-baseline justify-between"><h2 className="section-title">Collections Overview</h2><span className="text-[13px] text-[var(--f-muted)]">{days > 45 ? "Added up by week" : "By day"}</span></div>
          <CollectionsChart points={points} />
        </div>
        <div className="f-card p-5">
          <h2 className="section-title mb-4">Portfolio Health</h2>
          <PortfolioRing slices={d.portfolio} />
        </div>
      </section>

      <section className="f-card overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-5"><h2 className="section-title">Accounts Requiring Attention</h2><Link href="/loans?view=late" className="text-sm font-medium text-[var(--f-brand)] hover:underline">View all past due</Link></div>
        {d.attention.length === 0 ? <p className="px-5 pb-6 pt-3 text-[var(--f-muted)]">No account is past due. Nice work.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="f-table min-w-[820px]">
              <thead><tr><th>Customer</th><th>Vehicle</th><th className="r">Days overdue</th><th className="r">Past due</th><th className="r">Balance</th><th>Last payment</th><th className="r">Actions</th></tr></thead>
              <tbody>
                {d.attention.map((a) => (
                  <tr key={a.id} className="f-row">
                    <td><Link href={`/loans/${a.id}`} className="font-medium hover:underline">{a.customerName}</Link></td>
                    <td className="text-[var(--f-muted)]">{a.vehicle}</td>
                    <td className="r num"><span className="font-semibold text-[var(--f-red-text)]">{a.daysLate}</span></td>
                    <td className="r num font-medium">{dollars(a.lateCents)}</td>
                    <td className="r num">{dollars(a.leftCents)}</td>
                    <td className="text-[var(--f-muted)]">{a.lastPaidOn ? dayShort(a.lastPaidOn) : "None yet"}</td>
                    <td className="r"><span className="inline-flex gap-1.5">
                      {a.phone && <a href={`tel:${a.phone}`} className="btn btn-sm" aria-label={`Call ${a.customerName}`}><Icon name="phone" className="size-4" />Call</a>}
                      <Link href={`/loans/${a.id}?pay=1#take-payment`} className="btn btn-sm btn-primary">Record payment</Link>
                    </span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="f-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
            <h2 className="section-title">Upcoming Payments</h2>
            <div className="f-tabs !border-0 !gap-x-4" role="tablist" aria-label="Upcoming range">
              {([[0, "Today"], [7, "Next 7 days"], [30, "Next 30 days"]] as const).map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={soon === v} onClick={() => setSoon(v)} className="!py-1">{l}</button>)}
            </div>
          </div>
          {list.length === 0 ? <p className="px-5 pb-6 pt-3 text-[var(--f-muted)]">{soon === 0 ? "Nothing is due today." : "Nothing is due in this range."}</p> : (
            <ul className="mt-3 max-h-[360px] divide-y divide-[var(--f-line)] overflow-y-auto border-t border-[var(--f-line)]">
              {list.map((u) => (
                <li key={u.id}><Link href={`/loans/${u.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#fafafb]">
                  <span className="min-w-0"><span className="block truncate text-sm font-medium">{u.customerName}</span><span className="block text-[13px] text-[var(--f-muted)]">{u.nextDue === d.today ? "Today" : dayShort(u.nextDue!)}</span></span>
                  <span className="flex items-center gap-3"><span className="num text-sm font-medium">{dollars(u.nextCents!)}</span><Badge tone={toneOf.get(u.id)?.tone ?? "good"}>{u.nextDue === d.today ? "Due today" : toneOf.get(u.id)?.word ?? "On time"}</Badge></span>
                </Link></li>
              ))}
            </ul>
          )}
        </div>

        <div className="f-card overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-5"><h2 className="section-title">Recent Transactions</h2><Link href="/payments" className="text-sm font-medium text-[var(--f-brand)] hover:underline">View all</Link></div>
          {d.recent.length === 0 ? <p className="px-5 pb-6 pt-3 text-[var(--f-muted)]">No payments recorded yet.</p> : (
            <ul className="mt-3 divide-y divide-[var(--f-line)] border-t border-[var(--f-line)]">
              {d.recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0"><span className="block truncate text-sm font-medium">{r.customerName}</span><span className="block text-[13px] text-[var(--f-muted)]">{METHOD[r.method] ?? r.method} · {dayShort(r.paidOn)}</span></span>
                  <span className="flex items-center gap-3">
                    <span className={`num text-sm font-medium ${r.voided ? "text-[var(--f-muted)] line-through" : ""}`}>{dollars(r.amountCents)}</span>
                    <Badge tone={r.voided ? "late" : "good"}>{r.voided ? "Voided" : "Completed"}</Badge>
                    <Link href={`/loans/${r.loanId}/receipt/${r.id}`} className="btn btn-ghost btn-sm !px-2" aria-label={`Receipt ${r.receiptNo}`} title="Receipt"><Icon name="receipt" className="size-4" /></Link>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
