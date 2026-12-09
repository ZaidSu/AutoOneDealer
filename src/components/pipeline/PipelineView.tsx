"use client";
// The Customer Board: Board (drag a customer to another column, with a reason) and Dashboard (who did what, why deals
// died). "Followed up" on a card records who reached out and what happened. A time range at the top narrows both views.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { addPipelineAction, followedUpAction, movePipelineAction, pipelineHistoryAction, removePipelineAction, setPipelineRepAction } from "@/app/actions";
import {
  CAN_FOLLOW_UP, describeEvent, FOLLOW_UP_NOTES, isLeadOnly, isOverdue, pipelineTotals, QUICK_REASONS, RANGES, rangeStart, sortColumn, STAGES, stageStyle,
  type PipelineCard, type PipelineEvent, type RangeId, type StageId,
} from "@/lib/pipeline/rules";
import { displayName, formatPhone } from "@/lib/utils/format";
import { labelColor } from "@/lib/utils/labelColors";

type Rep = { id: number; name: string };
type View = "board" | "dashboard";
const SHOW = 40;

function ago(at: number | null, now = Date.now()): string {
  if (!at) return "";
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}
const nameOf = (c: Pick<PipelineCard, "name" | "phone">) => displayName(c.name) || (c.phone ? formatPhone(c.phone) : "Customer");

