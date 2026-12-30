"use client";
// The Auto One Finance application frame: left sidebar (collapsible, a drawer on phones), and a header with the page name,
// search, notifications, profile and the main action for the page.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { clearSavedData, useLive } from "@/lib/client/live";
import FinSearch from "./FinSearch";
import Icon from "./Icon";
import Notifications from "./Notifications";
import Wordmark from "./Wordmark";

type Me = { name: string; roleLabel: string; dealershipName: string };
const NAV = [
  { heading: "Management", items: [
    { href: "/finance", label: "Overview", icon: "overview" },
    { href: "/loans", label: "Financing Accounts", icon: "accounts" },
    { href: "/payments", label: "Payments", icon: "payments" },
  ] },
  { heading: "Operations", items: [
    { href: "/loans?view=late", label: "Past-Due Accounts", icon: "alert", match: "/loans?view=late" },
    { href: "/reports", label: "Reports", icon: "reports" },
  ] },
  { heading: "Account", items: [
    { href: "/finance/billing", label: "Billing", icon: "billing" },
  ] },
] as const;

const TITLES: [RegExp, string, { label: string; href: string } | null][] = [
  [/^\/finance\/billing/, "Billing", null],
  [/^\/finance/, "Overview", { label: "New Financing Account", href: "/loans/new" }],
  [/^\/loans\/new/, "New Financing Account", null],
  [/^\/loans\/[^/]+\/receipt/, "Receipt", null],
  [/^\/loans\/[^/]+/, "Account", null],
  [/^\/loans/, "Financing Accounts", { label: "New Financing Account", href: "/loans/new" }],
  [/^\/payments/, "Payments", null],
  [/^\/reports/, "Reports", null],
];

