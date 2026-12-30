"use client";
import { useState, useTransition } from "react";
import { saveDealershipInfoAction, sendRepAlertTestAction } from "@/app/actions";
import ReadOnlyNotice from "@/components/ai/ReadOnlyNotice";
import { repAlertNumbers } from "@/lib/ai/rep-numbers";
import { TYPING_SPEEDS } from "@/lib/ai/typing";
import { niceDay, type SpecialDay } from "@/lib/ai/special-days";
import { holidaysWithoutHours } from "@/lib/ai/holidays";
import { DAYS, type DealershipInfo } from "@/lib/ai/types";
import { cleanUrl, SUGGESTED_LINKS, type HelpLink } from "@/lib/ai/links";

export default function DealershipInfoForm({ initial, canEdit, today }: { initial: DealershipInfo; canEdit: boolean; today: string }) {
  const [info, setInfo] = useState(initial);
  const [pick, setPick] = useState("");
  const [rate, setRate] = useState(String(initial.shippingPerMile ?? 1.5));
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, startTest] = useTransition();
  const set = (k: "address" | "phone" | "repAlertPhone" | "website") => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setInfo({ ...info, [k]: e.target.value }); setResult(null);
  };
  const setHours = (i: number, patch: Partial<DealershipInfo["hours"][number]>) => {
    setInfo({ ...info, hours: info.hours.map((h, j) => (j === i ? { ...h, ...patch } : h)) }); setResult(null);
  };
  const special = (info.specialDays ?? []).filter((s) => s.date >= today); // days that already passed drop off
  const setSpecial = (list: SpecialDay[]) => { setInfo({ ...info, specialDays: list }); setResult(null); };
  const addSpecial = (date: string, reason = "") => { if (date >= today && !special.some((s) => s.date === date)) setSpecial([...special, { date, reason, closed: true, open: "10:00", close: "14:00" }].sort((a, b) => a.date.localeCompare(b.date))); setPick(""); };
  const patchSpecial = (date: string, patch: Partial<SpecialDay>) => setSpecial(special.map((s) => (s.date === date ? { ...s, ...patch } : s)));
  // Named links: the saved ones, plus an empty row for each usual link that isn't there yet (so only the address is needed).
  const [links, setLinks] = useState<HelpLink[]>(() => {
    const saved = initial.linkList ?? [];
    const missing = SUGGESTED_LINKS.filter((label) => !saved.some((l) => l.label.toLowerCase() === label.toLowerCase())).map((label) => ({ label, url: "" }));
    return [...saved, ...missing];
  });
  const patchLink = (i: number, patch: Partial<HelpLink>) => { setLinks(links.map((l, j) => (j === i ? { ...l, ...patch } : l))); setResult(null); };
  const badLinks = links.filter((l) => l.url.trim() && !cleanUrl(l.url));
  const save = () => start(async () => {
    if (badLinks.length) { setResult({ ok: false, text: `Fix the link for "${badLinks[0].label || "a link"}" first: it needs to be a web address, like https://www.yoursite.com/page.` }); return; }
    const r = await saveDealershipInfoAction({ ...info, specialDays: special, linkList: links.filter((l) => l.url.trim()) });
    setResult(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
  });

  return (
    <div className="grid gap-6">
      {!canEdit && <ReadOnlyNotice />}
      <section className="panel p-5">
        <h2 className="text-[17px] font-semibold">Contact</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="field sm:col-span-2">Address<input className="input" disabled={!canEdit} value={info.address} onChange={set("address")} placeholder="1234 Main St, Dallas, TX 75001" /></label>
          <label className="field">Phone<input className="input" disabled={!canEdit} value={info.phone} onChange={set("phone")} inputMode="tel" placeholder="(214) 555-0123" /></label>
          <label className="field">Website<input className="input" disabled={!canEdit} value={info.website} onChange={set("website")} placeholder="https://…" /></label>
          <div className="field sm:col-span-2">
            <span>Text a sales rep alert to</span>
            <p className="mt-1 text-sm text-muted">
              When a customer tells the AI they want a sales rep, AutoDash texts these numbers (up to 3 people) with the customer&apos;s name, phone and car. Leave the first blank to use the Phone above.
              Change a number here whenever it changes, then Save. Each one has to be different from the AutoDash texting number.
            </p>
            <div className="mt-2 grid gap-3">
              {(["repAlertPhone", "repAlertPhone2", "repAlertPhone3"] as const).map((k, i) => {
                const value = (info[k] ?? "").trim() || (i === 0 ? info.phone.trim() : "");
                return (
                  <div key={k} className="flex flex-wrap items-center gap-2">
                    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-azure-soft text-sm font-bold text-azure">{i + 1}</span>
                    <input className="input mt-0 min-w-[200px] flex-1" aria-label={`Alert number ${i + 1}`} disabled={!canEdit} value={info[k] ?? ""} onChange={(e) => { setInfo({ ...info, [k]: e.target.value }); setResult(null); }}
                      inputMode="tel" placeholder={i === 0 ? info.phone || "(214) 555-0123" : "Optional: another person's number"} />
                    {canEdit && value && (
                      <button type="button" className="btn btn-sm" disabled={testing} onClick={() => startTest(async () => {
                        const r = await sendRepAlertTestAction(value);
                        setTest({ ok: r.ok, text: (r.ok ? r.message : r.error) ?? "" });
                      })}>{testing ? "Sending…" : "Send a test"}</button>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-sm text-muted">
              Right now it texts <span className="font-semibold text-ink">{repAlertNumbers(info).join(", ") || "no number yet"}</span>.
            </p>
            {test && <p role="status" className={`mt-1 text-sm ${test.ok ? "text-go" : "text-signal"}`}>{test.text}</p>}
          </div>
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="text-[17px] font-semibold">How the AI texts</h2>
        <p className="mt-1 text-sm text-muted">The AI waits a moment before sending, so a reply doesn&apos;t land one second after the customer&apos;s text. The wait grows with the length of the reply, up to about 30 seconds.</p>
        <div role="radiogroup" aria-label="Typing speed" className="mt-3 grid gap-2 sm:grid-cols-2">
          {TYPING_SPEEDS.map((s) => {
            const on = (info.typingSpeed ?? "natural") === s.value;
            return (
              <label key={s.value} className={`flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ${on ? "bg-azure-soft ring-azure" : "ring-line hover:bg-paper"}`}>
                <input type="radio" name="typing" className="mt-1 size-4 accent-azure" disabled={!canEdit} checked={on} onChange={() => { setInfo({ ...info, typingSpeed: s.value }); setResult(null); }} />
                <span><span className="block font-semibold">{s.label}</span><span className="block text-sm text-muted">{s.note}</span></span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="text-[17px] font-semibold">Shipping</h2>
        <p className="mt-1 text-sm text-muted">When a customer asks what shipping costs, the AI works out the miles from the lot to their city, multiplies by this price, and says it will be &ldquo;around $X, and could be a bit more or less.&rdquo; Your team confirms the exact price.</p>
        <label className="field mt-3 max-w-[240px]">Shipping price per mile
          <span className="relative block">
            <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">$</span>
            <input className="input pl-7" inputMode="decimal" disabled={!canEdit} value={rate} placeholder="1.50"
              onChange={(e) => { setRate(e.target.value); setInfo({ ...info, shippingPerMile: Number(e.target.value.replace(/[^\d.]/g, "")) || undefined }); setResult(null); }} />
          </span>
        </label>
        <p className="mt-1 text-sm text-muted">Example: a 400-mile trip at ${(Number(rate) || 1.5).toFixed(2)} a mile is about ${Math.round(400 * (Number(rate) || 1.5)).toLocaleString("en-US")}.</p>
      </section>

      <section className="panel p-5">
        <h2 className="text-[17px] font-semibold">Carfax</h2>
        <p className="mt-1 text-sm text-muted">
          When a customer asks for the Carfax, the AI sends that car&apos;s own CARFAX report, the same link as the &ldquo;Show me the CARFAX&rdquo; badge on your website. AutoDash picks it up for every car each time it reads your website. Only for a car with no badge does it use the link below, found by the car&apos;s VIN. Left empty, that is your Carfax Car Listings page for the car (carfax.com/vehicle/VIN). To use a different link, paste it here with <span className="font-mono font-semibold text-ink">{"{VIN}"}</span> where the VIN goes.
          Until then it says the team will send it. It always gives the full VIN when asked.
        </p>
        <label className="field mt-3">Carfax report link
          <input className="input" disabled={!canEdit} value={info.carfaxLink ?? ""} onChange={(e) => { setInfo({ ...info, carfaxLink: e.target.value }); setResult(null); }} placeholder="Empty = https://www.carfax.com/vehicle/{VIN}" />
        </label>
        {(info.carfaxLink ?? "").trim() && !(info.carfaxLink ?? "").includes("{VIN}") && <p role="alert" className="mt-1 text-sm text-signal">The link needs {"{VIN}"} in it, where the car&apos;s VIN goes.</p>}
      </section>

      <section className="panel p-5">
        <h2 className="text-[17px] font-semibold">Opening hours</h2>
        <ul className="mt-2 divide-y divide-line">
          {DAYS.map((day, i) => {
            const h = info.hours[i];
            return (
              <li key={day} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                <span className="w-28 font-medium">{day}</span>
                <label className="flex items-center gap-2 text-sm text-muted">
                  <input type="checkbox" disabled={!canEdit} checked={h.closed} onChange={(e) => setHours(i, { closed: e.target.checked })} className="size-4 accent-signal" />
                  Closed
                </label>
                {!h.closed && (
                  <span className="flex items-center gap-2">
                    <input type="time" aria-label={`${day} opens`} disabled={!canEdit} value={h.open} onChange={(e) => setHours(i, { open: e.target.value })} className="input mt-0 h-9 w-32" />
                    <span className="text-muted">to</span>
                    <input type="time" aria-label={`${day} closes`} disabled={!canEdit} value={h.close} onChange={(e) => setHours(i, { close: e.target.value })} className="input mt-0 h-9 w-32" />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="panel p-5">
        <h2 className="text-[17px] font-semibold">Special days</h2>
        <p className="mt-1 text-sm text-muted">Holidays or days with different hours, like Thanksgiving. On these days the dealership counts as closed (or open only the hours you set), for the AI too: it won&apos;t work, offer or book visits on a closed day, and it tells customers the reason.</p>
        <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-2">
          <label className="text-sm text-muted">Pick a day
            <input type="date" value={pick} min={today} disabled={!canEdit} onChange={(e) => setPick(e.target.value)} className="input mt-1 h-10 w-44" />
          </label>
          <button type="button" className="btn btn-sm" disabled={!canEdit || !pick} onClick={() => addSpecial(pick)}>Add day</button>
          <button type="button" className="btn btn-sm" disabled={!canEdit || special.some((s) => s.date === today)} onClick={() => addSpecial(today, "")}>Closed today</button>
        </div>
        {(() => {
          const coming = holidaysWithoutHours(today, special, 45);
          return coming.length === 0 ? null : (
            <div className="mt-3 rounded-lg bg-warn-soft p-3 text-sm">
              <p>Holidays coming up with no hours saved. The AI treats these as normal days until you add them:</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {coming.map((h) => (
                  <button key={h.date} type="button" className="btn btn-sm" disabled={!canEdit} onClick={() => addSpecial(h.date, h.name)}>{h.name}, {niceDay(h.date)}</button>
                ))}
              </div>
              <p className="mt-2 text-xs">Clicking one marks it closed. Then change it to special hours if you&apos;re open that day, and save.</p>
            </div>
          );
        })()}
        {special.length === 0 ? <p className="mt-3 text-sm text-muted">No special days yet.</p> : (
          <ul className="mt-3 divide-y divide-line">
            {special.map((s) => (
              <li key={s.date} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                <span className="w-28 font-medium">{niceDay(s.date)}{s.date === today ? " (today)" : ""}</span>
                <input aria-label={`Reason for ${niceDay(s.date)}`} placeholder="Reason, like Thanksgiving" maxLength={80} disabled={!canEdit} value={s.reason} onChange={(e) => patchSpecial(s.date, { reason: e.target.value })} className="input mt-0 h-9 w-52" />
                <label className="flex items-center gap-2 text-sm text-muted">
                  <input type="checkbox" disabled={!canEdit} checked={s.closed} onChange={(e) => patchSpecial(s.date, { closed: e.target.checked })} className="size-4 accent-signal" />
                  Closed all day
                </label>
                {!s.closed && (
                  <span className="flex items-center gap-2">
                    <input type="time" aria-label="Opens" disabled={!canEdit} value={s.open} onChange={(e) => patchSpecial(s.date, { open: e.target.value })} className="input mt-0 h-9 w-32" />
                    <span className="text-muted">to</span>
                    <input type="time" aria-label="Closes" disabled={!canEdit} value={s.close} onChange={(e) => patchSpecial(s.date, { close: e.target.value })} className="input mt-0 h-9 w-32" />
                  </span>
                )}
                <button type="button" aria-label={`Remove ${niceDay(s.date)}`} disabled={!canEdit} onClick={() => setSpecial(special.filter((x) => x.date !== s.date))} className="ml-auto grid size-8 place-items-center rounded-full text-muted hover:text-signal">×</button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-sm text-muted">Press Save at the bottom to apply.</p>
      </section>

      <section className="panel p-5">
        <h2 className="text-[17px] font-semibold">Links the AI can send</h2>
        <p className="mt-1 text-sm text-muted">Paste the web address next to each name. The AI sends the right one when a customer asks, like your cars for sale when they ask what else you have, or the credit application when they ask about financing. Rows left empty are ignored.</p>
        <ul className="mt-3 grid gap-2">
          {links.map((l, i) => (
            <li key={i} className="grid gap-2 sm:grid-cols-[220px_minmax(0,1fr)_auto] sm:items-center">
              <input aria-label="Link name" className="input mt-0 h-10" disabled={!canEdit} maxLength={60} value={l.label} onChange={(e) => patchLink(i, { label: e.target.value })} placeholder="Name, like Cars for sale" />
              <input aria-label={`Web address for ${l.label || "this link"}`} className={`input mt-0 h-10 ${l.url.trim() && !cleanUrl(l.url) ? "ring-2 ring-signal" : ""}`} disabled={!canEdit} value={l.url} onChange={(e) => patchLink(i, { url: e.target.value })} inputMode="url" placeholder="https://…" />
              <button type="button" aria-label={`Remove ${l.label || "this link"}`} disabled={!canEdit} onClick={() => { setLinks(links.filter((_, j) => j !== i)); setResult(null); }} className="grid size-9 place-items-center rounded-full text-muted hover:text-signal">×</button>
            </li>
          ))}
        </ul>
        {links.length < 20 && <button type="button" disabled={!canEdit} onClick={() => setLinks([...links, { label: "", url: "" }])} className="btn btn-sm mt-3">+ Add a link</button>}
        <p className="mt-2 text-sm text-muted">The Google review link is also used in the check-in text a week after a sale.</p>
      </section>

      {canEdit ? (
        <div className="sticky bottom-0 -mx-1 flex items-center gap-3 border-t border-line bg-paper/95 px-1 py-3 backdrop-blur">
          <button type="button" disabled={pending} onClick={save} className="btn btn-red">{pending ? "Saving…" : "Save dealership info"}</button>
          {result && <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-go" : "text-signal"}`}>{result.text}</p>}
        </div>
      ) : (
        null
      )}
    </div>
  );
}
