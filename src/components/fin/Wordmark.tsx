// Stand-in logo until the official Auto One Motors artwork is added: one place to swap (put the file in public/ and use it here).
export default function Wordmark({ sub, dark = false, iconOnlyOnLarge = false }: { sub?: string; dark?: boolean; /** Collapsed sidebar: show just the logo on wide screens. */ iconOnlyOnLarge?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg aria-hidden viewBox="0 0 32 32" className="size-8 shrink-0">
        <rect width="32" height="32" rx="7" fill="#c62832" />
        <path d="M6 21.5 10.2 12a1.6 1.6 0 0 1 1.5-1h8.6a1.6 1.6 0 0 1 1.5 1L26 21.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M5 21.5h22M10 21.5v2m12-2v2" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className={`leading-tight ${iconOnlyOnLarge ? "lg:hidden" : ""}`}>
        <span className={`block text-[15px] font-semibold tracking-tight ${dark ? "text-white" : "text-[var(--f-ink)]"}`}>Auto One Motors</span>
        {sub && <span className={`block text-[12px] ${dark ? "text-white/60" : "text-[var(--f-muted)]"}`}>{sub}</span>}
      </span>
    </span>
  );
}
