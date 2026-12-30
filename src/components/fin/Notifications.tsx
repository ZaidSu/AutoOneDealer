"use client";
// The bell: what needs attention right now (late accounts, payments due today, titles out too long).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";

type Alerts = { late: number; dueToday: number; titlesOut: number; items: { id: string; text: string; href: string }[] };

export default function Notifications() {
  const [a, setA] = useState<Alerts | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/bhph/alerts").then((r) => (r.ok ? r.json() : null)).then((d) => live && d && setA(d)).catch(() => undefined);
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => { live = false; clearInterval(t); };
  }, []);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, []);
  const count = a ? a.items.length : 0;
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={count ? `${count} notifications` : "Notifications"} className="btn btn-ghost relative !size-10 !p-0">
        <Icon name="bell" />
        {count > 0 && <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-[var(--f-brand)] px-1 text-[10px] font-semibold leading-4 text-white">{count}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-80 overflow-hidden rounded-xl border border-[var(--f-line)] bg-white shadow-[0_12px_32px_-8px_rgba(16,24,40,0.2)]">
          <p className="border-b border-[var(--f-line)] px-4 py-3 text-sm font-semibold">Needs attention</p>
          {!a || a.items.length === 0 ? <p className="px-4 py-6 text-center text-sm text-[var(--f-muted)]">You&apos;re all caught up.</p> : (
            <ul className="max-h-80 divide-y divide-[var(--f-line)] overflow-y-auto">
              {a.items.map((i) => <li key={i.id}><Link href={i.href} onClick={() => setOpen(false)} className="block px-4 py-3 text-sm hover:bg-[#f9fafb]">{i.text}</Link></li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
