// Square tells AutoDash a customer's payment went through (or failed), even if they closed the page.
// Only requests signed with our Square signature key are believed.
import { NextResponse, type NextRequest } from "next/server";
import { parsePaymentEvent, verifySquareSignature } from "@/lib/bhph/square-core";
import { handlePaymentEvent, webhookUrl } from "@/lib/bhph/square-store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const key = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY ?? "";
  if (!verifySquareSignature(key, webhookUrl(), raw, req.headers.get("x-square-hmacsha256-signature"))) return NextResponse.json({ error: "bad signature" }, { status: 403 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "bad body" }, { status: 400 }); }
  const ev = parsePaymentEvent(body);
  if (!ev) return NextResponse.json({ received: true });
  try {
    const outcome = await handlePaymentEvent(ev);
    return NextResponse.json({ received: true, outcome });
  } catch (e) {
    console.error("square webhook failed:", e);
    return NextResponse.json({ error: "try again" }, { status: 500 }); // Square retries
  }
}
