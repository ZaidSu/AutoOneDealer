"use client";
// On the Dashboard, for someone who hasn't taken the tour yet on this computer: a small card offering it.
import { useEffect, useState } from "react";
import { TOUR_DONE_KEY } from "@/lib/tour";
import { startTour } from "./Tour";

export default function TourPrompt() {
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(!localStorage.getItem(TOUR_DONE_KEY)); } catch { /* storage blocked: don't nag */ } }, []);
  if (!show) return null;
  const dismiss = () => { setShow(false); try { localStorage.setItem(TOUR_DONE_KEY, "1"); } catch { /* fine */ } };
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-[#cdd6fb] bg-gradient-to-r from-[#eef1fe] to-[#f6f0ff] px-4 py-3">
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-[#4c6ef5] text-lg font-bold text-white">?</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">New to AutoDash?</p>
        <p className="text-sm text-muted">Take a 2-minute tour of where everything is.</p>
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => { setShow(false); startTour(); }}>Take the tour</button>
      <button type="button" className="btn btn-sm" onClick={dismiss}>No thanks</button>
    </div>
  );
}
