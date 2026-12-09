"use client";
import { useState, useTransition } from "react";
import { saveCheckInSettingsAction } from "@/app/actions";

/** On/off, and how many days the AI waits before each of its two follow-ups. */
export default function CheckInSettings({ initial, canChange }: { initial: { on: boolean; firstDays: number; secondDays: number }; canChange: boolean }) {
  const [on, setOn] = useState(initial.on);
  const [first, setFirst] = useState(String(initial.firstDays));
  const [second, setSecond] = useState(String(initial.secondDays));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const save = (nextOn: boolean) => start(async () => {
    const r = await saveCheckInSettingsAction(nextOn, Number(first), Number(second));
    if (r.ok) setOn(nextOn);
    setMsg(r.ok ? { ok: true, text: r.message ?? "Saved" } : { ok: false, text: r.error });
  });
  const input = "ml-2 h-10 w-20 rounded-md border border-line bg-white px-2.5 text-[15px] text-ink";
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" role="switch" aria-checked={on} aria-label="Follow up when a customer goes quiet" disabled={!canChange || pending} onClick={() => save(!on)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-go" : "bg-graphite-3/30"} disabled:opacity-60`}>
          <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
        </button>
        <label className="text-sm text-muted">First follow-up after (days)
          <input type="number" min={1} max={14} value={first} disabled={!canChange || pending} onChange={(e) => { setFirst(e.target.value); setMsg(null); }} className={input} />
        </label>
        <label className="text-sm text-muted">Second one, days after that
          <input type="number" min={1} max={14} value={second} disabled={!canChange || pending} onChange={(e) => { setSecond(e.target.value); setMsg(null); }} className={input} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-red" disabled={!canChange || pending} onClick={() => save(on)}>{pending ? "Saving…" : "Save"}</button>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-go" : "text-signal"}`}>{msg.text}</p>}
      </div>
    </div>
  );
}
