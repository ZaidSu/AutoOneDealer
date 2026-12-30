"use client";
// The loan list: tabs, a search box, one row per loan. Opens on Late (or All active when nobody is late).
import Link from "next/link";
import { useMemo, useState } from "react";
import ToneChip from "./ToneChip";
import type { Tone } from "@/lib/bhph/loan-math";

const EDGE: Record<Tone, string> = { good: "#2f8a5b", soon: "#f59f00", late: "#e03131", paid: "#adb5bd", hold: "#8d6cd9", closed: "#adb5bd" };
import { dayShort, dollars } from "@/lib/bhph/money";

export type LoanListRow = {
  id: string; customerName: string; phone: string | null; vehicle: string; vinEnding: string | null; stockNumber: string | null;
  state: string; word: string; tone: Tone; daysLate: number; lateCents: number; leftCents: number; nextDue: string | null; nextCents: number | null;
  lastPaidOn: string | null; promise: { amountCents: number; promisedFor: string; kept: boolean; broken: boolean } | null;
};
type Tab = "late" | "week" | "active" | "hold" | "paid";

export default function LoansView({ rows, today }: { rows: LoanListRow[]; today: string }) {
  const lateCount = rows.filter((r) => r.state === "active" && r.daysLate > 0).length;
  const [tab, setTab] = useState<Tab>(lateCount > 0 ? "late" : "active");
  const [q, setQ] = useState("");

  const weekEnd = useMemo(() => new Date(+new Date(`${today}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10), [today]);
  const groups: Record<Tab, LoanListRow[]> = useMemo(() => ({
    late: rows.filter((r) => r.state === "active" && r.daysLate > 0).sort((a, b) => b.daysLate - a.daysLate),
    week: rows.filter((r) => r.state === "active" && r.daysLate === 0 && r.nextDue && r.nextDue >= today && r.nextDue <= weekEnd).sort((a, b) => (a.nextDue! < b.nextDue! ? -1 : 1)),
    active: rows.filter((r) => r.state === "active").sort((a, b) => b.daysLate - a.daysLate || a.customerName.localeCompare(b.customerName)),
    hold: rows.filter((r) => r.state === "on_hold"),
    paid: rows.filter((r) => r.state === "paid_off" || r.state === "closed" || r.state === "repossessed"),
  }), [rows, today, weekEnd]);

  const needle = q.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  // With something typed in the search box, look through every loan, not just the tab.
  const shown = needle
    ? rows.filter((r) =>
        r.customerName.toLowerCase().includes(needle) ||
        (digits.length >= 3 && (r.phone ?? "").includes(digits)) ||
        (r.vinEnding ?? "").toLowerCase().includes(needle) ||
        (r.stockNumber ?? "").toLowerCase() === needle ||
        r.vehicle.toLowerCase().includes(needle))
    : groups[tab];

  const tabs: { id: Tab; label: string }[] = [
    { id: "late", label: "Late" }, { id: "week", label: "Due this week" }, { id: "active", label: "All active" },
    { id: "hold", label: "On hold" }, { id: "paid", label: "Paid off or closed" },
  ];

  return (
    <div>
      <input className="input !mt-0 !h-11 !rounded-xl !bg-white shadow-card" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, last 6 of VIN, stock #" aria-label="Search loans" autoComplete="off" />
      <div role="tablist" aria-label="Loan lists" className="mt-4 inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-white p-1 shadow-card ring-1 ring-line">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={!needle && tab === t.id} onClick={() => { setTab(t.id); setQ(""); }}
            className={`rounded-lg px-3.5 py-1.5 text-[15px] font-medium transition-colors ${!needle && tab === t.id ? "bg-graphite text-white" : "text-muted hover:bg-paper hover:text-ink"}`}>
            {t.label} <span className={`ml-1 rounded-full px-1.5 text-[13px] ${!needle && tab === t.id ? "bg-white/20" : "bg-paper"} ${t.id === "late" && groups.late.length > 0 ? "!bg-signal-soft font-semibold text-signal-dark" : ""}`}>{groups[t.id].length}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-[#d5d5d4] bg-white px-6 py-12 text-center">
          <p className="mx-auto grid size-14 place-items-center rounded-full bg-signal-soft text-2xl font-bold text-signal">$</p>
          <p className="mt-3 text-lg font-semibold">
            {needle ? "No loan matches that." : tab === "late" ? "Nobody is late. Nice." : tab === "hold" ? "No loans are on hold." : tab === "week" ? "Nothing is due this week." : tab === "paid" ? "No paid-off loans yet." : rows.length === 0 ? "No loans yet" : "No active loans."}
          </p>
          {!needle && rows.length === 0 && (<>
            <p className="mx-auto mt-1 max-w-md text-muted">Add each in-house loan once: the customer, the car, what is owed, and the payment. After that you can take payments, print receipts and see who is late.</p>
            <Link href="/loans/new" className="btn btn-primary mt-5 !h-11 px-6">+ Add the first loan</Link>
          </>)}
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {shown.map((r) => (
            <li key={r.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-2 overflow-hidden rounded-xl bg-white py-3 pl-6 pr-4 shadow-card ring-1 ring-line transition hover:shadow-lift">
              <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: EDGE[r.tone] }} />
              <span aria-hidden className="hidden size-10 shrink-0 place-items-center rounded-full bg-paper text-base font-semibold text-muted sm:grid">{r.customerName.trim().slice(0, 1).toUpperCase()}</span>
              <Link href={`/loans/${r.id}`} className="min-w-[200px] flex-1">
                <span className="block text-[17px] font-semibold hover:underline">{r.customerName}</span>
                <span className="block text-sm text-muted">{r.vehicle}{r.vinEnding ? ` · VIN ends ${r.vinEnding}` : ""}{r.stockNumber ? ` · ${r.stockNumber}` : ""}</span>
                {r.promise && (
                  <span className={`mt-0.5 block text-sm ${r.promise.broken ? "font-semibold text-signal-dark" : "text-muted"}`}>
                    Promised {dollars(r.promise.amountCents)} by {dayShort(r.promise.promisedFor)}{r.promise.broken ? " · not paid" : r.promise.kept ? " · payment came in" : ""}
                  </span>
                )}
              </Link>
              <div className="w-40 text-sm">
                <ToneChip tone={r.tone}>{r.word}</ToneChip>
                <span className="mt-1 block text-muted">{r.lateCents > 0 ? `${dollars(r.lateCents)} behind` : r.nextDue && r.state === "active" ? `Next ${dayShort(r.nextDue)}${r.nextCents ? `, ${dollars(r.nextCents)}` : ""}` : `${dollars(r.leftCents)} left`}</span>
                <span className="block text-muted">{r.lastPaidOn ? `Last paid ${dayShort(r.lastPaidOn)}` : "No payment yet"}</span>
              </div>
              <div className="flex items-center gap-2">
                {r.phone && <a className="btn btn-sm" href={`tel:${r.phone}`} aria-label={`Call ${r.customerName}`}>Call</a>}
                {(r.state === "active" || r.state === "on_hold") && <Link className="btn btn-primary" href={`/loans/${r.id}?pay=1#take-payment`}>Take payment</Link>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