export default function PipelineView({ initial, events, reps, startView, startRange, startNew }: {
  initial: PipelineCard[]; events: PipelineEvent[]; reps: Rep[]; startView: View; startRange: RangeId; startNew: boolean;
}) {
  const router = useRouter();
  const [cards, setCards] = useState(initial);
  const [view, setView] = useState<View>(startView);
  const [range, setRange] = useState<RangeId>(startRange);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [move, setMove] = useState<{ key: string; to: StageId } | null>(null);
  const [follow, setFollow] = useState<string | null>(null);
  const [adding, setAdding] = useState(startNew);
  const [error, setError] = useState("");
  useEffect(() => setCards(initial), [initial]);
  const repName = (id: number | null) => reps.find((r) => r.id === id)?.name ?? null;
  const from = rangeStart(range);

  const setUrl = (k: string, v: string | null) => {
    const url = new URL(window.location.href);
    if (v === null) url.searchParams.delete(k); else url.searchParams.set(k, v);
    url.searchParams.delete("new");
    window.history.replaceState(null, "", url.toString());
  };
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return cards.filter((c) => c.enteredAt >= from && (!q || [c.name, c.vehicle, c.source, c.email].some((v) => String(v ?? "").toLowerCase().includes(q)) || (digits.length >= 3 && String(c.phone ?? "").includes(digits))));
  }, [cards, from, query]);
  const byStage = useMemo(() => new Map(STAGES.map((s) => [s.id, sortColumn(s.id, shown.filter((c) => c.stage === s.id))])), [shown]);
  const replace = (card: PipelineCard | null | undefined) => { if (card) setCards((list) => list.map((c) => (c.key === card.key ? card : c))); };
  const current = (key: string | null) => cards.find((c) => c.key === key) ?? null;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <nav data-tour="pipe-views" aria-label="View" className="segmented">
          {(["board", "dashboard"] as View[]).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setUrl("view", v === "board" ? null : v); }}>{v === "board" ? "Board" : "Dashboard"}</button>
          ))}
        </nav>
        <label className="flex items-center gap-2 text-sm text-muted">
          <span className="sr-only sm:not-sr-only">Showing</span>
          <select data-tour="pipe-range" value={range} onChange={(e) => { const r = e.target.value as RangeId; setRange(r); setUrl("range", r === "all" ? null : r); }}
            className="h-9 rounded-md border border-line bg-white px-2.5 text-[15px] font-medium text-ink">
            {RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        {view === "board" && <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a name, phone or car" aria-label="Find a customer on the board" className="input mt-0 h-9 w-full max-w-[16rem]" />}
        <button type="button" className="btn btn-primary btn-sm ml-auto" onClick={() => setAdding(true)}><span aria-hidden className="text-lg leading-none">+</span> Add customer</button>
      </div>
      {error && <p role="alert" className="mb-3 rounded-md bg-signal-soft px-3 py-2 text-[15px] font-medium text-signal">{error}</p>}

      {/* The counts at the top: how many in each column. */}
      <div data-tour="pipe-counts" className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {STAGES.map((s) => {
          const n = byStage.get(s.id)?.length ?? 0;
          const late = (byStage.get(s.id) ?? []).filter((c) => isOverdue(c)).length;
          return (
            <a key={s.id} href={`#col-${s.id}`} onClick={() => view !== "board" && setView("board")}
              className="rounded-lg border border-line bg-white px-3 py-2.5 hover:border-[#cfcfce]" style={{ borderTop: `3px solid ${s.color}` }}>
              <span className="block text-3xl font-light tabular-nums" style={{ color: n && (s.id === "urgent") ? s.color : undefined }}>{n}</span>
              <span className="block text-[13px] font-medium leading-tight">{s.id === "follow_up" ? "to follow up" : s.id === "urgent" ? "urgent follow-ups" : s.id === "appointment" ? "appointments" : s.label.toLowerCase()}</span>
              {late > 0 && <span className="mt-0.5 block text-xs font-semibold text-signal">{late} waiting too long</span>}
            </a>
          );
        })}
      </div>
      {range !== "all" && <p className="mb-3 text-sm text-muted">Showing customers who came in during the {RANGES.find((r) => r.id === range)!.label.toLowerCase()}.</p>}

      {view === "board"
        ? <Board byStage={byStage} repName={repName} onOpen={setOpen} onFollow={setFollow} onDrop={(key, to) => { const c = current(key); if (c && c.stage !== to) setMove({ key, to }); }} />
        : <Dashboard cards={cards} events={events} from={from} repName={repName} onOpen={setOpen} />}

      {open && current(open) && (
        <Panel card={current(open)!} reps={reps} onClose={() => setOpen(null)} onFollow={() => setFollow(open)} onMove={(to) => setMove({ key: open, to })}
          onChanged={(c) => { replace(c); router.refresh(); }} onRemoved={() => { setCards((l) => l.filter((c) => c.key !== open)); setOpen(null); router.refresh(); }} />
      )}
      {move && current(move.key) && (
        <MoveDialog card={current(move.key)!} to={move.to} onClose={() => setMove(null)}
          onDone={(c) => { replace(c); setMove(null); setError(""); router.refresh(); }} />
      )}
      {follow && current(follow) && (
        <FollowDialog card={current(follow)!} onClose={() => setFollow(null)} onDone={(c) => { replace(c); setFollow(null); router.refresh(); }} />
      )}
      {adding && <AddDialog reps={reps} onClose={() => { setAdding(false); if (startNew) setUrl("new", null); }} onDone={(c) => { if (c) setCards((l) => [c, ...l.filter((x) => x.key !== c.key)]); setAdding(false); router.refresh(); }} />}
    </div>
  );
}

// ---------- Small pieces ----------

/** A lead with no phone or email: a small capsule in the lead site's color saying where to answer them. */
function ReplyPill({ source }: { source: string | null }) {
  const cfs = /cars\s*for\s*sale|carsforsale/i.test(source ?? "");
  const site = cfs ? "CarsForSale" : source ?? "the lead site";
  return (
    <span className="mt-1.5 inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
      style={{ background: cfs ? "#c72931" : "#55524f" }} title="This lead came with no phone or email. Answer them on the site it came from.">
      <span className="truncate">Needs a reply on {site}</span>
    </span>
  );
}

