import { portalLogoutAction } from "@/app/portal-actions";
import { requirePortal } from "@/lib/bhph/portal-session";
import PortalFrame from "../PortalFrame";
import { PasswordForm } from "../PortalForms";

export const metadata = { title: "Profile" };
export const dynamic = "force-dynamic";

export default async function PortalProfile() {
  const { phone, accounts } = await requirePortal();
  const name = accounts[0]?.customerName ?? "";
  return (
    <PortalFrame active="/profile">
      <h1 className="mb-4 text-[1.6rem] font-semibold tracking-tight">Profile</h1>
      <section className="f-card p-5"><p className="font-semibold">{name}</p><p className="text-sm text-[var(--f-muted)]">{phone.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")}</p></section>
      <h2 className="section-title mb-2 mt-6">Change password</h2>
      <section className="f-card p-5"><PasswordForm /></section>
      <form action={portalLogoutAction} className="mt-6"><button type="submit" className="btn !h-12 w-full">Sign out</button></form>
    </PortalFrame>
  );
}
