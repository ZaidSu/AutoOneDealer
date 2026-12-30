"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import AutoSync from "./AutoSync";
import CommandSearch from "./CommandSearch";
import Icon from "./Icon";
import ViewAsMenu from "./ViewAsMenu";
import Tour, { startTour } from "./Tour";
import { clearSavedData, preloadData, useLive } from "@/lib/client/live";

type NavItem = { href: string; label: string; icon: string; tone?: string; /** Only for roles that may see Buy Here Pay Here loans. */ loansOnly?: boolean };
type NavGroup = { id: string; label: string; icon: string; tone: string; items: NavItem[] };
type NavEntry = NavItem | NavGroup;

// The sidebar: plain words, a few quiet headings, always visible. The less-used pages are tucked under "Other".
type NavHeading = { heading: string };
const NAV: (NavEntry | NavHeading)[] = [
  { href: "/", label: "All tools", icon: "home", tone: "#868e96", loansOnly: true },
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", tone: "#4c6ef5" },
  { href: "/pipeline", label: "Customer Board", icon: "board", tone: "#7048e8" },
  { href: "/appointments", label: "Appointments", icon: "appointments", tone: "#d6336c" },
  { href: "/inventory", label: "Inventory", icon: "store", tone: "#15aabf" },
  { heading: "People" },
  {
    id: "texts", label: "All Texts", icon: "chat", tone: "#12b886", items: [
      { href: "/ai/texts", label: "Conversations", icon: "chat" },
      { href: "/ai/texts/history", label: "History", icon: "chat" },
    ],
  },
  {
    id: "emails", label: "All Emails", icon: "mail", tone: "#7950f2", items: [
      { href: "/ai/emails", label: "Replies", icon: "mail" },
      { href: "/ai/emails/history", label: "History", icon: "mail" },
      { href: "/inbox", label: "Inbox", icon: "inbox" },
      { href: "/credit-applications", label: "Credit applications", icon: "credit" },
    ],
  },
  { href: "/leads", label: "All Leads", icon: "leads", tone: "#f08c00" },
  { href: "/contacts", label: "Contacts", icon: "customers", tone: "#339af0" },
  { href: "/follow-ups", label: "AI Follow-Ups", icon: "automations", tone: "#fd7e14" },
  { heading: "Dealership" },
  { href: "/loans", label: "Buy Here Pay Here", icon: "credit", tone: "#c92a2a", loansOnly: true },
  { href: "/sales", label: "Sales", icon: "credit", tone: "#e03131" },
  { href: "/analytics", label: "Analytics", icon: "analytics", tone: "#37b24d" },
  {
    id: "more", label: "Other", icon: "settings", tone: "#868e96", items: [
      { href: "/ai/texts/settings", label: "Text settings", icon: "chat" },
      { href: "/ai/emails/settings", label: "Email settings", icon: "mail" },
      { href: "/ai/train", label: "Train your AI", icon: "ai" },
      { href: "/ai/dealership", label: "Dealership info", icon: "store" },
      { href: "/ai/phone-numbers", label: "Phone numbers", icon: "phone" },
      { href: "/ai/automations", label: "Automations", icon: "automations" },
    ],
  },
];
const FOOTER: NavItem[] = [
  { href: "/billing", label: "Billing", icon: "credit", tone: "#20c997" },
  { href: "/settings", label: "Settings", icon: "settings", tone: "#868e96" },
  { href: "/developer", label: "Developer", icon: "developer", tone: "#9775fa" },
];
// The pages people open most load in the background, so clicking them is instant.
const PRELOAD = new Set(["/dashboard", "/contacts", "/customers", "/appointments", "/leads", "/ai/texts"]);
const DEFAULT_OPEN: Record<string, boolean> = { texts: true, emails: true, inventory: true, more: false };
const OPEN_KEY = "ad:nav-open4";

