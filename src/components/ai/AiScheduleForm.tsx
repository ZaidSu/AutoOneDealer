"use client";
import { useState, useTransition } from "react";
import { saveAiScheduleAction } from "@/app/actions";

const DAYS = [["Mon", 1], ["Tue", 2], ["Wed", 3], ["Thu", 4], ["Fri", 5], ["Sat", 6], ["Sun", 7]] as const;
const input = "h-10 rounded-md border border-line bg-white px-2.5 text-[15px] text-ink disabled:opacity-60";

/** Which days the AI works and from what time to what time (Dallas time). Replies and texts go out only then. */
export default function AiScheduleForm({ initial, canChange, today }: { initial: { days: number[]; from: string; to: string; closed?: string[] }; canChange: boolean; today: string }) {
  const [days, setDays] = useState<number[]>(initial.days);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [closed, setClosed] = useState<string[]>((initial.closed ?? []).filter((d) => d >= today)); // days that already passed are dropped
  const [pick, setPick] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const toggle = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()));
  const add = (d: string) => { if (d && d >= today) setClosed((cur) => [...new Set([...cur, d])].sort()); setPick(""); };
  const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <div className="space-y-4">
      <fieldset disabled={!canChange || pending}>
        <legend className="mb-2 text-sm text-muted">Days the AI works</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map(([label, n]) => (
            <button key={n} type="button" aria-pressed={days.includes(n)} onClick={() => toggle(n)}
              className={`h-10 min-w-14 rounded-md border px-3 text-[15px] font-semibold transition-colors disabled:opacity-60 ${days.includes(n) ? "border-graphite bg-graphite text-white" : "border-line bg-white text-ink"}`}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <label className="text-sm text-muted">From
          <input type="time" value={from} disabled={!canChange || pending} onChange={(e) => setFrom(e.target.value)} className={`${input} ml-2`} />
        </label>
        <label className="text-sm text-muted">To
          <input type="time" value={to} disabled={!canChange || pending} onChange={(e) => setTo(e.target.value)} className={`${input} ml-2`} />
        </label>
        <button type="button" className="btn" disabled={!canChange || pending}
          onClick={() => start(async () => { const r = await saveAiScheduleAction({ days, from, to, closed }); setMsg(r.ok ? { ok: true, text: r.message ?? "Saved" } : { ok: false, text: r.error }); })}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
      <div className="border-t border-line pt-4">
        <p className="text-sm font-semibold text-ink">Closed days <span className="font-normal text-muted">(holidays or a day off: the AI doesn&apos;t work at all on these)</span></p>
        <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2">
          <label className="text-sm text-muted">Pick a day
            <input type="date" value={pick} min={today} disabled={!canChange || pending} onChange={(e) => setPick(e.target.value)} className={`${input} ml-2`} />
          </label>
          <button type="button" className="btn btn-sm" disabled={!canChange || pending || !pick} onClick={() => add(pick)}>Add day</button>
          <button type="button" className="btn btn-sm" disabled={!canChange || pending || closed.includes(today)} onClick={() => add(today)}>Closed today</button>
        </div>
        {closed.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {closed.map((d) => (
              <li key={d} className="inline-flex items-center gap-2 rounded-full bg-paper py-1 pl-3 pr-1.5 text-[15px] font-medium ring-1 ring-line">
                {nice(d)}{d === today ? " (today)" : ""}
                <button type="button" aria-label={`Remove ${nice(d)}`} disabled={!canChange || pending} onClick={() => setClosed((cur) => cur.filter((x) => x !== d))} className="grid size-6 place-items-center rounded-full text-muted hover:bg-white hover:text-signal">×</button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-muted">No closed days picked.</p>}
        <p className="mt-2 text-sm text-muted">Press Save to apply. Customers who write on a closed day get their reply the next day the AI works.</p>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-go" : "text-signal"}`}>{msg.text}</p>}
    </div>
  );
}
