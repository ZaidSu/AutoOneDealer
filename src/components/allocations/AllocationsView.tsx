"use client";
// Allocations: Board (drag cards between columns), List (grouped, with unit totals) and Dashboard (the numbers), and a
// side panel to add or change a request. Changes show at once and save in the background.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { deleteAllocationAction, moveAllocationAction, saveAllocationAction } from "@/app/actions";
import {
  allocationTotals, CATEGORIES, categoryStyle, dateRange, isDone, isOverdue, positionBetween, PRIORITIES, priorityStyle, SECTIONS,
  type Allocation, type AllocationInput, type SectionId,
} from "@/lib/allocations/rules";
import { labelColor } from "@/lib/utils/labelColors";

type Rep = { id: number; name: string };
type View = "board" | "list" | "dashboard";

export default function AllocationsView({ initial, reps, today, startView, startNew }: { initial: Allocation[]; reps: Rep[]; today: string; startView: View; startNew: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [view, setView] = useState<View>(startView);
  const [editing, setEditing] = useState<Allocation | "new" | null>(startNew ? "new" : null);
  const [newSection, setNewSection] = useState<SectionId>("customers");
  const [error, setError] = useState("");
  const [, start] = useTransition();
  useEffect(() => setItems(initial), [initial]);
  const repName = (id: number | null) => reps.find((r) => r.id === id)?.name ?? null;

  const bySection = useMemo(() => {
    const m = new Map<SectionId, Allocation[]>(SECTIONS.map((s) => [s.id, []]));
    for (const a of [...items].sort((x, y) => x.position - y.position || x.id - y.id)) m.get(a.section)?.push(a);
    return m;
  }, [items]);

  const changeView = (v: View) => {
    setView(v);
    const url = new URL(window.location.href);
    url.searchParams.set("view", v);
    url.searchParams.delete("new");
    window.history.replaceState(null, "", url.toString());
  };

  /** Move a card (drag and drop, or the check circle). Shows at once; puts it back if saving fails. */
  const move = (id: number, section: SectionId, beforeId: number | null, afterId: number | null) => {
    const before = items;
    const list = bySection.get(section) ?? [];
    const pos = (x: number | null) => list.find((a) => a.id === x)?.position ?? null;
    let position = positionBetween(pos(beforeId), pos(afterId));
    if (beforeId === null && afterId === null) position = positionBetween(list.filter((a) => a.id !== id).at(-1)?.position ?? null, null);
    setItems(items.map((a) => (a.id === id ? { ...a, section, position, doneAt: section === "done" ? (a.doneAt ?? Date.now()) : null } : a)));
    setError("");
    start(async () => {
      const r = await moveAllocationAction(id, section, beforeId, afterId);
      if (!r.ok) { setItems(before); setError(r.error); } else router.refresh();
    });
  };
  const toggleDone = (a: Allocation) => move(a.id, isDone(a) ? "progress" : "done", null, null);

  const quickAdd = async (section: SectionId, title: string) => {
    const r = await saveAllocationAction(null, { title, section });
    if (!r.ok) { setError(r.error); return false; }
    if (r.item) setItems((list) => [...list, r.item!]);
    setError("");
    router.refresh();
    return true;
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="View" className="segmented">
          {(["board", "list", "dashboard"] as View[]).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => changeView(v)}>{v === "board" ? "Board" : v === "list" ? "List" : "Dashboard"}</button>
          ))}
        </nav>
        <button type="button" className="btn btn-sm" onClick={() => { setNewSection("customers"); setEditing("new"); }}>
          <span aria-hidden className="text-lg leading-none">+</span> Add request
        </button>
      </div>
      {error && <p role="alert" className="mb-3 rounded-md bg-signal-soft px-3 py-2 text-[15px] font-medium text-signal">{error}</p>}

      {view === "board" && <Board bySection={bySection} today={today} repName={repName} onOpen={setEditing} onMove={move} onToggle={toggleDone} onQuickAdd={quickAdd} />}
      {view === "list" && <ListView bySection={bySection} today={today} repName={repName} onOpen={setEditing} onToggle={toggleDone} onAdd={(s) => { setNewSection(s); setEditing("new"); }} />}
      {view === "dashboard" && <Dashboard items={items} today={today} repName={repName} />}

      {editing && (
        <Editor
          item={editing === "new" ? null : editing} section={newSection} reps={reps} today={today}
          onClose={() => { setEditing(null); if (startNew) { const url = new URL(window.location.href); url.searchParams.delete("new"); window.history.replaceState(null, "", url.toString()); } }}
          onSaved={(saved) => { setItems((list) => (list.some((a) => a.id === saved.id) ? list.map((a) => (a.id === saved.id ? saved : a)) : [...list, saved])); setEditing(null); router.refresh(); }}
          onDeleted={(id) => { setItems((list) => list.filter((a) => a.id !== id)); setEditing(null); router.refresh(); }}
        />
      )}
    </div>
  );
}

