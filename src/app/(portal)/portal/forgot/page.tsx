import { redirect } from "next/navigation";
import Wordmark from "@/components/fin/Wordmark";
import { getPortalPhone, portalBase } from "@/lib/bhph/portal-session";
import { ForgotFlow } from "../PortalForms";

export const metadata = { title: "Forgot password" };
export const dynamic = "force-dynamic";

export default async function Forgot() {
  const base = await portalBase();
  if (await getPortalPhone()) redirect(base || "/");
  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col justify-center px-5 py-10">
      <Wordmark />
      <h1 className="mt-8 text-[1.75rem] font-semibold tracking-tight">Forgot your password?</h1>
      <p className="mt-1 text-[var(--f-muted)]">Enter your phone number. We&apos;ll text you a 6-digit code, then you can pick a new password.</p>
      <div className="f-card mt-6 p-5"><ForgotFlow base={base} /></div>
      <p className="mt-5 text-center text-[13px] text-[var(--f-muted)]">No text after a few minutes? Call the dealership and we&apos;ll send you a new link.</p>
    </main>
  );
}
