"use client";
// The start page: two big boxes. Clicking one shows a loading screen right away, so nobody wonders if the click worked
// while the next page opens.
import Link from "next/link";
import { useState } from "react";

const BOXES = [
  { id: "loans", href: "/loans", title: "Buy Here Pay Here", note: "Cars we financed: who owes us, who is late, take a payment, print a receipt.",
    tone: "#e03131", glow: "rgba(224,49,49,0.35)", icon: "$", points: ["Loans and payments", "Titles", "Reports"] },
  { id: "crm", href: "/dashboard", title: "AI Customer Management", note: "Leads, texts, emails, appointments, inventory and the AI that answers customers.",
    tone: "#5c7cfa", glow: "rgba(92,124,250,0.35)", icon: "AI", points: ["Leads and texts", "Appointments", "Inventory"] },
] as const;

export default function StartBoxes({ name, dealershipName }: { name: string; dealershipName: string }) {
  const [going, setGoing] = useState<string | null>(null);
  const target = BOXES.find((b) => b.id === going);

  return (
    <main className="relative min-h-dvh overflow-hidden bg-graphite text-white">
      <div aria-hidden className="pointer-events-none absolute -left-40 -top-40 size-[520px] rounded-full opacity-40 blur-3xl" style={{ background: "radial-gradient(closest-side, #e03131, transparent)" }} />
      <div aria-hidden className="pointer-events-none absolute -bottom-48 -right-32 size-[560px] rounded-full opacity-40 blur-3xl" style={{ background: "radial-gradient(closest-side, #5c7cfa, transparent)" }} />
      <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#e03131] via-[#f59f00] via-45% to-[#4c6ef5]" />

      <div className="relative mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-5 py-12 sm:px-8">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-11 place-items-center rounded-xl bg-signal text-xl font-bold">A</span>
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-white/60">{dealershipName}</p>
            <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">Auto One Dashboard</h1>
          </div>
        </div>
        <p className="mt-5 text-lg text-white/70">{name ? `Welcome back, ${name}. ` : ""}What do you want to open?</p>

        <ul className="mt-8 grid gap-5 md:grid-cols-2">
          {BOXES.map((b) => (
            <li key={b.id}>
              <Link
                href={b.href}
                onClick={() => setGoing(b.id)}
                className="group relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-2xl bg-white/[0.06] p-7 ring-1 ring-white/15 backdrop-blur transition duration-200 hover:-translate-y-1 hover:bg-white/[0.1] hover:ring-white/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                style={{ boxShadow: `0 24px 60px -28px ${b.glow}` }}
              >
                <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: b.tone }} />
                <span aria-hidden className="grid size-14 place-items-center rounded-2xl text-xl font-bold text-white shadow-lg" style={{ background: b.tone }}>{b.icon}</span>
                <span>
                  <span className="block text-2xl font-semibold leading-tight">{b.title}</span>
                  <span className="mt-2 block text-[15px] leading-relaxed text-white/70">{b.note}</span>
                  <span className="mt-4 flex flex-wrap gap-2">
                    {b.points.map((p) => <span key={p} className="rounded-full bg-white/10 px-3 py-1 text-sm text-white/80">{p}</span>)}
                  </span>
                </span>
                <span aria-hidden className="absolute bottom-6 right-6 text-2xl text-white/40 transition group-hover:translate-x-1 group-hover:text-white">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {target && (
        <div role="status" aria-live="polite" className="fixed inset-0 z-50 grid place-items-center bg-graphite/95">
          <div className="text-center">
            <span aria-hidden className="mx-auto block size-12 animate-spin rounded-full border-4 border-white/20" style={{ borderTopColor: target.tone }} />
            <p className="mt-5 text-xl font-semibold text-white">Opening {target.title}</p>
            <p className="mt-1 text-white/60">One moment...</p>
          </div>
        </div>
      )}
    </main>
  );
}