const isHeading = (e: NavEntry | NavHeading): e is NavHeading => "heading" in e;
const isGroup = (e: NavEntry | NavHeading): e is NavGroup => "items" in e;
const ALL_HREFS = [...NAV].flatMap((e) => (isHeading(e) ? [] : isGroup(e) ? e.items.map((i) => i.href) : [e.href])).concat(FOOTER.map((i) => i.href));
const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");
/** The link for the page you're on. When two links both match (like /ai/emails and /ai/emails/history), only the longer one lights up. */
const isActive = (pathname: string, href: string) => under(pathname, href) && !ALL_HREFS.some((h) => h.length > href.length && under(pathname, h));

type Me = { name: string; role?: string; roleLabel: string; dealershipName: string; viewAs?: string | null; canPreview?: boolean };

export default function AppShell({ children }: { children: React.ReactNode }) {
  const me = useLive<Me>("/api/me", { every: 10 * 60_000 }).data;
  const status = useLive<{ gmail: string | null }>("/api/status", { every: 5 * 60_000 }).data;
  const dealershipName = me?.dealershipName ?? "Auto One Motors";
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Shortly after any page opens, fetch the Dashboard and Customers data into the browser's saved copy.
  useEffect(() => {
    const t = setTimeout(() => { preloadData("/api/dashboard"); preloadData("/api/customers"); }, 1500);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      {/* The dark bar across the top: menu (phones), brand, Create, search, and who's signed in. */}
      <header className="topbar sticky top-0 z-40 flex h-12 shrink-0 items-center gap-1.5 px-2 sm:gap-2 sm:px-3">
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-[#e03131] via-[#f59f00] via-45% to-[#4c6ef5]" />
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="sidebar" aria-label={open ? "Close menu" : "Open menu"}
          className="grid size-9 place-items-center rounded-md text-[#d9d8d7] hover:bg-white/10 lg:hidden">
          <Icon name="menu" className="size-5" />
        </button>
        <Brand dealershipName={dealershipName} />
        <CreateMenu />
        <div data-tour="search" className="mx-auto hidden w-full max-w-xl px-2 sm:block"><CommandSearch dark /></div>
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          <div data-tour="search" className="sm:hidden"><CommandSearch dark compact /></div>
          {me?.canPreview && <ViewAsMenu current={me.viewAs ?? null} />}
          <button type="button" data-tour="tour" onClick={startTour} aria-label="Take the tour" title="Take the tour"
            className="hidden h-8 items-center gap-1.5 rounded-full px-2.5 text-[14px] font-medium text-[#d9d8d7] ring-1 ring-white/20 hover:bg-white/10 hover:text-white md:flex">
            <span aria-hidden className="grid size-5 place-items-center rounded-full bg-white/15 text-[12px] font-bold">?</span>Tour
          </button>
          <div data-tour="account"><UserMenu name={me?.name ?? ""} role={me?.roleLabel ?? ""} /></div>
        </div>
      </header>

      {open && <div className="fixed inset-0 top-12 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}

      <div className="flex min-h-0 flex-1">
        <aside
          id="sidebar"
          className={`sidebar fixed bottom-0 left-0 top-12 z-30 flex w-[240px] flex-col border-t border-white/10 transition-transform lg:sticky lg:top-12 lg:h-[calc(100dvh-3rem)] lg:translate-x-0 ${
            open ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 pb-4 pt-3">
            <Nav pathname={pathname} canLoans={me?.role === "owner" || me?.role === "manager" || me?.role === "developer"} />
          </nav>
          <div className="shrink-0 border-t border-white/10 px-2 py-2">
            <ul className="space-y-px">
              {FOOTER.filter((item) => (item.href !== "/billing" || me?.role === "owner" || me?.role === "developer") && (item.href !== "/developer" || me?.role === "developer"))
                .map((item) => <li key={item.href}><NavLink item={item} active={isActive(pathname, item.href)} /></li>)}
            </ul>
          </div>
        </aside>

        <div className="min-w-0 flex-1 bg-white">
          {status?.gmail && (
            <div role="alert" className="border-b border-signal/30 bg-warn-soft px-5 py-3 text-[15px] sm:px-8 lg:px-10">
              <span className="font-semibold text-signal">Email is not working.</span> AutoDash can&apos;t read or answer lead emails right now (texts still work). {status.gmail}{" "}
              <Link href="/settings" className="font-semibold text-signal underline">Reconnect Gmail</Link>
            </div>
          )}
          <main className="min-w-0 px-4 pt-6 pb-12 sm:px-8 lg:px-10">{children}</main>
        </div>
      </div>
      <AutoSync />
      <Tour setMenuOpen={setOpen} />
    </div>
  );
}

function Brand({ dealershipName }: { dealershipName: string }) {
  return (
    <Link href="/dashboard" className="flex min-w-0 shrink-0 items-center gap-2 rounded-md px-1.5 py-1 text-white hover:bg-white/10">
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-md bg-signal text-[15px] font-bold leading-none">A</span>
      <span className="text-[17px] font-semibold leading-none">AutoDash</span>
      <span className="hidden truncate text-sm text-[#bdbcbb] md:inline">{dealershipName}</span>
    </Link>
  );
}

/** "+ Create": the things people start most, one click from any page. */
function CreateMenu() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  const items = [
    { href: "/pipeline?new=1", label: "Customer", note: "Someone who walked in or called" },
    { href: "/sales#log-sale", label: "Record a sale", note: "The AI follows up with the buyer" },
    { href: "/appointments", label: "Appointment", note: "Book a visit or a test drive" },
  ];
  return (
    <div className="relative" data-tour="create" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu"
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-full py-0 pl-1 pr-1 text-[14px] font-medium text-white ring-1 ring-white/25 hover:bg-white/10 min-[420px]:pr-3">
        <span aria-hidden className="grid size-6 place-items-center rounded-full bg-[#f06a6a] text-white"><Icon name="plus" className="size-3.5" /></span>
        <span className="hidden min-[420px]:inline">Create</span><span className="sr-only min-[420px]:hidden">Create</span>
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-10 z-50 w-72 overflow-hidden rounded-lg bg-white py-1.5 text-ink shadow-[0_8px_28px_-6px_rgba(0,0,0,0.35)] ring-1 ring-black/5">
          {items.map((i) => (
            <Link key={i.href} role="menuitem" href={i.href} className="block px-4 py-2 hover:bg-paper">
              <span className="block font-medium">{i.label}</span>
              <span className="block text-sm text-muted">{i.note}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** The round initial on the right of the top bar: who is signed in, and Sign out. */
function UserMenu({ name, role }: { name: string; role: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu" aria-label={`${name || "Account"} menu`}
        className="grid size-8 place-items-center rounded-full bg-[#f1bd6c] text-sm font-semibold text-[#1e1f21] ring-2 ring-transparent hover:ring-white/30">
        {(name || "?").slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-10 z-50 w-60 overflow-hidden rounded-lg bg-white py-1.5 text-ink shadow-[0_8px_28px_-6px_rgba(0,0,0,0.35)] ring-1 ring-black/5">
          <div className="border-b border-line px-4 pb-2 pt-1">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-sm text-muted">{role}</p>
          </div>
          <Link role="menuitem" href="/settings" className="block px-4 py-2 hover:bg-paper">Settings</Link>
          <button role="menuitem" type="button" onClick={() => { setOpen(false); startTour(); }} className="block w-full px-4 py-2 text-left hover:bg-paper">Take the tour</button>
          <form action="/api/logout" method="post" onSubmit={() => clearSavedData()}>
            <button role="menuitem" type="submit" className="flex w-full items-center gap-2 px-4 py-2 text-left hover:bg-paper">
              <Icon name="logout" className="size-4 text-muted" /> Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function Nav({ pathname, canLoans }: { pathname: string; canLoans: boolean }) {
  // The sidebar numbers wait a few seconds after the page opens, so the page's own data gets the database first.
  const [countsReady, setCountsReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setCountsReady(true), 3500); return () => clearTimeout(t); }, []);
  const pipelineCount = useLive<{ count: number; urgent?: number }>("/api/pipeline/count", { every: 3 * 60_000, enabled: countsReady }).data;
  const inventoryCount = useLive<{ count: number }>("/api/inventory/count", { every: 5 * 60_000, enabled: countsReady }).data;
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(DEFAULT_OPEN);
  // Remember which groups each person keeps open.
  useEffect(() => {
    try { const saved = localStorage.getItem(OPEN_KEY); if (saved) setOpenGroups({ ...DEFAULT_OPEN, ...JSON.parse(saved) }); } catch { /* ignore */ }
  }, []);
  const toggle = (id: string) => setOpenGroups((prev) => {
    const next = { ...prev, [id]: !prev[id] };
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });

  return (
    <ul className="space-y-px">
      {NAV.map((entry) => {
        if (!isHeading(entry) && !isGroup(entry) && entry.loansOnly && !canLoans) return null;
        if (isHeading(entry)) return <li key={entry.heading} className="px-2.5 pt-5 pb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#9a9b9d]" aria-hidden>{entry.heading}</li>;
        if (!isGroup(entry)) return <li key={entry.href}><NavLink item={entry} active={isActive(pathname, entry.href)} badge={entry.href === "/pipeline" ? pipelineCount?.count : entry.href === "/inventory" ? inventoryCount?.count : undefined} urgent={entry.href === "/pipeline"} /></li>;
        const hasActive = entry.items.some((i) => isActive(pathname, i.href));
        const expanded = hasActive || Boolean(openGroups[entry.id]);
        return (
          <li key={entry.id}>
            <button
              type="button" onClick={() => toggle(entry.id)} aria-expanded={expanded} aria-controls={`nav-${entry.id}`} data-tour={`group-${entry.id}`}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[15px] hover:bg-white/[0.08] ${hasActive ? "font-medium text-white" : "text-[#e9e8e7]"}`}
            >
              <Tile tone={entry.tone} icon={entry.icon} />
              <span className="flex-1">{entry.label}</span>
              <Icon name="chevron" className="nav-chevron size-3.5 text-[#a2a0a2]" />
            </button>
            {expanded && (
              <ul id={`nav-${entry.id}`} className="mt-px ml-[21px] space-y-px border-l-2 pl-2.5" style={{ borderColor: `${entry.tone}66` }}>
                {entry.items.map((item) => <li key={item.href}><NavLink item={{ ...item, tone: entry.tone }} active={isActive(pathname, item.href)} nested badge={item.href === "/inventory" ? inventoryCount?.count : undefined} urgent={item.href === "/inventory"} /></li>)}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function NavLink({ item, active, nested, badge, urgent }: { item: NavItem; active: boolean; nested?: boolean; badge?: number; urgent?: boolean }) {
  const tone = item.tone ?? "#8792ad";
  return (
    <Link
      prefetch={PRELOAD.has(item.href)}
      href={item.href}
      data-tour={item.href}
      aria-current={active ? "page" : undefined}
      className={`relative flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[15px] transition-colors ${
        active ? "font-semibold text-white" : "text-[#e9e8e7] hover:bg-white/[0.08]"
      }`}
      style={active ? { background: `linear-gradient(90deg, ${tone}55, ${tone}22)`, boxShadow: `inset 3px 0 0 ${tone}` } : undefined}
    >
      {nested ? <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: tone, opacity: active ? 1 : 0.75, boxShadow: active ? `0 0 0 3px ${tone}40` : undefined }} /> : <Tile tone={tone} icon={item.icon} />}
      <span className="flex-1">{item.label}</span>
      {badge ? <span className={`min-w-5 rounded-full px-1.5 py-px text-center text-xs font-semibold tabular-nums ${urgent ? "bg-[#f06a6a] text-white" : "bg-white/15 text-white"}`}>{badge}</span> : null}
    </Link>
  );
}

/** The colored square behind each menu icon. */
function Tile({ tone, icon }: { tone: string; icon: string }) {
  return (
    <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-lg text-white shadow-[inset_0_-1px_0_rgba(0,0,0,0.18)]" style={{ background: `linear-gradient(145deg, ${tone}, ${tone}cc)` }}>
      <Icon name={icon} className="size-[16px]" />
    </span>
  );
}
