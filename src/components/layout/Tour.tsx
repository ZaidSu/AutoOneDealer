"use client";
// The guided tour: dims the screen, lights up one part of the app at a time, and explains it in a small card with Back / Next.
// Started from the account menu or the Home page (the TOUR_EVENT), or with ?tour=1 in the address.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { TOUR, TOUR_DONE_KEY, TOUR_EVENT } from "@/lib/tour";

type Box = { top: number; left: number; width: number; height: number };
const PAD = 6;

export default function Tour({ setMenuOpen }: { setMenuOpen: (open: boolean) => void }) {
  const [step, setStep] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [vw, setVw] = useState(1280);
  const [vh, setVh] = useState(800);
  const card = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(220);

  const close = useCallback(() => {
    setStep(null);
    setMenuOpen(false);
    try { localStorage.setItem(TOUR_DONE_KEY, "1"); } catch { /* fine */ }
  }, [setMenuOpen]);

  useEffect(() => {
    const start = () => setStep(0);
    window.addEventListener(TOUR_EVENT, start);
    if (new URLSearchParams(window.location.search).get("tour") === "1") start();
    return () => window.removeEventListener(TOUR_EVENT, start);
  }, []);

  // Find where the current stop is on screen (and keep following it if the window is resized or the menu scrolls).
  useLayoutEffect(() => {
    if (step === null) return;
    const stop = TOUR[step];
    const small = window.innerWidth < 1024;
    setMenuOpen(Boolean(small && stop.inMenu));
    let raf = 0;
    const measure = () => {
      setVw(window.innerWidth); setVh(window.innerHeight);
      if (!stop.target) { setBox(null); return; }
      const el = [...document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(stop.target)}"]`)].find((e) => e.offsetParent !== null || e.getClientRects().length > 0);
      const r = el?.getBoundingClientRect();
      setBox(r && r.width > 0 ? { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 } : null);
    };
    // Bring it into view first (menu items low in the sidebar), then measure once the menu has slid open.
    const t = setTimeout(() => {
      const el = stop.target ? document.querySelector<HTMLElement>(`[data-tour="${CSS.escape(stop.target)}"]`) : null;
      el?.scrollIntoView({ block: "nearest" });
      measure();
    }, small && stop.inMenu ? 260 : 30);
    const onMove = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
    window.addEventListener("resize", onMove);
    document.addEventListener("scroll", onMove, true);
    return () => { clearTimeout(t); cancelAnimationFrame(raf); window.removeEventListener("resize", onMove); document.removeEventListener("scroll", onMove, true); };
  }, [step, setMenuOpen]);

  useLayoutEffect(() => { if (card.current) setCardH(card.current.offsetHeight); }, [step, box]);

  useEffect(() => {
    if (step === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); setStep((s) => (s === null ? s : s + 1 >= TOUR.length ? (close(), null) : s + 1)); }
      if (e.key === "ArrowLeft") { e.preventDefault(); setStep((s) => (s ? s - 1 : s)); }
    };
    window.addEventListener("keydown", onKey);
    card.current?.querySelector<HTMLButtonElement>("[data-next]")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [step, close]);

  if (step === null) return null;
  const stop = TOUR[step];
  const last = step === TOUR.length - 1;
  const W = Math.min(360, vw - 24);

  // The card goes beside the lit-up part when there's room (right of the menu), otherwise under or over it, else in the middle.
  let pos: { top: number; left: number };
  if (!box) pos = { top: Math.max(12, (vh - cardH) / 2), left: (vw - W) / 2 };
  else if (box.left + box.width + 16 + W <= vw - 12) pos = { top: Math.min(Math.max(12, box.top + box.height / 2 - cardH / 2), vh - cardH - 12), left: box.left + box.width + 16 };
  else if (box.top + box.height + 12 + cardH <= vh - 12) pos = { top: box.top + box.height + 12, left: Math.min(Math.max(12, box.left + box.width / 2 - W / 2), vw - W - 12) };
  else pos = { top: Math.max(12, box.top - cardH - 12), left: Math.min(Math.max(12, box.left + box.width / 2 - W / 2), vw - W - 12) };

  return (
    <div className="fixed inset-0 z-[60]" aria-live="polite">
      {/* Clicking the dark area doesn't close it by accident; Skip tour does. */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />
      {/* The dark layer with a rounded hole over the part being explained (an SVG mask works in every browser). */}
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" width={vw} height={vh}>
        <defs>
          <mask id="tour-hole">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {box && <rect x={box.left} y={box.top} width={box.width} height={box.height} rx="12" fill="black" className="transition-all duration-300 ease-out" />}
          </mask>
        </defs>
        <rect x="0" y="0" width="100%" height="100%" fill="rgba(15,16,18,0.62)" mask="url(#tour-hole)" />
      </svg>
      {box && <div aria-hidden className="pointer-events-none absolute rounded-xl ring-2 ring-white transition-all duration-300 ease-out"
        style={{ top: box.top, left: box.left, width: box.width, height: box.height, boxShadow: "0 0 0 6px rgba(76,110,245,0.55)" }} />}
      <div ref={card} role="dialog" aria-modal aria-label={`Tour, step ${step + 1} of ${TOUR.length}: ${stop.title}`}
        className="absolute rounded-xl bg-white p-5 text-ink shadow-[0_18px_50px_-12px_rgba(0,0,0,0.55)] transition-[top,left] duration-300 ease-out"
        style={{ top: pos.top, left: pos.left, width: W }}>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-[#eef1fe] px-2 py-0.5 text-xs font-semibold tabular-nums text-[#3b5bdb]">{step + 1} of {TOUR.length}</span>
          <button type="button" onClick={close} className="ml-auto text-sm text-muted hover:text-ink">Skip tour</button>
        </div>
        <h2 className="mt-3 text-lg font-semibold leading-snug">{stop.title}</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-[#3d3e40]">{stop.body}</p>
        <div className="mt-4 flex items-center gap-2">
          <span aria-hidden className="mr-auto h-1.5 w-24 overflow-hidden rounded-full bg-[#e3e5f0]"><span className="block h-full rounded-full bg-[#4c6ef5] transition-all duration-300" style={{ width: `${((step + 1) / TOUR.length) * 100}%` }} /></span>
          {step > 0 && <button type="button" className="btn btn-sm" onClick={() => setStep(step - 1)}>Back</button>}
          <button type="button" data-next className="btn btn-primary btn-sm" onClick={() => (last ? close() : setStep(step + 1))}>{last ? "Done" : step === 0 ? "Start" : "Next"}</button>
        </div>
      </div>
    </div>
  );
}

/** Starts the tour from anywhere. */
export function startTour() {
  window.dispatchEvent(new Event(TOUR_EVENT));
}
