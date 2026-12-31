"use client";
import { useState } from "react";

/** Copies text (the Zelle email) so the customer can paste it in their bank app. */
export default function CopyButton({ text, label = "Copy", color }: { text: string; label?: string; color?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" style={color ? { background: color, borderColor: color, color: "#fff" } : undefined} className="btn btn-sm shrink-0 !font-semibold" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2500); }).catch(() => undefined); }}>
      {done ? "Copied" : label}
    </button>
  );
}