// ---------- Small pieces shared by the views ----------

function Check({ done, onClick, label }: { done: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={label} aria-pressed={done}
      className={`grid size-[18px] shrink-0 place-items-center rounded-full border transition-colors ${done ? "border-[#3c8f68] bg-[#3c8f68] text-white" : "border-[#9a9b9d] text-transparent hover:border-[#3c8f68] hover:text-[#3c8f68]"}`}>
      <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8.5l2.5 2.5L12 5.5" /></svg>
    </button>
  );
}
const Priority = ({ id }: { id: string }) => { const p = priorityStyle(id); return <span className="pill" style={{ background: p.bg, color: p.fg }}>{p.label}</span>; };
const Category = ({ id }: { id: string | null }) => { if (!id) return null; const c = categoryStyle(id); return <span className="pill" style={{ background: c.bg, color: c.fg }}>{id}</span>; };
function Person({ name, size = 24 }: { name: string | null; size?: number }) {
  if (!name) return (
    <span aria-label="No one assigned" title="No one assigned" className="grid shrink-0 place-items-center rounded-full border border-dashed border-[#9a9b9d] text-[#9a9b9d]" style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="9" r="3.5" /><path d="M5.5 19c1-3.3 3.5-5 6.5-5s5.5 1.7 6.5 5" /></svg>
    </span>
  );
  const c = labelColor(name);
  return <span title={name} className="grid shrink-0 place-items-center rounded-full text-[11px] font-semibold" style={{ width: size, height: size, background: c.bg, color: c.fg }}>{name.slice(0, 2).toUpperCase()}</span>;
}

// ---------- Board ----------

