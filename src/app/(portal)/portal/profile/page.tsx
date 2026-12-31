import { portalLogoutAction } from "@/app/portal-actions";
import { getPortalEmail } from "@/lib/bhph/portal-store";
import { requirePortal } from "@/lib/bhph/portal-session";
import PortalFrame from "../PortalFrame";
import { EmailForm, PasswordRow } from "../PortalForms";

export const metadata = { title: "Profile" };
export const dynamic = "force-dynamic";

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="px-5 py-4"><p className="mb-1 text-[13px] text-[var(--f-muted)]">{label}</p>{children}</div>
);

export default async function PortalProfile() {
  const { phone, accounts } = await requirePortal();
  const name = accounts[0]?.customerName ?? "";
  const email = await getPortalEmail(phone).catch(() => null);
  return (
    <PortalFrame active="/profile">
      <h1 className="mb-4 text-[1.6rem] font-semibold tracking-tight">Profile</h1>
      <section className="f-card divide-y divide-[var(--f-line)]" aria-label="Your details">
        <Row label="Name"><p className="font-medium">{name}</p></Row>
        <Row label="Phone number"><p className="font-medium">{phone.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")}</p></Row>
        <Row label="Password"><PasswordRow /></Row>
        <Row label="Email"><EmailForm email={email} /></Row>
      </section>
      <p className="mt-3 text-[13px] text-[var(--f-muted)]">To change your name or phone number, call or text us.</p>
      <form action={portalLogoutAction} className="mt-6"><button type="submit" className="btn !h-12 w-full">Sign out</button></form>
    </PortalFrame>
  );
}
