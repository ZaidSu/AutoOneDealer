import Link from "next/link";
import type { PortalAccount } from "@/lib/bhph/portal-store";

/** Only shown when one phone number has more than one financing account. */
export default function Switcher({ accounts, current, href }: { accounts: PortalAccount[]; current: string; href: string }) {
  if (accounts.length < 2) return null;
  return (
    <div className="mb-4 flex gap-2 overflow-x-auto" role="tablist" aria-label="Your vehicles">
      {accounts.map((a) => <Link key={a.id} role="tab" aria-selected={a.id === current} href={`${href}?a=${a.id}`} className={`whitespace-nowrap rounded-full border px-4 py-2 text-[13px] font-medium ${a.id === current ? "border-[var(--f-ink)] bg-[var(--f-ink)] text-white" : "border-[var(--f-line)] bg-white"}`}>{a.vehicle}</Link>)}
    </div>
  );
}