function Board({ bySection, today, repName, onOpen, onMove, onToggle, onQuickAdd }: {
  bySection: Map<SectionId, Allocation[]>; today: string; repName: (id: number | null) => string | null;
  onOpen: (a: Allocation) => void; onMove: (id: number, s: SectionId, before: number | null, after: number | null) => void;
  onToggle: (a: Allocation) => void; onQuickAdd: (s: SectionId, title: string) => Promise<boolean>;
}) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [drop, setDrop] = useState<{ section: SectionId; index: number } | null>(null);

  const indexAt = (e: React.DragEvent, section: SectionId) => {
    // Positions count only the other cards (the one being dragged doesn't take a place).
    const cards = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[data-card]")].filter((c) => c.dataset.id !== String(dragId));
    const i = cards.findIndex((c) => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    return { section, index: i === -1 ? cards.length : i };
  };
  const finish = (section: SectionId) => {
    if (dragId === null || !drop) return;
    const list = (bySection.get(section) ?? []).filter((a) => a.id !== dragId);
    const before = list[drop.index - 1]?.id ?? null;
    const after = list[drop.index]?.id ?? null;
    onMove(dragId, section, before, after);
    setDragId(null); setDrop(null);
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10">
      <div className="flex min-w-max gap-4">
        {SECTIONS.map((s) => {
          const list = bySection.get(s.id) ?? [];
          const others = list.filter((a) => a.id !== dragId);
          return (
            <section key={s.id} aria-label={s.label} className="flex w-[268px] shrink-0 flex-col rounded-xl bg-[#f3f3f2] p-2"
              onDragOver={(e) => { if (dragId === null) return; e.preventDefault(); setDrop(indexAt(e, s.id)); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop((d) => (d?.section === s.id ? null : d)); }}
              onDrop={(e) => { e.preventDefault(); finish(s.id); }}>
              <h2 className="flex items-center gap-2 px-2 pb-2 pt-1 text-[15px] font-semibold">{s.label} <span className="font-normal text-muted">{list.length}</span></h2>
              <ul className="grid gap-2">
                {list.map((a) => (
                  <li key={a.id}>
                    {drop?.section === s.id && dragId !== a.id && others.indexOf(a) === drop.index && <span aria-hidden className="mb-2 block h-1 rounded-full bg-azure" />}
                    <article data-card data-id={a.id} draggable onDragStart={(e) => { setDragId(a.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(a.id)); }}
                      onDragEnd={() => { setDragId(null); setDrop(null); }}
                      onClick={() => onOpen(a)} onKeyDown={(e) => { if (e.key === "Enter") onOpen(a); }} tabIndex={0} role="button" aria-label={`${a.title}. Open to change it.`}
                      className={`cursor-pointer rounded-lg border border-line bg-white p-3 shadow-[0_1px_2px_rgba(30,31,33,0.06)] transition-shadow hover:border-[#d5d5d4] hover:shadow-[0_3px_10px_-4px_rgba(30,31,33,0.25)] ${dragId === a.id ? "opacity-40" : ""}`}>
                      <div className="flex items-start gap-2">
                        <span className="pt-0.5"><Check done={isDone(a)} onClick={() => onToggle(a)} label={isDone(a) ? "Mark not done" : "Mark done"} /></span>
                        <h3 className={`text-[15px] leading-snug ${isDone(a) ? "text-muted" : ""}`}>{a.title}</h3>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-[26px]">
                        <Priority id={a.priority} />
                        <Category id={a.category} />
                        {a.units !== null && <span className="pill bg-transparent px-1 text-muted" title="Units">{a.units}</span>}
                      </div>
                      <div className="mt-2.5 flex items-center gap-2 pl-[26px] text-[13px]">
                        <Person name={repName(a.assigneeId)} />
                        <span className={isOverdue(a, today) ? "font-medium text-signal" : "text-muted"}>{dateRange(a.startDate, a.dueDate, today)}</span>
                      </div>
                    </article>
                  </li>
                ))}
                {drop?.section === s.id && drop.index >= others.length && <li aria-hidden><span className="block h-1 rounded-full bg-azure" /></li>}
              </ul>
              <QuickAdd onAdd={(title) => onQuickAdd(s.id, title)} />
            </section>
          );
        })}
      </div>
    </div>
  );
}

function QuickAdd({ onAdd }: { onAdd: (title: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (title.trim().length < 2 || busy) return;
    setBusy(true);
    if (await onAdd(title.trim())) { setTitle(""); }
    setBusy(false);
  };
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-2 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[15px] text-muted hover:bg-black/[0.04] hover:text-ink"><span aria-hidden className="text-lg leading-none">+</span> Add task</button>;
  return (
    <div className="mt-2 rounded-lg border border-azure bg-white p-2">
      <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name, like Camry overstock resolution" aria-label="New request name"
        onKeyDown={(e) => { if (e.key === "Enter") submit(); if (e.key === "Escape") { setOpen(false); setTitle(""); } }}
        className="w-full bg-transparent px-1 py-1 text-[15px] outline-none" maxLength={140} />
      <div className="mt-1 flex gap-2">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || title.trim().length < 2} onClick={submit}>{busy ? "Adding…" : "Add"}</button>
        <button type="button" className="btn btn-sm" onClick={() => { setOpen(false); setTitle(""); }}>Cancel</button>
      </div>
    </div>
  );
}

// ---------- List ----------

