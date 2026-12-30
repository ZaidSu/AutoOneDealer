"use client";
// Financing Accounts: search, status tabs, date filter, sorting, a table on desktop and cards on phones, 25 per page.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Badge from "@/components/fin/Badge";
import Icon from "@/components/fin/Icon";
import type { Tone } from "@/lib/bhph/loan-math";
import { dayShort, dollars } from "@/lib/bhph/money";

export type LoanListRow = {
  id: string; accountNo: string; customerName: string; phone: string | null; vehicle: string; vin: string | null; vinEnding: string | null;
  urgent: string | null; autopayOn: boolean; state: string; word: string; tone: Tone; daysLate: number; lateCents: number; leftCents: number; nextDue: string | null; nextCents: number | null;
  lastPaidOn: string | null; promise: { amountCents: number; promisedFor: string; kept: boolean; broken: boolean } | null;
};
type Tab = "all" | "urgent" | "current" | "soon" | "late" | "hold" | "paid";
const PAGE = 25;
const SORTS = [["urgent", "Most urgent"], ["name", "Customer A to Z"], ["balance", "Highest balance"], ["next", "Next payment date"]] as const;

export default function LoansView({ rows, today, initialTab = "all" }: { rows: LoanListRow[]; today: string; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("urgent");
  const [by, setBy] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => setTab(initialTab), [initialTab]);
  useEffect(() => setPage(0), [tab, q, sort, by]);

  const groups = useMemo(() => {
    const open = rows.filter((r) => r.state === "active" || r.state === "on_hold");
    return {
      all: open,
      current: rows.filter((r) => r.state === "active" && r.daysLate === 0 && r.tone !== "soon"),
      soon: rows.filter((r) => r.state === "active" && r.daysLate === 0 && r.tone === "soon"),
      urgent: rows.filter((r) => r.urgent !== null && (r.state === "active" || r.state === "on_hold")),
      late: rows.filter((r) => r.state === "active" && r.daysLate > 0),
      hold: rows.filter((r) => r.state === "on_hold"),
      paid: rows.filter((r) => r.state === "paid_off" || r.state === "closed" || r.state === "repossessed"),
    } satisfies Record<Tab, LoanListRow[]>;
  }, [rows]);

  const needle = q.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  const shown = useMemo(() => {
    let list = needle
      ? rows.filter((r) => r.customerName.toLowerCase().includes(needle) || r.accountNo.toLowerCase().includes(needle) || (digits.length >= 3 && (r.phone ?? "").includes(digits)) || ((r.vin ?? r.vinEnding) ?? "").toLowerCase().includes(needle) || r.vehicle.toLowerCase().includes(needle))
      : groups[tab];
    if (by) list = list.filter((r) => r.nextDue && r.nextDue <= by);
    const cmp: Record<string, (a: LoanListRow, b: LoanListRow) => number> = {
      urgent: (a, b) => b.daysLate - a.daysLate || (a.nextDue ?? "9") .localeCompare(b.nextDue ?? "9") || a.customerName.localeCompare(b.customerName),
      name: (a, b) => a.customerName.localeCompare(b.customerName),
      balance: (a, b) => b.leftCents - a.leftCents,
      next: (a, b) => (a.nextDue ?? "9").localeCompare(b.nextDue ?? "9"),
    };
    return [...list].sort(cmp[sort]);
  }, [rows, groups, tab, needle, digits, sort, by]);

  const tabs: [Tab, string][] = [["all", "All Accounts"], ["urgent", "Urgent"], ["current", "Current"], ["soon", "Due Soon"], ["late", "Past Due"], ["hold", "On Hold"], ["paid", "Paid in Full"]];
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const slice = shown.slice(page * PAGE, page * PAGE + PAGE);
  const money = (r: LoanListRow) => (r.state === "active" || r.state === "on_hold");

  return (
    <div className="space-y-4">
      <div className="f-card">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[240px] flex-1">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-[#98a2b3]" />
            <input className="input !mt-0 !pl-10" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, account number, VIN or car" aria-label="Search accounts" autoComplete="off" />
          </div>
          <label className="field flex items-center gap-2 !text-[13px]">Next payment by<input type="date" className="input !mt-0 !w-auto" value={by} onChange={(e) => setBy(e.target.value)} /></label>
          <label className="field flex items-center gap-2 !text-[13px]">Sort<select className="input !mt-0 !w-auto" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <a href="/api/bhph/export/loans" className="btn" download><Icon name="download" className="size-4" />Export</a>
        </div>
        <div className="f-tabs px-4" role="tablist" aria-label="Account status">
          {tabs.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={!needle && tab === id} onClick={() => { setTab(id); setQ(""); }}>
              {label}<span className={`f-count ${(id === "late" || id === "urgent") && groups[id].length > 0 ? "alert" : ""}`}>{groups[id].length}</span>
            </button>
          ))}
        </div>

        {slice.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-xl bg-[#f2f4f7] text-[#667085]"><Icon name="accounts" className="size-6" /></span>
            <p className="mt-4 font-semibold">{needle || by ? "No account matches that." : rows.length === 0 ? "No financing accounts yet" : tab === "urgent" ? "Nothing urgent" : tab === "late" ? "Nobody is past due" : "No accounts in this list"}</p>
            {!needle && !by && rows.length === 0 && (<><p className="mx-auto mt-1 max-w-sm text-[var(--f-muted)]">Add each financed vehicle once, then take payments, print receipts and see who is behind.</p><Link href="/loans/new" className="btn btn-primary mt-5">New Financing Account</Link></>)}
          </div>
        ) : (<>
          <div className="hidden overflow-x-auto md:block">
            <table className="f-table min-w-[900px]">
              <thead><tr><th>Customer</th><th>Vehicle</th><th className="r">Balance</th><th>Next payment</th><th className="r">Past due</th><th>Status</th><th className="r">Actions</th></tr></thead>
              <tbody>
                {slice.map((r) => (
                  <tr key={r.id} className="f-row">
                    <td><Link href={`/loans/${r.id}`} className="block"><span className="block font-medium hover:underline">{r.customerName}</span><span className="block text-[13px] text-[var(--f-muted)]">{r.accountNo}{r.phone ? ` · ${r.phone.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")}` : ""}</span></Link></td>
                    <td><span className="block">{r.vehicle}</span><span className="block text-[13px] text-[var(--f-muted)]">{r.vin ? `VIN ${r.vin}` : r.vinEnding ? `VIN …${r.vinEnding}` : ""}</span></td>
                    <td className="r num font-medium">{money(r) ? dollars(r.leftCents) : "—"}</td>
                    <td>{r.state === "active" && r.nextDue ? <><span className="block num">{dollars(r.nextCents ?? 0)}</span><span className="block text-[13px] text-[var(--f-muted)]">{dayShort(r.nextDue)}</span></> : <span className="text-[var(--f-muted)]">—</span>}</td>
                    <td className="r num">{r.lateCents > 0 ? <span className="font-semibold text-[var(--f-red-text)]">{dollars(r.lateCents)}<span className="block text-[12px] font-normal">{r.daysLate} days</span></span> : <span className="text-[var(--f-muted)]">—</span>}</td>
                    <td><Badge tone={r.tone}>{r.word}</Badge>{r.promise?.broken && <span className="mt-1 block text-[12px] font-medium text-[var(--f-red-text)]">Promise not kept</span>}</td>
                    <td className="r"><span className="inline-flex gap-1.5">
                      {r.phone && <a className="btn btn-sm" href={`tel:${r.phone}`} aria-label={`Call ${r.customerName}`}><Icon name="phone" className="size-4" /></a>}
                      {(r.state === "active" || r.state === "on_hold") && <Link className="btn btn-sm btn-primary" href={`/loans/${r.id}?pay=1#take-payment`}>Record payment</Link>}
                      <Link className="btn btn-sm" href={`/loans/${r.id}`}>View</Link>
                    </span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-[var(--f-line)] md:hidden">
            {slice.map((r) => (
              <li key={r.id} className="p-4">
                <Link href={`/loans/${r.id}`} className="flex items-start justify-between gap-3">
                  <span><span className="block font-medium">{r.customerName}</span><span className="block text-[13px] text-[var(--f-muted)]">{r.vehicle} · {r.accountNo}</span></span>
                  <Badge tone={r.tone}>{r.word}</Badge>
                </Link>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-[13px]">
                  <div><dt className="text-[var(--f-muted)]">Balance</dt><dd className="num font-medium">{money(r) ? dollars(r.leftCents) : "—"}</dd></div>
                  <div><dt className="text-[var(--f-muted)]">Next</dt><dd className="num font-medium">{r.state === "active" && r.nextDue ? dayShort(r.nextDue) : "—"}</dd></div>
                  <div><dt className="text-[var(--f-muted)]">Past due</dt><dd className={`num font-medium ${r.lateCents ? "text-[var(--f-red-text)]" : ""}`}>{r.lateCents ? dollars(r.lateCents) : "—"}</dd></div>
                </dl>
                {(r.state === "active" || r.state === "on_hold") && <Link className="btn btn-primary mt-3 w-full" href={`/loans/${r.id}?pay=1#take-payment`}>Record payment</Link>}
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between border-t border-[var(--f-line)] px-4 py-3 text-[13px] text-[var(--f-muted)]">
            <span>{shown.length === 0 ? "" : `${page * PAGE + 1}–${Math.min(shown.length, page * PAGE + PAGE)} of ${shown.length}`}</span>
            <span className="flex gap-2">
              <button type="button" className="btn btn-sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <button type="button" className="btn btn-sm" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</button>
            </span>
          </div>
        </>)}
      </div>
    </div>
  );
}
