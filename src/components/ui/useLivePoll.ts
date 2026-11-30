"use client";
// Keeps a page up to date by checking every few seconds, but only while someone is actually using it: the tab is visible
// and there was a mouse move, tap, scroll or key press in the last few minutes. A screen left open over lunch or overnight
// stops asking the database (each check costs data on the Supabase plan) and catches up the moment someone comes back.
import { useEffect, useRef } from "react";

const IDLE_AFTER_MS = 5 * 60_000;

export function useLivePoll(check: () => void, everyMs: number) {
  const latest = useRef(check);
  latest.current = check;
  useEffect(() => {
    let lastActive = Date.now();
    let paused = false;
    const run = () => latest.current();
    const wake = () => {
      lastActive = Date.now();
      if (paused && document.visibilityState === "visible") { paused = false; run(); } // back after a break: catch up now
    };
    const onVisible = () => { if (document.visibilityState === "visible") wake(); };
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible" || Date.now() - lastActive > IDLE_AFTER_MS) { paused = true; return; }
      run();
    }, everyMs);
    const events = ["pointermove", "pointerdown", "keydown", "scroll", "touchstart", "focus"] as const;
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, wake));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [everyMs]);
}
