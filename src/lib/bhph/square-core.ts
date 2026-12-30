// Square online payments: pure helpers (no network, relative imports only) so they can be unit tested.
import crypto from "node:crypto";

export const SQUARE_VERSION = "2026-12-16";
export const MIN_ONLINE_CENTS = 100;

export const squareBase = (env: string | undefined) => (String(env ?? "").toLowerCase() === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com");

/** Square signs notifications: base64 of HMAC-SHA256 over (the notification URL + the raw body), with the subscription's signature key. */
export function squareSignature(key: string, url: string, rawBody: string): string {
  return crypto.createHmac("sha256", key).update(url + rawBody).digest("base64");
}
export function verifySquareSignature(key: string, url: string, rawBody: string, header: string | null): boolean {
  if (!key || !header) return false;
  const a = Buffer.from(squareSignature(key, url, rawBody));
  const b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** A stable uuid from any text, so the same Square payment always gets the same request id (and is never recorded twice). */
export function uuidFromText(text: string): string {
  const h = crypto.createHash("sha256").update(`square:${text}`).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export type SquarePaymentEvent = { eventId: string; paymentId: string; status: string; orderId: string | null; amountCents: number };

/** What matters from a payment.created / payment.updated notification, or null for anything else. */
export function parsePaymentEvent(raw: unknown): SquarePaymentEvent | null {
  const e = raw as { type?: string; event_id?: string; data?: { object?: { payment?: Record<string, unknown> } } } | null;
  if (!e || (e.type !== "payment.updated" && e.type !== "payment.created")) return null;
  const p = e.data?.object?.payment as { id?: string; status?: string; order_id?: string; amount_money?: { amount?: number | string } } | undefined;
  if (!p?.id || !p.status) return null;
  return { eventId: String(e.event_id ?? ""), paymentId: p.id, status: String(p.status).toUpperCase(), orderId: p.order_id ?? null, amountCents: Number(p.amount_money?.amount ?? 0) };
}

export function paymentLinkBody(o: { key: string; locationId: string; accountNo: string; customerName: string; cents: number; feeCents?: number; phone: string; redirectUrl: string }) {
  return {
    idempotency_key: o.key,
    // An order with a line for the payment and, when there is one, a separate line for the card fee, so the customer sees both on Square's page.
    order: {
      location_id: o.locationId,
      reference_id: o.accountNo,
      line_items: [
        { name: `Auto One Motors payment, account ${o.accountNo}`, quantity: "1", base_price_money: { amount: o.cents, currency: "USD" } },
        ...(o.feeCents && o.feeCents > 0 ? [{ name: "Card processing fee (no fee with Zelle, Cash App, cash or check)", quantity: "1", base_price_money: { amount: o.feeCents, currency: "USD" } }] : []),
      ],
    },
    checkout_options: { redirect_url: o.redirectUrl, ask_for_shipping_address: false },
    pre_populated_data: { buyer_phone_number: `+1${o.phone}` },
    payment_note: `Account ${o.accountNo} ${o.customerName}`.slice(0, 500),
  };
}