function ListView({ bySection, today, repName, onOpen, onToggle, onAdd }: {
  bySection: Map<SectionId, Allocation[]>; today: string; repName: (id: number | null) => string | null;
  onOpen: (a: Allocation) => void; onToggle: (a: Allocation) => void; onAdd: (s: SectionId) => void;
}) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[820px] border-collapse text-left text-[15px]">
        <thead>
          <tr className="border-b border-line text-[13px] text-muted">
            <th className="px-4 py-2 font-medium">Name</th>
            <th className="w-44 border-l border-line px-3 py-2 font-medium">Assignee</th>
            <th className="w-40 border-l border-line px-3 py-2 font-medium">Due date</th>
            <th className="w-32 border-l border-line px-3 py-2 font-medium">Priority level</th>
            <th className="w-36 border-l border-line px-3 py-2 font-medium">Vehicle category</th>
            <th className="w-28 border-l border-line px-3 py-2 text-right font-medium">Units count</th>
          </tr>
        </thead>
        {SECTIONS.map((s) => {
          const list = bySection.get(s.id) ?? [];
          const units = list.reduce((n, a) => n + (a.units ?? 0), 0);
          const isClosed = closed[s.id];
          return (
            <tbody key={s.id}>
              <tr>
                <td colSpan={6} className="px-2 pb-1 pt-4">
                  <button type="button" onClick={() => setClosed({ ...closed, [s.id]: !isClosed })} aria-expanded={!isClosed} className="flex items-center gap-1.5 rounded px-2 py-1 text-base font-semibold hover:bg-paper">
                    <span aria-hidden className={`text-xs transition-transform ${isClosed ? "-rotate-90" : ""}`}>▼</span> {s.label} <span className="font-normal text-muted">{list.length}</span>
                  </button>
                </td>
              </tr>
              {!isClosed && list.map((a) => (
                <tr key={a.id} onClick={() => onOpen(a)} className="cursor-pointer border-t border-line hover:bg-[#fafaf9]">
                  <td className="px-4 py-2">
                    <span className="flex items-center gap-2.5">
                      <Check done={isDone(a)} onClick={() => onToggle(a)} label={isDone(a) ? "Mark not done" : "Mark done"} />
                      <span className={isDone(a) ? "text-muted line-through decoration-[#b8b8b7]" : ""}>{a.title}</span>
                    </span>
                  </td>
                  <td className="border-l border-line px-3 py-2"><span className="flex items-center gap-2"><Person name={repName(a.assigneeId)} /><span className="truncate text-sm">{repName(a.assigneeId) ?? ""}</span></span></td>
                  <td className={`border-l border-line px-3 py-2 text-sm ${isOverdue(a, today) ? "font-medium text-signal" : ""}`}>{dateRange(a.startDate, a.dueDate, today)}</td>
                  <td className="border-l border-line px-3 py-2"><Priority id={a.priority} /></td>
                  <td className="border-l border-line px-3 py-2"><Category id={a.category} /></td>
                  <td className="border-l border-line px-3 py-2 text-right tabular-nums">{a.units ?? ""}</td>
                </tr>
              ))}
              {!isClosed && (
                <tr className="border-t border-line">
                  <td className="px-4 py-1.5"><button type="button" onClick={() => onAdd(s.id)} className="text-sm text-muted hover:text-ink">+ Add task</button></td>
                  <td colSpan={4} />
                  <td className="px-3 py-1.5 text-right text-sm text-muted"><span className="mr-2 text-xs">SUM</span><span className="font-medium tabular-nums text-ink">{units}</span></td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

// ---------- Dashboard ----------

function Dashboard({ items, today, repName }: { items: Allocation[]; today: string; repName: (id: number | null) => string | null }) {
  const t = allocationTotals(items, today);
  const maxSection = Math.max(1, ...t.bySection.map((s) => s.count));
  const maxAssignee = Math.max(1, ...t.byAssignee.map((a) => a.count));
  const pct = t.total ? t.completed / t.total : 0;
  const R = 52, C = 2 * Math.PI * R;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Widget title="Total completed" value={t.completed} />
        <Widget title="Total incomplete" value={t.incomplete} />
        <Widget title="Total overdue" value={t.overdue} red={t.overdue > 0} />
        <Widget title="Total requests" value={t.total} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Requests by column</h2>
          <div className="mt-4 flex h-48 items-end gap-6 border-b border-line px-2">
            {t.bySection.map((s) => (
              <div key={s.id} className="flex flex-1 flex-col items-center justify-end gap-1">
                <span className="text-sm tabular-nums">{s.count}</span>
                <span className="w-full max-w-14 rounded-t bg-[#8b8fe8]" style={{ height: `${Math.max(2, (s.count / maxSection) * 150)}px` }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-6 px-2 text-center text-[13px] text-muted">{t.bySection.map((s) => <span key={s.id} className="flex-1">{s.label}</span>)}</div>
        </section>
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">By completion</h2>
          <div className="mt-3 flex items-center justify-center gap-6">
            <svg viewBox="0 0 140 140" className="size-40" role="img" aria-label={`${t.completed} of ${t.total} completed`}>
              <circle cx="70" cy="70" r={R} fill="none" stroke="#c9cbf5" strokeWidth="18" />
              <circle cx="70" cy="70" r={R} fill="none" stroke="#5a5fd6" strokeWidth="18" strokeDasharray={`${pct * C} ${C}`} transform="rotate(-90 70 70)" strokeLinecap="butt" />
              <text x="70" y="77" textAnchor="middle" className="fill-ink text-[22px]">{t.total}</text>
            </svg>
            <ul className="grid gap-1.5 text-sm">
              <li className="flex items-center gap-2"><span className="size-3 rounded-sm bg-[#5a5fd6]" /> Completed {t.completed}</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded-sm bg-[#c9cbf5]" /> Not done {t.incomplete}</li>
            </ul>
          </div>
        </section>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Open requests by person</h2>
          {t.byAssignee.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing open.</p> : (
            <ul className="mt-3 grid gap-2.5">
              {t.byAssignee.map((a) => (
                <li key={String(a.assigneeId)} className="flex items-center gap-3">
                  <Person name={repName(a.assigneeId)} />
                  <span className="w-28 truncate text-sm">{repName(a.assigneeId) ?? "No one yet"}</span>
                  <span className="h-3 rounded-full bg-[#8b8fe8]" style={{ width: `${(a.count / maxAssignee) * 60}%` }} />
                  <span className="text-sm tabular-nums">{a.count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Units</h2>
          <p className="mt-2 text-5xl font-light tabular-nums">{t.units}</p>
          <p className="text-sm text-muted">in all requests · {t.openUnits} still open</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {t.byPriority.filter((p) => p.count).map((p) => <li key={p.id} className="pill" style={{ background: p.bg, color: p.fg }}>{p.label} {p.count}</li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}
function Widget({ title, value, red }: { title: string; value: number; red?: boolean }) {
  return (
    <section className="panel px-5 py-4 text-center">
      <h2 className="text-left text-sm font-medium">{title}</h2>
      <p className={`mt-2 text-5xl font-light tabular-nums ${red ? "text-signal" : ""}`}>{value}</p>
    </section>
  );
}

// ---------- Side panel: add or change a request ----------

function Editor({ item, section, reps, today, onClose, onSaved, onDeleted }: {
  item: Allocation | null; section: SectionId; reps: Rep[]; today: string;
  onClose: () => void; onSaved: (a: Allocation) => void; onDeleted: (id: number) => void;
}) {
  const [f, setF] = useState<AllocationInput>(() => item
    ? { title: item.title, section: item.section, priority: item.priority, category: item.category, units: item.units, startDate: item.startDate, dueDate: item.dueDate, assigneeId: item.assigneeId, notes: item.notes }
    : { title: "", section, priority: "medium", category: null, units: null, startDate: today, dueDate: null, assigneeId: null, notes: "" });
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLInputElement>("input")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const set = <K extends keyof AllocationInput>(k: K, v: AllocationInput[K]) => { setF({ ...f, [k]: v }); setMsg(""); };
  const save = () => start(async () => {
    const r = await saveAllocationAction(item?.id ?? null, f);
    if (!r.ok) { setMsg(r.error); return; }
    if (r.item) onSaved(r.item);
  });
  const remove = () => {
    if (!item || !window.confirm(`Delete "${item.title}"? This can't be undone.`)) return;
    start(async () => { const r = await deleteAllocationAction(item.id); if (!r.ok) setMsg(r.error); else onDeleted(item.id); });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div ref={panel} role="dialog" aria-modal aria-label={item ? "Change request" : "New request"} onClick={(e) => e.stopPropagation()}
        className="toast flex h-full w-full max-w-[540px] flex-col bg-white shadow-[-8px_0_30px_-10px_rgba(0,0,0,0.35)]">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          {item ? (
            <button type="button" onClick={() => set("section", f.section === "done" ? "progress" : "done")}
              className={`flex h-8 items-center gap-2 rounded-md px-3 text-sm font-medium ring-1 ${f.section === "done" ? "bg-go-soft text-go ring-go/30" : "text-ink ring-[#d5d5d4] hover:bg-paper"}`}>
              <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8.5l2.5 2.5L12 5.5" /></svg>
              {f.section === "done" ? "Completed" : "Mark complete"}
            </button>
          ) : <p className="font-semibold">New request</p>}
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-xl text-muted hover:bg-paper">×</button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <input value={f.title ?? ""} onChange={(e) => set("title", e.target.value)} maxLength={140} placeholder="Request name" aria-label="Name"
            className="w-full rounded-md px-2 py-1.5 text-2xl font-semibold outline-none ring-1 ring-transparent hover:ring-line focus:ring-azure" />
          <dl className="mt-4 grid grid-cols-[130px_minmax(0,1fr)] items-center gap-x-3 gap-y-3 text-[15px]">
            <dt className="text-muted">Column</dt>
            <dd><select className="input mt-0 h-9" value={f.section} onChange={(e) => set("section", e.target.value as SectionId)}>{SECTIONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></dd>
            <dt className="text-muted">Assignee</dt>
            <dd><select className="input mt-0 h-9" value={f.assigneeId ?? ""} onChange={(e) => set("assigneeId", e.target.value ? Number(e.target.value) : null)}>
              <option value="">No one yet</option>{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select></dd>
            <dt className="text-muted">Dates</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <input type="date" aria-label="Start date" className="input mt-0 h-9 w-40" value={f.startDate ?? ""} onChange={(e) => set("startDate", e.target.value || null)} />
              <span className="text-muted">to</span>
              <input type="date" aria-label="Due date" className="input mt-0 h-9 w-40" value={f.dueDate ?? ""} min={f.startDate ?? undefined} onChange={(e) => set("dueDate", e.target.value || null)} />
            </dd>
            <dt className="text-muted">Priority level</dt>
            <dd className="flex flex-wrap gap-1.5">
              {PRIORITIES.map((p) => (
                <button key={p.id} type="button" aria-pressed={f.priority === p.id} onClick={() => set("priority", p.id)}
                  className={`pill h-7 ring-2 ${f.priority === p.id ? "ring-ink/70" : "ring-transparent opacity-70 hover:opacity-100"}`} style={{ background: p.bg, color: p.fg }}>{p.label}</button>
              ))}
            </dd>
            <dt className="text-muted">Vehicle category</dt>
            <dd className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button key={c.id} type="button" aria-pressed={f.category === c.id} onClick={() => set("category", f.category === c.id ? null : c.id)}
                  className={`pill h-7 ring-2 ${f.category === c.id ? "ring-ink/70" : "ring-transparent opacity-70 hover:opacity-100"}`} style={{ background: c.bg, color: c.fg }}>{c.id}</button>
              ))}
            </dd>
            <dt className="text-muted">Units count</dt>
            <dd><input className="input mt-0 h-9 w-28" inputMode="numeric" value={f.units ?? ""} onChange={(e) => set("units", e.target.value === "" ? null : (Number(e.target.value.replace(/\D/g, "")) as number))} placeholder="0" aria-label="Units count" /></dd>
          </dl>
          <label className="field mt-5">Notes
            <textarea className="input" rows={6} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} placeholder="Which cars, from where, who asked, anything to remember" />
          </label>
          {item && <p className="mt-3 text-sm text-faint">Added {new Date(item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}{item.createdBy ? ` by ${item.createdBy}` : ""}.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
          <button type="button" className="btn btn-primary" disabled={pending} onClick={save}>{pending ? "Saving…" : item ? "Save" : "Add request"}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          {item && <button type="button" className="btn ml-auto text-signal" disabled={pending} onClick={remove}>Delete</button>}
          {msg && <p role="alert" className="w-full text-sm font-medium text-signal">{msg}</p>}
        </div>
      </div>
    </div>
  );
}
