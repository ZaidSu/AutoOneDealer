"use client";
// Staff landing page: choose a workspace. Light, quiet, nothing decorative. No fake loading screen; the cards show a small
// spinner while the next page opens.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/fin/Icon";
import Wordmark from "@/components/fin/Wordmark";
import "@/components/fin/fin.css";

export type StartData = { name: string; initials: string; role: string; dateLabel: string; canFinance: boolean; finance: { open: number; late: number; dueWeek: number; urgent: number; claims: number } | null };

function Arrow({ busy }: { busy: boolean }) {
  return busy ? <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Icon name="chevron" className="size-4" />;
}

export default function StartBoxes({ data }: { data: StartData }) {
  const [going, setGoing] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, []);

  const QUICK = [
    { href: "/loans/new", label: "New financing account", icon: "plus" },
    { href: "/payments", label: "Record a payment", icon: "payments" },
    { href: "/loans?view=late", label: "View overdue accounts", icon: "alert" },
    { href: "/reports", label: "Open reports", icon: "reports" },
  ];

  return (
    <div className="fin min-h-dvh bg-[var(--f-bg)]">
      <header className="sticky top-0 z-20 border-b border-[var(--f-line)] bg-white">
        <div className="mx-auto flex h-[72px] max-w-[1120px] items-center justify-between px-5">
          <Wordmark sub="Staff Workspace" />
          <div ref={ref} className="relative">
            <button type="button" className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 hover:bg-[#f2f4f7]" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu((v) => !v)}>
              <span className="grid size-9 place-items-center rounded-full bg-[var(--f-ink)] text-[13px] font-semibold text-white">{data.initials}</span>
              <span className="hidden text-left leading-tight sm:block"><span className="block text-[14px] font-medium">{data.name}</span><span className="block text-[12px] capitalize text-[var(--f-muted)]">{data.role}</span></span>
              <Icon name="chevronDown" className="size-4 text-[var(--f-muted)]" />
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 top-12 z-30 w-48 overflow-hidden rounded-xl border border-[var(--f-line)] bg-white py-1 shadow-[0_12px_32px_-8px_rgba(16,24,40,0.2)]">
                <form action="/api/logout" method="post"><button role="menuitem" type="submit" className="block w-full px-4 py-2 text-left text-sm hover:bg-[#f9fafb]">Sign out</button></form>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] px-5 pb-16 pt-10">
        <h1 className="text-[1.9rem] font-semibold tracking-tight">Welcome back, {data.name}</h1>
        <p className="mt-1 text-[var(--f-muted)]">{data.dateLabel}</p>

        <section aria-label="Workspaces" className="mt-8 grid gap-5 md:grid-cols-2">
          <Link href="/dashboard" onClick={() => setGoing("crm")} className="group flex flex-col rounded-2xl border border-[#1d4ed8] bg-gradient-to-br from-[#1d4ed8] via-[#2563eb] to-[#0ea5e9] p-6 text-white shadow-[0_12px_28px_-12px_rgba(37,99,235,0.65)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-12px_rgba(37,99,235,0.75)]">
            <span className="grid size-11 place-items-center rounded-xl bg-white/20 text-white"><Icon name="chat" className="size-6" /></span>
            <h2 className="mt-5 text-xl font-semibold tracking-tight">Customer Management</h2>
            <p className="mt-1.5 text-white/85">Leads, texts, emails, appointments, inventory and the AI that answers customers.</p>
            <span className="mt-auto inline-flex items-center gap-1.5 pt-6 text-[14px] font-semibold text-white">Open Customer Management<Arrow busy={going === "crm"} /></span>
          </Link>
          {data.canFinance && (
            <Link href={data.finance && data.finance.urgent > 0 ? "/loans?view=urgent" : data.finance && data.finance.claims > 0 ? "/payments" : "/finance"} onClick={() => setGoing("fin")} className="group relative flex flex-col rounded-2xl border border-[#9f1c24] bg-gradient-to-br from-[#8a1c24] via-[#b42330] to-[#e0452f] p-6 text-white shadow-[0_12px_28px_-12px_rgba(180,35,48,0.65)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-12px_rgba(180,35,48,0.75)]">
              {data.finance && data.finance.urgent > 0 && (
                <span role="status" aria-label={`${data.finance.urgent} urgent`} className="absolute -left-2 -top-2 flex h-7 min-w-7 items-center justify-center gap-1 rounded-full border-2 border-white bg-[#f04438] px-2 text-[12px] font-bold uppercase tracking-wide text-white shadow-[0_4px_10px_-2px_rgba(0,0,0,0.35)]">{data.finance.urgent} Urgent</span>
              )}
              {data.finance && data.finance.claims > 0 && (
                <span role="status" className="absolute -right-2 -top-2 flex h-7 items-center rounded-full border-2 border-white bg-[#2563eb] px-2.5 text-[12px] font-bold text-white shadow-[0_4px_10px_-2px_rgba(0,0,0,0.35)]">{data.finance.claims} to confirm</span>
              )}
              <span className="grid size-11 place-items-center rounded-xl bg-white/20 text-white"><Icon name="payments" className="size-6" /></span>
              <h2 className="mt-5 text-xl font-semibold tracking-tight">In-House Financing</h2>
              <p className="mt-1.5 text-white/85">Manage financing accounts, payments, past-due balances and reports.</p>
              {data.finance && (
                <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-white/25 pt-4 text-[13px]">
                  <div><dt className="text-white/75">Open accounts</dt><dd className="num text-lg font-semibold">{data.finance.open}</dd></div>
                  <div><dt className="text-white/75">Past due</dt><dd className={`num text-lg font-semibold ${data.finance.late ? "text-[#ffd7d2] underline decoration-white/50" : ""}`}>{data.finance.late}</dd></div>
                  <div><dt className="text-white/75">Due in 7 days</dt><dd className="num text-lg font-semibold">{data.finance.dueWeek}</dd></div>
                </dl>
              )}
              <span className="mt-6 inline-flex items-center gap-1.5 text-[14px] font-semibold text-white">Open Financing<Arrow busy={going === "fin"} /></span>
            </Link>
          )}
        </section>

        {data.canFinance && (
          <section aria-label="Quick actions" className="mt-10">
            <h2 className="section-title mb-3">Quick actions</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {QUICK.map((q) => (
                <Link key={q.href} href={q.href} className="f-card flex items-center gap-3 px-4 py-3.5 text-[14px] font-medium transition hover:border-[#d0d5dd] hover:bg-[#fcfcfd]">
                  <span className="grid size-9 place-items-center rounded-lg bg-[#f2f4f7] text-[#344054]"><Icon name={q.icon} className="size-[18px]" /></span>{q.label}
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
      <footer className="mx-auto max-w-[1120px] px-5 pb-8 text-[13px] text-[var(--f-muted)]">Auto One Motors · Internal staff workspace</footer>
    </div>
  );
}