function Person({ name, size = 22 }: { name: string | null; size?: number }) {
  if (!name) return <span aria-label="No salesperson" title="No salesperson" className="grid shrink-0 place-items-center rounded-full border border-dashed border-[#9a9b9d] text-[10px] text-[#9a9b9d]" style={{ width: size, height: size }}>?</span>;
  const c = labelColor(name);
  return <span title={name} className="grid shrink-0 place-items-center rounded-full text-[10px] font-semibold" style={{ width: size, height: size, background: c.bg, color: c.fg }}>{name.slice(0, 2).toUpperCase()}</span>;
}
function Chips({ options, value, onPick }: { options: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={value === o} onClick={() => onPick(o)}
          className={`rounded-full px-3 py-1 text-sm ring-1 transition-colors ${value === o ? "bg-ink text-white ring-ink" : "bg-white text-ink ring-[#d5d5d4] hover:bg-paper"}`}>{o}</button>
      ))}
    </div>
  );
}
function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    box.current?.querySelector<HTMLElement>("textarea, input")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[55] grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div ref={box} role="dialog" aria-modal aria-label={title} onClick={(e) => e.stopPropagation()} className="toast w-full max-w-lg rounded-xl bg-white text-ink shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-xl text-muted hover:bg-paper">×</button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">{footer}</div>
      </div>
    </div>
  );
}

// ---------- Board ----------

