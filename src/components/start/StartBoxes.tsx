"use client";
// The two big boxes. Clicking one shows a loading screen right away, so nobody wonders if the click worked
// while the next page opens.
import Link from "next/link";
import { useState } from "react";

const BOXES = [
  { id: "loans", href: "/loans", title: "Buy Here Pay Here", note: "Cars we financed: who owes us, who is late, take a payment, print a receipt.", tone: "#e03131", icon: "$" },
  { id: "crm", href: "/dashboard", title: "AI Customer Management System", note: "Leads, texts, emails, appointments, inventory and the AI that answers customers.", tone: "#4c6ef5", icon: "AI" },
] as const;

export default function StartBoxes({ name, dealershipName }: { name: string; dealershipName: string }) {
  const [going, setGoing] = useState<string | null>(null);
  const target = BOXES.find((b) => b.id === going);

  return (
    <main className="min-h-dvh bg-paper px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <p className="text-sm font-semibold uppercase tracking-[0.12em] text-muted">{dealershipName}</p>
        <h1 className="page-title mt-1">Auto One Dashboard</h1>
        <p className="mt-1 text-muted">{name ? `Hi ${name}. ` : ""}What do you want to open?</p>

        <ul className="mt-8 grid gap-5 sm:grid-cols-2">
          {BOXES.map((b) => (
            <li key={b.id}>
              <Link
                href={b.href}
                onClick={() => setGoing(b.id)}
                className="panel flex min-h-[210px] flex-col justify-between p-6 transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                style={{ borderTop: `6px solid ${b.tone}` }}
              >
                <span aria-hidden className="grid size-12 place-items-center rounded-xl text-lg font-bold text-white" style={{ background: b.tone }}>{b.icon}</span>
                <span>
                  <span className="block text-2xl font-semibold leading-tight">{b.title}</span>
                  <span className="mt-2 block text-[15px] text-muted">{b.note}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {target && (
        <div role="status" aria-live="polite" className="fixed inset-0 z-50 grid place-items-center bg-white/95">
          <div className="text-center">
            <span aria-hidden className="mx-auto block size-12 animate-spin rounded-full border-4 border-line" style={{ borderTopColor: target.tone }} />
            <p className="mt-5 text-xl font-semibold">Opening {target.title}</p>
            <p className="mt-1 text-muted">One moment...</p>
          </div>
        </div>
      )}
    </main>
  );
}
