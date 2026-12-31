// The signed-in customer layout: a quiet header and a bottom bar (Home, Payments, History, Profile) that respects the phone's safe areas.
import Link from "next/link";
import Icon from "@/components/fin/Icon";
import Wordmark from "@/components/fin/Wordmark";
import { getPreview, portalBase } from "@/lib/bhph/portal-session";

const TABS = [["", "Home", "overview"], ["/payments", "Payments", "payments"], ["/history", "History", "receipt"], ["/profile", "Profile", "user"]] as const;

export default async function PortalFrame({ active, children }: { active: "" | "/payments" | "/history" | "/profile"; children: React.ReactNode }) {
  const b = await portalBase();
  const preview = await getPreview();
  return (
    <div className="mx-auto min-h-dvh max-w-[520px] pb-[calc(84px+env(safe-area-inset-bottom))]">
      {preview && (
        <div role="status" className="sticky top-0 z-40 flex items-center justify-between gap-3 bg-[#fef0c7] px-4 py-2 text-[13px] font-medium text-[#7a2e0e]">
          <span>Preview: this is what {preview.name} sees. Nothing can be changed here.</span>
          <a href={`/api/bhph/preview?exit=1&a=${preview.loanId}`} className="shrink-0 rounded-md bg-white px-2.5 py-1 font-semibold">Exit</a>
        </div>
      )}
      <header className="flex h-16 items-center px-5 pt-[env(safe-area-inset-top)]"><Wordmark /></header>
      <main className="px-4">{children}</main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--f-line)] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-none">
        <ul className="mx-auto flex max-w-[520px]">
          {TABS.map(([href, label, icon]) => (
            <li key={label} className="flex-1">
              <Link href={`${b}${href}` || "/"} aria-current={active === href ? "page" : undefined} className={`flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-medium ${active === href ? "text-[var(--f-brand)]" : "text-[var(--f-muted)]"}`}>
                <Icon name={icon} className="size-6" />{label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
