"use client";
// "What's happening today": who the AI talked to since 6 PM yesterday (click one to read the texts and emails back and
// forth), and the appointments coming up with each salesperson as a colored label.
import Link from "next/link";
import { useMemo, useState } from "react";
import TextThread from "@/components/customers/TextThread";
import type { TodayConversation } from "@/lib/today";
import { formatPhone } from "@/lib/utils/format";
import { labelColor } from "@/lib/utils/labelColors";

export type TodayAppointment = { id: number; name: string; phone: string | null; vehicle: string | null; repName: string | null; customerKey: string | null; startsAt: number; status: string };
type Filter = "all" | "review" | "texts" | "emails";

const TZ = "America/Chicago";
const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
const dayName = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: TZ });
const dayKey = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(ms);

function ago(ms: number, now: number) {
  const m = Math.max(0, Math.round((now - ms) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return time.format(ms);
}

export function RepLabel({ name }: { name: string | null }) {
  if (!name) return <span className="pill bg-paper text-muted">No salesperson</span>;
  const c = labelColor(name);
  return <span className="pill" style={{ background: c.bg, color: c.fg }}>{name}</span>;
}

export default function TodayView({ now, me, conversations, totals, appointments }: {
  now: number; me: string;
  conversations: TodayConversation[];
  totals: { aiTexts: number; aiEmails: number; waiting: number; people: number };
  appointments: TodayAppointment[];
}) {
  const [filter, setFilter] = useState<Filter>(totals.waiting ? "review" : "all");
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = useMemo(() => conversations.filter((c) =>
    filter === "all" ? true : filter === "review" ? c.waiting > 0 : filter === "texts" ? c.aiTexts + c.theirTexts > 0 : c.emails.length > 0), [conversations, filter]);
  const today = dayKey(now);
  const todaysVisits = appointments.filter((a) => dayKey(a.startsAt) === today).length;
  const nextId = appointments.find((a) => a.startsAt >= now - 15 * 60_000 && a.status === "scheduled")?.id;
  const first = me.split(" ")[0];

  return (
    <div className="grid gap-6">
      {/* The numbers in one line */}
      <section data-tour="home-figures" aria-label="Since 6 PM yesterday" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure value={totals.people} label="people the AI talked to" />
        <Figure value={totals.aiTexts} label={`AI text${totals.aiTexts === 1 ? "" : "s"} sent`} />
        <Figure value={totals.aiEmails} label={`AI email${totals.aiEmails === 1 ? "" : "s"} sent`} />
        <Figure value={totals.waiting} label={totals.waiting ? "waiting for you to check" : "nothing waiting for you"} tone={totals.waiting ? "red" : undefined} />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* AI contacted */}
        <section data-tour="home-ai" aria-labelledby="ai-contacted" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="ai-contacted" className="section-title">AI contacted</h2>
              <p className="text-sm text-muted">Click anyone to read the texts and emails back and forth.{totals.waiting ? " The ones waiting for you are at the top." : ""}</p>
            </div>
            <div className="choice-row" role="group" aria-label="Show">
              {([["all", `All ${conversations.length}`], ["review", `Needs you ${conversations.filter((c) => c.waiting).length}`], ["texts", "Texts"], ["emails", "Emails"]] as [Filter, string][]).map(([f, label]) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{label}</button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-5 py-8 text-center text-muted">
              {conversations.length === 0 ? "The AI hasn't talked to anyone since 6 PM yesterday." : filter === "review" ? `Nothing is waiting for you${first ? `, ${first}` : ""}. 🎉` : "Nothing here."}
            </p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
              {shown.map((c) => {
                const id = c.key ?? c.phone ?? c.name;
                const open = openId === id;
                return (
                  <li key={id}>
                    <button type="button" onClick={() => setOpenId(open ? null : id)} aria-expanded={open}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${open ? "bg-paper" : "hover:bg-[#fafaf9]"}`}>
                      <span aria-hidden className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold" style={{ background: labelColor(c.name).bg, color: labelColor(c.name).fg }}>
                        {c.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-semibold">{c.name}</span>
                          {c.waiting > 0 && <span className="pill bg-signal text-white">Needs you</span>}
                          {c.aiTexts + c.theirTexts > 0 && <span className="pill bg-[#dff3f4] text-[#1f7a80]">Text{c.aiTexts + c.theirTexts > 1 ? `s ${c.aiTexts + c.theirTexts}` : ""}</span>}
                          {c.emails.length > 0 && <span className="pill bg-[#f2edfc] text-[#6a4cb8]">Email{c.emails.length > 1 ? `s ${c.emails.length}` : ""}</span>}
                          {c.repName && <RepLabel name={c.repName} />}
                        </span>
                        <span className="mt-0.5 block truncate text-sm text-muted">
                          {[c.vehicle, c.phone && formatPhone(c.phone)].filter(Boolean).join(" · ") || "No car or phone on file"}
                        </span>
                        {c.waiting > 0 && c.heldReason && <span className="mt-1 block text-sm font-medium text-signal">Held because it {c.heldReason}.</span>}
                        {c.preview && (
                          <span className="mt-1 block truncate text-[15px]">
                            <span className="font-medium text-muted">{c.preview.who === "ai" ? "AI: " : c.preview.who === "team" ? "Your team: " : "They said: "}</span>
                            {c.preview.body.replace(/\s+/g, " ")}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-right text-sm text-muted">{ago(c.lastAt, now)}<span aria-hidden className={`mt-1 block text-lg leading-none text-faint transition-transform ${open ? "rotate-90" : ""}`}>›</span></span>
                    </button>
                    {open && <Conversation c={c} />}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-sm text-muted">
            Important things still come by text: when a customer asks for a person or wants to talk numbers, and when the AI books a visit, the alert phones under Dealership info get a text right away.
          </p>
        </section>

        {/* Upcoming appointments */}
        <section data-tour="home-appts" aria-labelledby="upcoming" className="min-w-0">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 id="upcoming" className="section-title">Upcoming appointments</h2>
              <p className="text-sm text-muted">{todaysVisits ? `${todaysVisits} today` : "None left today"}{appointments.length > todaysVisits ? `, ${appointments.length - todaysVisits} later this week` : ""}.</p>
            </div>
            <Link href="/appointments" className="panel-link">All</Link>
          </div>
          {appointments.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-5 py-8 text-center text-muted">No appointments in the next 7 days.</p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-line bg-white">
              {groupByDay(appointments, now).map(([label, list]) => (
                <div key={label}>
                  <p className="border-b border-line bg-paper px-4 py-1.5 text-[13px] font-semibold text-muted">{label}</p>
                  <ul className="divide-y divide-line">
                    {list.map((a) => (
                      <li key={a.id} className={`flex gap-3 px-4 py-3 ${a.status !== "scheduled" ? "opacity-60" : ""}`}>
                        <p className="w-[4.6rem] shrink-0 pt-px font-semibold tabular-nums">{time.format(a.startsAt)}</p>
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            {a.customerKey ? <Link href={`/customers/${encodeURIComponent(a.customerKey)}`} className="font-semibold hover:underline">{a.name}</Link> : <span className="font-semibold">{a.name}</span>}
                            {a.id === nextId && <span className="pill bg-signal text-white">Up next</span>}
                            {a.status === "showed" && <span className="pill bg-go-soft text-go">Showed up</span>}
                            {a.status === "no_show" && <span className="pill bg-signal-soft text-signal">No-show</span>}
                          </p>
                          <p className="truncate text-sm text-muted">{a.vehicle || "Car not noted"}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            {a.phone && <a href={`tel:${a.phone}`} className="text-sm font-medium text-azure hover:underline">{formatPhone(a.phone)}</a>}
                            <RepLabel name={a.repName} />
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Figure({ value, label, tone }: { value: number; label: string; tone?: "red" }) {
  return (
    <div className={`rounded-lg border px-4 py-3 ${tone === "red" ? "border-signal/30 bg-signal-soft" : "border-line bg-white"}`}>
      <p className={`text-3xl font-normal tabular-nums leading-tight ${tone === "red" ? "text-signal" : ""}`}>{value}</p>
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}

function groupByDay(list: TodayAppointment[], now: number): [string, TodayAppointment[]][] {
  const today = dayKey(now);
  const tomorrow = dayKey(now + 86400_000);
  const out = new Map<string, TodayAppointment[]>();
  for (const a of list) {
    const k = dayKey(a.startsAt);
    const label = k === today ? "Today" : k === tomorrow ? "Tomorrow" : dayName.format(a.startsAt);
    out.set(label, [...(out.get(label) ?? []), a]);
  }
  return [...out.entries()];
}

/** Opened under a person: their texts (the live conversation, where you can answer) and the AI's emails. */
function Conversation({ c }: { c: TodayConversation }) {
  const hasTexts = c.aiTexts + c.theirTexts > 0 || c.emails.length === 0;
  const [tab, setTab] = useState<"texts" | "emails">(hasTexts || !c.emails.length ? "texts" : "emails");
  const first = c.name.split(" ")[0] || null;
  return (
    <div className="border-t border-line bg-paper px-4 pb-4 pt-2 sm:pl-16">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="segmented">
          <button type="button" aria-pressed={tab === "texts"} onClick={() => setTab("texts")}>Texts</button>
          <button type="button" aria-pressed={tab === "emails"} onClick={() => setTab("emails")}>Emails {c.emails.length ? c.emails.length : ""}</button>
        </div>
        {c.key && <Link href={`/customers/${encodeURIComponent(c.key)}`} className="panel-link">Open customer →</Link>}
      </div>
      <div className="mt-3">
        {tab === "texts" ? (
          c.key ? <TextThread customerKey={c.key} firstName={first} className="rounded-lg border border-line bg-white" /> : <p className="text-sm text-muted">This number isn&apos;t saved as a customer yet. Open <Link href="/ai/texts" className="text-azure underline">Texts</Link> to answer.</p>
        ) : c.emails.length === 0 ? (
          <p className="text-sm text-muted">No AI emails with {first ?? "them"} since 6 PM yesterday.</p>
        ) : (
          <ul className="grid gap-3">
            {c.emails.map((e, i) => (
              <li key={i} className="rounded-lg border border-line bg-white p-4">
                <p className="text-sm text-muted">{time.format(e.at)} · {e.kind === "lead" ? "New lead" : "They wrote back"}{e.subject ? ` · ${e.subject}` : ""}</p>
                {e.customerMessage.trim() && (
                  <div className="mt-2 rounded-md bg-paper px-3 py-2">
                    <p className="text-[13px] font-semibold text-muted">{first ?? "They"} wrote</p>
                    <p className="whitespace-pre-line text-[15px]">{e.customerMessage.trim().slice(0, 1500)}</p>
                  </div>
                )}
                <div className={`mt-2 rounded-md px-3 py-2 ${e.status === "draft" ? "bg-signal-soft" : "bg-azure-soft"}`}>
                  <p className={`text-[13px] font-semibold ${e.status === "draft" ? "text-signal" : "text-azure"}`}>{e.status === "draft" ? "AI reply waiting for you (not sent)" : "AI replied"}</p>
                  <p className="whitespace-pre-line text-[15px]">{e.body.trim()}</p>
                </div>
                {e.status === "draft" && <Link href="/ai/emails" className="btn btn-sm mt-3">Check and send it</Link>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
