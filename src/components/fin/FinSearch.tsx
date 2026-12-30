"use client";
// Search across financing accounts by name, phone, car, last 6 of the VIN or stock number. Results open the account.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";

type Hit = { id: string; name: string; vehicle: string; vinEnding: string | null; word: string };

export default function FinSearch() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits(null); return; }
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/bhph/search?q=${encodeURIComponent(t)}`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : { hits: [] })).then((d) => setHits(d.hits ?? [])).catch(() => undefined);
    }, 180);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [q]);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, []);

  return (
    <div ref={box} className="relative w-full max-w-md">
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-[#98a2b3]" />
      <input className="f-input !mt-0 !h-10 !pl-10" type="search" value={q} placeholder="Search customers and accounts" aria-label="Search customers and financing accounts"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} autoComplete="off" />
      {open && hits && (
        <div role="listbox" className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-xl border border-[var(--f-line)] bg-white shadow-[0_12px_32px_-8px_rgba(16,24,40,0.2)]">
          {hits.length === 0 ? <p className="px-4 py-3 text-sm text-[var(--f-muted)]">No account matches that.</p> : hits.map((h) => (
            <Link key={h.id} href={`/loans/${h.id}`} role="option" aria-selected={false} onClick={() => { setOpen(false); setQ(""); }} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#f9fafb]">
              <span><span className="block text-sm font-medium">{h.name}</span><span className="block text-[13px] text-[var(--f-muted)]">{h.vehicle}{h.vinEnding ? ` · ${h.vinEnding}` : ""}</span></span>
              <span className="text-[12.5px] text-[var(--f-muted)]">{h.word}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
