"use client";
// The frame for Buy Here Pay Here: a top bar only. No sidebar, and no AI tools mixed in.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { clearSavedData, useLive } from "@/lib/client/live";

type Me = { name: string; roleLabel: string; dealershipName: string };

const LINKS = [
  { href: "/loans", label: "Loans", match: (p: string) => p === "/loans" || (p.startsWith("/loans/") && p !== "/loans/new") },
  { href: "/loans/new", label: "+ Add loan", match: (p: string) => p === "/loans/new" },
  { href: "/titles", label: "Titles", match: (p: string) => p.startsWith("/titles") },
  { href: "/reports", label: "Reports", match: (p: string) => p.startsWith("/reports") },
];

export default function LoansShell({ children }: { children: React.ReactNode }) {
  const me = useLive<Me>("/api/me", { every: 10 * 60_000 }).data;
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const name = me?.name ?? "";

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="topbar sticky top-0 z-40 flex h-12 shrink-0 items-center gap-2 px-2 sm:px-3">
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-[#e03131] via-[#f59f00] via-45% to-[#4c6ef5]" />
        <Link href="/loans" className="flex shrink-0 items-center gap-2 rounded-md px-1.5 py-1 text-white hover:bg-white/10">
          <span aria-hidden className="grid size-7 place-items-center rounded-md bg-signal text-[15px] font-bold leading-none">$</span>
          <span className="text-[17px] font-semibold leading-none">Buy Here Pay Here</span>
          <span className="hidden truncate border-l border-white/20 pl-2 text-sm text-[#bdbcbb] lg:inline">{me?.dealershipName ?? "Auto One Motors"}</span>
        </Link>
        <nav aria-label="Buy Here Pay Here" className="ml-2 flex items-center gap-1">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={l.match(pathname) ? "page" : undefined}
              className={`relative rounded-md px-3 py-1.5 text-[15px] font-medium transition-colors ${l.match(pathname) ? "bg-white/10 text-white after:absolute after:inset-x-3 after:-bottom-[7px] after:h-[3px] after:rounded-full after:bg-signal" : "text-[#d9d8d7] hover:bg-white/10 hover:text-white"}`}>{l.label}</Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/" className="hidden h-8 items-center rounded-full px-3 text-[14px] font-medium text-[#d9d8d7] ring-1 ring-white/20 hover:bg-white/10 hover:text-white sm:flex">← All tools</Link>
          <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMenu(false); }}>
            <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-haspopup="menu" aria-label={`${name || "Account"} menu`}
              className="grid size-8 place-items-center rounded-full bg-[#f1bd6c] text-sm font-semibold text-[#1e1f21] ring-2 ring-transparent hover:ring-white/30">
              {(name || "?").slice(0, 1).toUpperCase()}
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 top-10 z-50 w-60 overflow-hidden rounded-lg bg-white py-1.5 text-ink shadow-[0_8px_28px_-6px_rgba(0,0,0,0.35)] ring-1 ring-black/5">
                <div className="border-b border-line px-4 pb-2 pt-1">
                  <p className="truncate font-semibold">{name}</p>
                  <p className="truncate text-sm text-muted">{me?.roleLabel ?? ""}</p>
                </div>
                <Link role="menuitem" href="/" className="block px-4 py-2 hover:bg-paper">All tools</Link>
                <Link role="menuitem" href="/dashboard" className="block px-4 py-2 hover:bg-paper">AI Customer Management</Link>
                <form action="/api/logout" method="post" onSubmit={() => clearSavedData()}>
                  <button role="menuitem" type="submit" className="block w-full px-4 py-2 text-left hover:bg-paper">Sign out</button>
                </form>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="min-w-0 flex-1 bg-paper px-4 pt-7 pb-14 sm:px-8 lg:px-10">{children}</main>
    </div>
  );
}
