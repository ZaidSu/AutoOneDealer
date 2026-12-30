// Texts a new customer the link to make their password. A text that can't go out never blocks adding the account.
import { PORTAL_HOST } from "@/lib/portal-host";
import { sendText } from "@/lib/sms";
import { createInvite } from "./portal-store";

export type PortalSend = "sent" | "failed";

export async function sendPortalInvite(loanId: string, customerName: string, phone: string, by: string): Promise<{ status: PortalSend; error?: string }> {
  try {
    const inv = await createInvite(loanId, by);
    if (!inv.ok) return { status: "failed", error: inv.error };
    const host = process.env.PORTAL_HOST || PORTAL_HOST;
    const first = customerName.trim().split(/\s+/)[0];
    const body = `Hi ${first}, this is Auto One Motors. Your financing account is set up. Tap this link to create your password and see your balance and payments: https://${host}/activate/${inv.token}`;
    const r = await sendText({ customerKey: null, phone, body, sentBy: by });
    return r.ok ? { status: "sent" } : { status: "failed", error: r.error };
  } catch (e) {
    return { status: "failed", error: e instanceof Error ? e.message : "Could not send." };
  }
}