export default function FinShell({ children }: { children: React.ReactNode }) {
  const me = useLive<Me>("/api/me", { every: 10 * 60_000 }).data;
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [mini, setMini] = useState(false);
  const [menu, setMenu] = useState(false);
  const [view, setView] = useState("");

  useEffect(() => { try { setMini(localStorage.getItem("fin:mini") === "1"); } catch { /* private mode */ } }, []);
  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => { setView(new URLSearchParams(window.location.search).get("view") ?? ""); }, [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setDrawer(false); setMenu(false); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const toggleMini = () => setMini((m) => { try { localStorage.setItem("fin:mini", m ? "0" : "1"); } catch { /* ignore */ } return !m; });

  const [, title, action] = TITLES.find(([re]) => re.test(pathname)) ?? [null, "Auto One Finance", null];
  const first = (me?.name ?? "").trim().split(/\s+/)[0] ?? "";
  const isActive = (href: string) => {
    if (href === "/loans?view=late") return pathname === "/loans" && view === "late";
    if (href === "/finance") return pathname === "/finance";
    if (href === "/loans") return pathname.startsWith("/loans") && !(pathname === "/loans" && view === "late");
    return pathname === href || pathname.startsWith(href + "/");
  };
  const w = mini ? "lg:w-[72px]" : "lg:w-[248px]";

  return (
    <div className="fin flex min-h-dvh">
      {drawer && <button type="button" aria-label="Close menu" className="f-overlay lg:hidden" onClick={() => setDrawer(false)} />}
      <aside className={`print:hidden f-sidebar fixed inset-y-0 left-0 z-[62] flex w-[272px] flex-col border-r border-[var(--f-line)] bg-white transition-transform duration-200 lg:sticky lg:top-0 lg:z-30 lg:h-dvh lg:translate-x-0 ${w} ${drawer ? "translate-x-0" : "-translate-x-full"}`}>
        <div className={`flex h-16 shrink-0 items-center justify-between border-b border-[var(--f-line)] px-4 ${mini ? "lg:justify-center lg:px-0" : ""}`}>
          <Link href="/finance" aria-label="Auto One Finance overview"><Wordmark sub="Auto One Finance" iconOnlyOnLarge={mini} /></Link>
          <button type="button" className="btn btn-ghost !size-8 !p-0 f-lg-hide" onClick={() => setDrawer(false)} aria-label="Close menu"><Icon name="close" /></button>
        </div>
        <nav aria-label="Finance" className="flex-1 overflow-y-auto px-3 py-4">
          {NAV.map((g) => (
            <div key={g.heading} className="mb-5">
              <p className={`px-3 pb-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-[#98a2b3] ${mini ? "lg:sr-only" : ""}`}>{g.heading}</p>
              <ul className="space-y-0.5">
                {g.items.map((i) => {
                  const on = isActive(i.href);
                  return (
                    <li key={i.href}>
                      <Link href={i.href} aria-current={on ? "page" : undefined} title={mini ? i.label : undefined}
                        className={`relative flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition-colors ${on ? "bg-[#f4f5f7] text-[var(--f-ink)]" : "text-[#475467] hover:bg-[#f9fafb] hover:text-[var(--f-ink)]"}`}>
                        {on && <span aria-hidden className="absolute -left-3 top-2 h-6 w-1 rounded-r-full bg-[var(--f-brand)]" />}
                        <Icon name={i.icon} className={`size-5 shrink-0 ${on ? "text-[var(--f-brand)]" : ""}`} />
                        <span className={mini ? "lg:hidden" : ""}>{i.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="shrink-0 border-t border-[var(--f-line)] p-3">
          <Link href="/" title="Switch workspace" className="flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] font-medium text-[#475467] hover:bg-[#f9fafb] hover:text-[var(--f-ink)]"><Icon name="switch" className="size-5 shrink-0" /><span className={mini ? "lg:hidden" : ""}>Switch Workspace</span></Link>
          <div className={`mt-2 flex items-center gap-3 rounded-lg px-3 py-2 ${mini ? "lg:justify-center lg:px-0" : ""}`}>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f2f4f7] text-sm font-semibold text-[#475467]">{(first || "?").slice(0, 1).toUpperCase()}</span>
            <span className={`min-w-0 leading-tight ${mini ? "lg:hidden" : ""}`}><span className="block truncate text-sm font-medium">{me?.name ?? ""}</span><span className="block truncate text-[12px] text-[var(--f-muted)]">{me?.roleLabel ?? ""}</span></span>
          </div>
          <form action="/api/logout" method="post" onSubmit={() => clearSavedData()}>
            <button type="submit" title="Sign out" className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-[14px] font-medium text-[#475467] hover:bg-[#f9fafb] hover:text-[var(--f-ink)]"><Icon name="logout" className="size-5 shrink-0" /><span className={mini ? "lg:hidden" : ""}>Sign Out</span></button>
          </form>
          <button type="button" onClick={toggleMini} className="mt-1 hidden h-9 w-full items-center gap-3 rounded-lg px-3 text-[13px] text-[#98a2b3] hover:bg-[#f9fafb] hover:text-[var(--f-ink)] lg:flex" aria-label={mini ? "Expand sidebar" : "Collapse sidebar"}>
            <Icon name="collapse" className={`size-5 shrink-0 transition-transform ${mini ? "rotate-180" : ""}`} /><span className={mini ? "lg:hidden" : ""}>Collapse</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print:hidden f-header sticky top-0 z-40 flex h-16 shrink-0 items-center gap-3 border-b border-[var(--f-line)] bg-white/95 px-4 backdrop-blur sm:px-6">
          <button type="button" className="btn btn-ghost !size-10 !p-0 f-lg-hide" onClick={() => setDrawer(true)} aria-label="Open menu"><Icon name="menu" /></button>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm text-[var(--f-muted)] md:flex">
            <Link href="/finance" className="hover:text-[var(--f-ink)]">Finance</Link><Icon name="chevron" className="size-4" /><span className="truncate font-medium text-[var(--f-ink)]">{title}</span>
          </nav>
          <span className="truncate text-[15px] font-semibold md:hidden">{title}</span>
          <div className="mx-auto hidden w-full max-w-md flex-1 sm:block"><FinSearch /></div>
          <div className="ml-auto flex items-center gap-2 sm:ml-0">
            <Notifications />
            {action && <Link href={action.href} className="btn btn-primary f-sm-hide"><Icon name="plus" className="size-4" />{action.label}</Link>}
            <div className="relative">
              <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-haspopup="menu" className="flex h-10 items-center gap-2 rounded-lg pl-1 pr-2 hover:bg-[#f9fafb]" aria-label="Account menu">
                <span className="grid size-8 place-items-center rounded-full bg-[var(--f-ink)] text-[13px] font-semibold text-white">{(first || "?").slice(0, 1).toUpperCase()}</span>
                <span className="hidden text-sm font-medium lg:block">{first}</span><Icon name="chevronDown" className="hidden size-4 text-[#98a2b3] lg:block" />
              </button>
              {menu && (
                <div role="menu" onMouseLeave={() => setMenu(false)} className="absolute right-0 top-12 z-50 w-60 overflow-hidden rounded-xl border border-[var(--f-line)] bg-white py-1 shadow-[0_12px_32px_-8px_rgba(16,24,40,0.2)]">
                  <div className="border-b border-[var(--f-line)] px-4 py-3"><p className="truncate text-sm font-semibold">{me?.name}</p><p className="truncate text-[13px] text-[var(--f-muted)]">{me?.roleLabel}</p></div>
                  <Link role="menuitem" href="/" className="block px-4 py-2 text-sm hover:bg-[#f9fafb]">Switch workspace</Link>
                  <Link role="menuitem" href="/dashboard" className="block px-4 py-2 text-sm hover:bg-[#f9fafb]">Customer Management</Link>
                  <form action="/api/logout" method="post" onSubmit={() => clearSavedData()}><button role="menuitem" type="submit" className="block w-full px-4 py-2 text-left text-sm hover:bg-[#f9fafb]">Sign out</button></form>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1280px] min-w-0 flex-1 px-4 pb-16 pt-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
