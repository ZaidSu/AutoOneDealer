// Texts for the customer portal: the "create your password" link and the forgot-password code.
// A text that can't go out never blocks anything else. The secret part of each text is blanked in the Texts history right after it is sent.
import { PORTAL_HOST } from "@/lib/portal-host";
import { sendText } from "@/lib/sms";
import { readyDb } from "@/lib/db";
import { createInvite } from "./portal-store";
import { resetCodeText } from "./portal-core";

export type PortalSend = "sent" | "failed";

async function blank(messageId: number, safeBody: string) {
  const sql = await readyDb();
  if (sql) await sql`update sms_messages set body = ${safeBody} where id = ${messageId}`.catch(() => undefined);
}

export async function sendPortalInvite(loanId: string, customerName: string, phone: string, by: string): Promise<{ status: PortalSend; error?: string }> {
  try {
    const inv = await createInvite(loanId, by);
    if (!inv.ok) return { status: "failed", error: inv.error };
    const host = process.env.PORTAL_HOST || PORTAL_HOST;
    const first = customerName.trim().split(/\s+/)[0];
    const body = `Hi ${first}, this is Auto One Motors. Your financing account is set up. Tap this link to create your password and see your balance and payments: https://${host}/activate/${inv.token}`;
    const r = await sendText({ customerKey: null, phone, body, sentBy: by });
    if (!r.ok) return { status: "failed", error: r.error };
    await blank(r.message.id, r.message.body.replace(inv.token, "(link hidden)"));
    return { status: "sent" };
  } catch (e) {
    return { status: "failed", error: e instanceof Error ? e.message : "Could not send." };
  }
}

/** Texts the 6-digit forgot-password code. */
export async function sendResetCode(phone: string, code: string): Promise<{ status: PortalSend; error?: string }> {
  try {
    const r = await sendText({ customerKey: null, phone, body: resetCodeText(code), sentBy: "Customer portal" });
    if (!r.ok) return { status: "failed", error: r.error };
    await blank(r.message.id, r.message.body.replace(code, "••••••"));
    return { status: "sent" };
  } catch (e) {
    return { status: "failed", error: e instanceof Error ? e.message : "Could not send." };
  }
}