function Board({ byStage, repName, onOpen, onFollow, onDrop }: {
  byStage: Map<StageId, PipelineCard[]>; repName: (id: number | null) => string | null;
  onOpen: (key: string) => void; onFollow: (key: string) => void; onDrop: (key: string, to: StageId) => void;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<StageId | null>(null);
  const [more, setMore] = useState<Record<string, boolean>>({});
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10">
      <div data-tour="pipe-board" className="flex min-w-max gap-3">
        {STAGES.map((s) => {
          const list = byStage.get(s.id) ?? [];
          const visible = more[s.id] ? list : list.slice(0, SHOW);
          return (
            <section key={s.id} id={`col-${s.id}`} aria-label={s.label}
              className={`flex w-[270px] shrink-0 scroll-mt-20 flex-col rounded-xl p-2 transition-colors ${over === s.id ? "bg-[#e6eafc]" : "bg-[#f3f3f2]"}`}
              onDragOver={(e) => { if (!drag) return; e.preventDefault(); setOver(s.id); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); if (drag) onDrop(drag, s.id); setDrag(null); setOver(null); }}>
              <h2 className="px-2 pt-1 text-[15px] font-semibold">
                <span className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full" style={{ background: s.color }} />{s.label}<span className="ml-auto rounded-full px-2 text-sm font-semibold tabular-nums" style={{ background: s.soft, color: s.color }}>{list.length}</span></span>
              </h2>
              <p className="px-2 pb-2 text-xs text-muted">{s.note}</p>
              <ul className="grid grid-cols-1 gap-2">
                {visible.map((c) => {
                  const late = isOverdue(c);
                  const rep = repName(c.repId);
                  return (
                    <li key={c.key}>
                      <article draggable onDragStart={(e) => { setDrag(c.key); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.key); }}
                        onDragEnd={() => { setDrag(null); setOver(null); }}
                        onClick={() => onOpen(c.key)} onKeyDown={(e) => { if (e.key === "Enter") onOpen(c.key); }} tabIndex={0} role="button" aria-label={`${nameOf(c)}. Open to see more.`}
                        className={`cursor-pointer rounded-lg border bg-white p-3 shadow-[0_1px_2px_rgba(30,31,33,0.06)] transition-shadow hover:shadow-[0_3px_10px_-4px_rgba(30,31,33,0.25)] ${late ? "border-[#f1b8b8]" : "border-line"} ${drag === c.key ? "opacity-40" : ""}`}>
                        <div className="flex items-start gap-2">
                          <h3 className={`min-w-0 flex-1 truncate text-[15px] font-semibold ${c.stage === "dead" ? "text-muted" : ""}`}>{nameOf(c)}</h3>
                          <Person name={rep} />
                        </div>
                        {c.vehicle && <p className="truncate text-[13px] text-muted">{c.vehicle}</p>}
                        {isLeadOnly(c.key) && <ReplyPill source={c.source} />}
                        {c.reason && <p className={`mt-1.5 line-clamp-2 text-[13px] leading-snug ${c.stage === "dead" ? "text-[#55524f]" : "text-ink"}`}>&ldquo;{c.reason}&rdquo;</p>}
                        <p className="mt-1.5 text-xs text-muted">
                          {late ? <span className="font-semibold text-signal">Waiting {ago(Math.max(c.stageAt, c.lastFollowedAt ?? 0)).replace(" ago", "")}</span> : <>{c.movedBy && c.movedBy !== "AutoDash" ? `${c.movedBy} · ` : ""}{ago(c.stageAt)}</>}
                          {c.lastFollowedAt && <> · followed up {ago(c.lastFollowedAt)}{c.lastFollowedBy ? ` by ${c.lastFollowedBy}` : ""}</>}
                        </p>
                        {c.stage === "appointment" && c.nextVisit && <p className="mt-1.5 text-[13px] font-semibold text-[#b02a62]">Visit: {new Date(c.nextVisit).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" })}</p>}
                        {CAN_FOLLOW_UP.includes(c.stage) && (
                          <button type="button" onClick={(e) => { e.stopPropagation(); onFollow(c.key); }}
                            className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-[#eef6f1] text-sm font-semibold text-[#1f6b45] ring-1 ring-[#b9dfc9] hover:bg-[#e1f1e8]">
                            <span aria-hidden>✓</span> Followed up
                          </button>
                        )}
                      </article>
                    </li>
                  );
                })}
              </ul>
              {list.length > visible.length && <button type="button" onClick={() => setMore({ ...more, [s.id]: true })} className="mt-2 rounded-md px-2 py-1.5 text-sm font-medium text-azure hover:bg-black/[0.04]">Show {list.length - visible.length} more</button>}
              {list.length === 0 && <p className="px-2 py-3 text-center text-sm text-faint">Nobody here</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Dashboard ----------

function Dashboard({ cards, events, from, repName, onOpen }: { cards: PipelineCard[]; events: PipelineEvent[]; from: number; repName: (id: number | null) => string | null; onOpen: (key: string) => void }) {
  const [who, setWho] = useState("");
  const t = pipelineTotals(cards, events, from, repName);
  const feed = events.filter((e) => e.at >= from && (!who || e.by === who)).slice(0, 150);
  const people = [...new Set(events.map((e) => e.by).filter((b): b is string => Boolean(b)))].sort();
  const maxDead = Math.max(1, ...t.deadReasons.map((d) => d.count));
  const maxStage = Math.max(1, ...t.byStage.map((s) => s.count));
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Widget title="New customers" value={t.added} />
        <Widget title="Follow-ups done" value={t.followUps} />
        <Widget title="Purchased" value={t.purchased} good />
        <Widget title="Dead deals" value={t.dead} />
        <Widget title="Waiting too long now" value={t.overdue} warn={t.overdue > 0} note="New or Follow up over a day, Urgent over 4 hours" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Who did what</h2>
          <p className="text-sm text-muted">Follow-ups and moves by each person on the team.</p>
          {t.people.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing yet in this time range.</p> : (
            <table className="mt-3 w-full text-left text-[15px]">
              <thead className="text-[13px] text-muted"><tr><th className="py-1.5 font-medium">Person</th><th className="py-1.5 text-right font-medium">Followed up</th><th className="py-1.5 text-right font-medium">Moved</th><th className="py-1.5 text-right font-medium">Purchased</th><th className="py-1.5 text-right font-medium">Dead</th></tr></thead>
              <tbody>
                {t.people.map((p) => (
                  <tr key={p.name} className="border-t border-line">
                    <td className="py-2"><span className="flex items-center gap-2"><Person name={p.name} />{p.name}</span></td>
                    <td className="py-2 text-right font-semibold tabular-nums">{p.followUps}</td>
                    <td className="py-2 text-right tabular-nums">{p.moves}</td>
                    <td className="py-2 text-right tabular-nums text-go">{p.purchased || ""}</td>
                    <td className="py-2 text-right tabular-nums text-muted">{p.dead || ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Why deals died</h2>
          {t.deadReasons.length === 0 ? <p className="mt-3 text-sm text-muted">No dead deals in this time range.</p> : (
            <ul className="mt-3 grid gap-2">
              {t.deadReasons.slice(0, 8).map((d) => (
                <li key={d.reason} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 text-sm">
                  <span className="truncate">{d.reason}</span><span className="tabular-nums font-semibold">{d.count}</span>
                  <span className="col-span-2 mt-0.5 h-2 rounded-full bg-[#ece9e6]"><span className="block h-full rounded-full bg-[#8a8784]" style={{ width: `${(d.count / maxDead) * 100}%` }} /></span>
                </li>
              ))}
            </ul>
          )}
          {t.closeRate !== null && <p className="mt-4 text-sm text-muted">Of the deals that ended, <span className="font-semibold text-ink">{t.closeRate}%</span> bought.</p>}
        </section>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Where customers are now</h2>
          <ul className="mt-3 grid gap-2">
            {t.byStage.map((s) => (
              <li key={s.id} className="grid grid-cols-[8.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-sm">
                <span>{s.label}</span>
                <span className="h-3 rounded-full bg-[#f1f1f0]"><span className="block h-full rounded-full" style={{ width: `${(s.count / maxStage) * 100}%`, background: s.color }} /></span>
                <span className="text-right font-semibold tabular-nums">{s.count}</span>
              </li>
            ))}
          </ul>
          {t.reps.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-semibold">By salesperson</h3>
              <ul className="mt-2 grid gap-1.5 text-sm">
                {t.reps.map((r) => <li key={String(r.repId)} className="flex items-center gap-2"><Person name={r.name} /><span className="flex-1 truncate">{r.name ?? "No salesperson yet"}</span><span className="tabular-nums text-muted">{r.open} open</span>{r.purchased > 0 && <span className="tabular-nums font-semibold text-go">{r.purchased} bought</span>}</li>)}
              </ul>
            </>
          )}
        </section>
        <section className="panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">What happened</h2>
            <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Only show one person" className="h-8 rounded-md border border-line bg-white px-2 text-sm">
              <option value="">Everyone</option>{people.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          {feed.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing in this time range.</p> : (
            <ul className="mt-2 max-h-[420px] divide-y divide-line overflow-y-auto">
              {feed.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => onOpen(e.key)} className="flex w-full items-start gap-2 px-1 py-2 text-left hover:bg-paper">
                    <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: e.kind === "followed_up" ? "#2f9e44" : e.toStage ? stageStyle(e.toStage).color : "#999" }} />
                    <span className="min-w-0 flex-1 text-sm">{describeEvent(e)}</span>
                    <span className="shrink-0 text-xs text-muted">{ago(e.at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
function Widget({ title, value, warn, good, note }: { title: string; value: number; warn?: boolean; good?: boolean; note?: string }) {
  return (
    <section className="panel px-4 py-3">
      <h2 className="text-sm font-medium">{title}</h2>
      <p className={`mt-1 text-4xl font-light tabular-nums ${warn ? "text-signal" : good ? "text-go" : ""}`}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
    </section>
  );
}

// ---------- Side panel: one customer ----------

function Panel({ card, reps, onClose, onFollow, onMove, onChanged, onRemoved }: {
  card: PipelineCard; reps: Rep[]; onClose: () => void; onFollow: () => void; onMove: (to: StageId) => void;
  onChanged: (c: PipelineCard | null | undefined) => void; onRemoved: () => void;
}) {
  const [history, setHistory] = useState<PipelineEvent[] | null>(null);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const s = stageStyle(card.stage);
  useEffect(() => {
    let live = true;
    pipelineHistoryAction(card.key).then((r) => { if (live) setHistory(r.ok ? r.events : []); });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => { live = false; window.removeEventListener("keydown", onKey); };
  }, [card.key, card.stageAt, card.lastFollowedAt, onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div role="dialog" aria-modal aria-label={nameOf(card)} onClick={(e) => e.stopPropagation()} className="toast flex h-full w-full max-w-[520px] flex-col bg-white text-ink shadow-[-8px_0_30px_-10px_rgba(0,0,0,0.35)]">
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-2xl font-semibold">{nameOf(card)}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
              <span className="pill" style={{ background: s.soft, color: s.color }}>{s.label}</span>
              <span className="text-muted">since {ago(card.stageAt)}{card.movedBy ? ` · ${card.movedBy}` : ""}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-xl text-muted hover:bg-paper">×</button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {card.reason && <p className="rounded-lg bg-paper px-3 py-2 text-[15px]">&ldquo;{card.reason}&rdquo;</p>}
          {isLeadOnly(card.key) && (
            <p className="mt-3 rounded-lg border border-[#f0d9a8] bg-[#fdf6e3] px-3 py-2 text-sm">
              This lead came with no phone or email, so the AI can&apos;t text or email them.{" "}
              {card.link ? <a href={card.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-azure hover:underline">Reply to them on {card.source ?? "the lead site"}</a> : "Answer them on the site the lead came from."}
            </p>
          )}
          <dl className="mt-4 grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-[15px]">
            <dt className="text-muted">Phone</dt>
            <dd>{card.phone ? <span className="flex flex-wrap gap-3"><a className="font-medium text-azure hover:underline" href={`tel:+1${card.phone}`}>{formatPhone(card.phone)}</a>{!isLeadOnly(card.key) && <Link className="text-azure hover:underline" href={`/customers/${encodeURIComponent(card.key)}`}>Text them</Link>}</span> : <span className="text-faint">None</span>}</dd>
            {card.email && <><dt className="text-muted">Email</dt><dd className="truncate">{card.email}</dd></>}
            <dt className="text-muted">Car</dt><dd>{card.vehicle ?? <span className="text-faint">Not known yet</span>}</dd>
            <dt className="text-muted">Came from</dt><dd>{card.source ?? <span className="text-faint">Not known</span>}</dd>
            <dt className="text-muted">Came in</dt><dd>{new Date(card.enteredAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" })}</dd>
            {!isLeadOnly(card.key) && <><dt className="text-muted">Salesperson</dt>
            <dd>
              <select className="input mt-0 h-9" value={card.repId ?? ""} disabled={pending}
                onChange={(e) => { const id = e.target.value ? Number(e.target.value) : null; start(async () => { const r = await setPipelineRepAction(card.key, id); if (r.ok) onChanged(r.card); else setMsg(r.error); }); }}>
                <option value="">No one yet</option>{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </dd></>}
            <dt className="text-muted">Followed up</dt><dd>{card.followUps ? `${card.followUps} time${card.followUps === 1 ? "" : "s"}, last ${ago(card.lastFollowedAt)}${card.lastFollowedBy ? ` by ${card.lastFollowedBy}` : ""}` : "Not yet"}</dd>
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={onFollow}>✓ Followed up</button>
            {isLeadOnly(card.key)
              ? card.link && <a href={card.link} target="_blank" rel="noopener noreferrer" className="btn btn-sm">Reply on {card.source ?? "the lead site"}</a>
              : <Link href={`/customers/${encodeURIComponent(card.key)}`} className="btn btn-sm">Open customer</Link>}
          </div>
          <h3 className="mt-6 text-sm font-semibold uppercase tracking-wide text-muted">Move to</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {STAGES.filter((x) => x.id !== card.stage).map((x) => (
              <button key={x.id} type="button" onClick={() => onMove(x.id)} className="h-8 rounded-md px-3 text-sm font-medium ring-1 ring-[#d5d5d4] hover:bg-paper">
                <span aria-hidden className="mr-1.5 inline-block size-2 rounded-full align-middle" style={{ background: x.color }} />{x.label}
              </button>
            ))}
          </div>
          <h3 className="mt-6 text-sm font-semibold uppercase tracking-wide text-muted">History</h3>
          {history === null ? <p className="mt-2 text-sm text-muted">Loading…</p> : history.length === 0 ? <p className="mt-2 text-sm text-muted">Nothing yet.</p> : (
            <ol className="mt-2 grid gap-2.5 border-l-2 border-line pl-4">
              {[...history].reverse().map((e) => (
                <li key={e.id} className="relative text-sm">
                  <span aria-hidden className="absolute -left-[21px] top-1.5 size-2.5 rounded-full ring-2 ring-white" style={{ background: e.kind === "followed_up" ? "#2f9e44" : e.toStage ? stageStyle(e.toStage).color : "#999" }} />
                  <p>{describeEvent(e, false)}</p>
                  <p className="text-xs text-muted">{new Date(e.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" })}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
          <button type="button" className="btn btn-sm text-signal" disabled={pending}
            onClick={() => { if (!window.confirm(`Take ${nameOf(card)} off the Customer Board? Their texts, emails and customer page stay.`)) return; start(async () => { const r = await removePipelineAction(card.key); if (r.ok) onRemoved(); else setMsg(r.error); }); }}>Take off the board</button>
          {msg && <p role="alert" className="text-sm font-medium text-signal">{msg}</p>}
        </div>
      </div>
    </div>
  );
}

// ---------- Dialogs ----------

function MoveDialog({ card, to, onClose, onDone }: { card: PipelineCard; to: StageId; onClose: () => void; onDone: (c: PipelineCard | null | undefined) => void }) {
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const s = stageStyle(to);
  const save = () => start(async () => { const r = await movePipelineAction(card.key, to, reason); if (!r.ok) setMsg(r.error); else onDone(r.card); });
  return (
    <Modal title={`Move ${nameOf(card)} to ${s.label}`} onClose={onClose}
      footer={<><button type="button" className="btn btn-primary" disabled={pending} onClick={save}>{pending ? "Saving…" : `Move to ${s.label}`}</button><button type="button" className="btn" onClick={onClose}>Cancel</button>{msg && <p role="alert" className="w-full text-sm font-medium text-signal">{msg}</p>}</>}>
      <p className="mb-2 text-[15px] font-medium">{to === "dead" ? "Why is it a dead deal?" : "Why? (everyone will see this)"}</p>
      <Chips options={QUICK_REASONS[to]} value={reason} onPick={(v) => { setReason(v); setMsg(""); }} />
      <textarea className="input mt-3" rows={2} value={reason} onChange={(e) => { setReason(e.target.value); setMsg(""); }} placeholder={to === "dead" ? "For example: doesn't want a rebuilt title" : "Or type it here"} maxLength={300} />
    </Modal>
  );
}

function FollowDialog({ card, onClose, onDone }: { card: PipelineCard; onClose: () => void; onDone: (c: PipelineCard | null | undefined) => void }) {
  const [note, setNote] = useState("");
  const [to, setTo] = useState<StageId | "">("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const r = await followedUpAction(card.key, note, to || null, to ? reason || note : null);
    if (!r.ok) setMsg(r.error); else onDone(r.card);
  });
  const options: { id: StageId | ""; label: string }[] = [
    { id: "", label: `Stay in ${stageStyle(card.stage).label}` },
    ...STAGES.filter((s) => s.id !== card.stage).map((s) => ({ id: s.id as StageId, label: s.label })),
  ];
  return (
    <Modal title={`Followed up with ${nameOf(card)}`} onClose={onClose}
      footer={<><button type="button" className="btn btn-primary" disabled={pending} onClick={save}>{pending ? "Saving…" : "Save"}</button><button type="button" className="btn" onClick={onClose}>Cancel</button>{msg && <p role="alert" className="w-full text-sm font-medium text-signal">{msg}</p>}</>}>
      <p className="mb-2 text-[15px] font-medium">What happened?</p>
      <Chips options={FOLLOW_UP_NOTES} value={note} onPick={(v) => { setNote(v); setMsg(""); }} />
      <textarea className="input mt-3" rows={2} value={note} onChange={(e) => { setNote(e.target.value); setMsg(""); }} placeholder="Or type it: what they said, what's next" maxLength={300} />
      <p className="mb-2 mt-5 text-[15px] font-medium">Where do they go now?</p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {options.map((o) => {
          const st = o.id ? stageStyle(o.id) : null;
          return (
            <label key={o.id || "stay"} className={`flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm ring-1 ${to === o.id ? "bg-paper ring-ink/60" : "ring-[#d5d5d4] hover:bg-paper"}`}>
              <input type="radio" name="where" checked={to === o.id} onChange={() => { setTo(o.id); setReason(""); setMsg(""); }} />
              {st && <span aria-hidden className="size-2 rounded-full" style={{ background: st.color }} />}{o.label}
            </label>
          );
        })}
      </div>
      {to === "dead" && (
        <div className="mt-4">
          <p className="mb-2 text-[15px] font-medium">Why is it a dead deal?</p>
          <Chips options={QUICK_REASONS.dead} value={reason} onPick={(v) => { setReason(v); setMsg(""); }} />
          <input className="input mt-3" value={reason} onChange={(e) => { setReason(e.target.value); setMsg(""); }} placeholder="Or type it here" maxLength={300} />
        </div>
      )}
    </Modal>
  );
}

function AddDialog({ reps, onClose, onDone }: { reps: Rep[]; onClose: () => void; onDone: (c: PipelineCard | null | undefined) => void }) {
  const [f, setF] = useState({ name: "", phone: "", vehicle: "", repId: "" as string, stage: "follow_up" as StageId, reason: "" });
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f, v: string) => { setF({ ...f, [k]: v }); setMsg(""); };
  const save = () => start(async () => {
    const r = await addPipelineAction({ ...f, repId: f.repId ? Number(f.repId) : null });
    if (!r.ok) setMsg(r.error); else onDone(r.card);
  });
  return (
    <Modal title="Add a customer" onClose={onClose}
      footer={<><button type="button" className="btn btn-primary" disabled={pending} onClick={save}>{pending ? "Adding…" : "Add"}</button><button type="button" className="btn" onClick={onClose}>Cancel</button>{msg && <p role="alert" className="w-full text-sm font-medium text-signal">{msg}</p>}</>}>
      <p className="mb-3 text-sm text-muted">For someone who walked in or called. New leads and texts are added by themselves.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">Name<input className="input" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Ana Ruiz" /></label>
        <label className="field">Phone<input className="input" inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="(214) 555-0123" /></label>
        <label className="field">Car<input className="input" value={f.vehicle} onChange={(e) => set("vehicle", e.target.value)} placeholder="2021 Honda Accord" /></label>
        <label className="field">Salesperson<select className="input" value={f.repId} onChange={(e) => set("repId", e.target.value)}><option value="">No one yet</option>{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        <label className="field sm:col-span-2">Column<select className="input" value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value as StageId, reason: "" })}>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      </div>
      <p className="mb-2 mt-4 text-[15px] font-medium">Why?</p>
      <Chips options={f.stage === "follow_up" ? ["Walked in", "Called in", "Referral", "Came back"] : QUICK_REASONS[f.stage]} value={f.reason} onPick={(v) => set("reason", v)} />
      <input className="input mt-3" value={f.reason} onChange={(e) => set("reason", e.target.value)} placeholder="Or type it here" maxLength={300} />
    </Modal>
  );
}
