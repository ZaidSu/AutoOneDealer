import Wordmark from "@/components/fin/Wordmark";
import { inviteInfo } from "@/lib/bhph/portal-store";
import { ActivateForm } from "../../PortalForms";

export const metadata = { title: "Create your password" };
export const dynamic = "force-dynamic";

export default async function Activate({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ok = await inviteInfo(token);
  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col justify-center px-5 py-10">
      <Wordmark />
      {ok ? (<>
        <h1 className="mt-8 text-[1.75rem] font-semibold tracking-tight">Welcome</h1>
        <p className="mt-1 text-[var(--f-muted)]">Create a password. Next time, sign in with your phone number and this password.</p>
        <div className="f-card mt-6 p-5"><ActivateForm token={token} /></div>
      </>) : (
        <div className="f-card mt-8 p-6 text-center"><h1 className="text-xl font-semibold">This link doesn&apos;t work</h1><p className="mt-2 text-[var(--f-muted)]">It may have expired or been used already. Ask the dealership for a new one, or sign in if you already made a password.</p></div>
      )}
    </main>
  );
}
