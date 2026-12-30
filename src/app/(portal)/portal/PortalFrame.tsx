// The signed-in customer layout: a quiet header and a bottom bar (Home, Payments, History, Profile) that respects the phone's safe areas.
import Link from "next/link";
import Icon from "@/components/fin/Icon";
import Wordmark from "@/components/fin/Wordmark";
import { portalBase } from "@/lib/bhph/portal-session";

const TABS = [["", "Home", "overview"], ["/payments", "Payments", "payments"], ["/history", "History", "receipt"], ["/profile", "Profile", "user"]] as const;

export default async function PortalFrame({ active, children }: { active: "" | "/payments" | "/history" | "/profile"; children: React.ReactNode }) {
  const b = await portalBase();
  return (
    <div className="mx-auto min-h-dvh max-w-[520px] pb-[calc(84px+env(safe-area-inset-bottom))]">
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
