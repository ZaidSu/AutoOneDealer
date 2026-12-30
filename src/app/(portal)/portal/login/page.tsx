import { redirect } from "next/navigation";
import Wordmark from "@/components/fin/Wordmark";
import { getPortalPhone, portalBase } from "@/lib/bhph/portal-session";
import { LoginForm } from "../PortalForms";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function PortalLogin() {
  if (await getPortalPhone()) redirect((await portalBase()) || "/");
  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col justify-center px-5 py-10">
      <Wordmark />
      <h1 className="mt-8 text-[1.75rem] font-semibold tracking-tight">Sign in</h1>
      <p className="mt-1 text-[var(--f-muted)]">See your balance, payments and receipts.</p>
      <div className="f-card mt-6 p-5"><LoginForm base={await portalBase()} /></div>
      <p className="mt-5 text-center text-[13px] text-[var(--f-muted)]">First time here? Use the link we texted you, or ask the dealership for a new one.</p>
    </main>
  );
}
