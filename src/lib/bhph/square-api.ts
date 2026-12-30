// The few Square calls autopay needs: a customer, a card saved on file, and a charge to that card.
// A card number never reaches this server: the customer's browser gives it straight to Square and we get back a one-time token.
import { squareBase, SQUARE_VERSION } from "./square-core";

export class SquareError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

async function call<T>(path: string, method: "POST" | "GET", body?: unknown): Promise<T> {
  const res = await fetch(`${squareBase(process.env.SQUARE_ENV)}${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`, "Square-Version": process.env.SQUARE_VERSION || SQUARE_VERSION, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as { errors?: { detail?: string; code?: string }[] } & Record<string, unknown>;
  if (!res.ok) throw new SquareError(res.status, json.errors?.[0]?.detail ?? `Square answered ${res.status}`, json.errors?.[0]?.code);
  return json as T;
}

export async function createCustomer(o: { key: string; name: string; phone: string; reference: string }): Promise<string> {
  const j = await call<{ customer?: { id?: string } }>("/v2/customers", "POST", { idempotency_key: o.key, given_name: o.name.slice(0, 100), phone_number: `+1${o.phone}`, reference_id: o.reference });
  if (!j.customer?.id) throw new SquareError(502, "Square did not return a customer.");
  return j.customer.id;
}

export async function createCard(o: { key: string; token: string; customerId: string; name: string }): Promise<{ id: string; label: string }> {
  const j = await call<{ card?: { id?: string; card_brand?: string; last_4?: string } }>("/v2/cards", "POST", { idempotency_key: o.key, source_id: o.token, card: { customer_id: o.customerId, cardholder_name: o.name.slice(0, 80) } });
  const c = j.card;
  if (!c?.id) throw new SquareError(502, "Square did not save the card.");
  const brand = (c.card_brand ?? "Card").toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
  return { id: c.id, label: `${brand} ending ${c.last_4 ?? "????"}` };
}

export async function disableCard(cardId: string): Promise<void> {
  await call(`/v2/cards/${encodeURIComponent(cardId)}/disable`, "POST", {}).catch(() => undefined);
}

export async function chargeCardOnFile(o: { key: string; customerId: string; cardId: string; cents: number; note: string; reference: string }): Promise<{ id: string; status: string }> {
  const j = await call<{ payment?: { id?: string; status?: string } }>("/v2/payments", "POST", {
    idempotency_key: o.key, source_id: o.cardId, customer_id: o.customerId, amount_money: { amount: o.cents, currency: "USD" },
    location_id: process.env.SQUARE_LOCATION_ID, autocomplete: true, note: o.note.slice(0, 500), reference_id: o.reference.slice(0, 40),
  });
  if (!j.payment?.id) throw new SquareError(502, "Square did not return a payment.");
  return { id: j.payment.id, status: String(j.payment.status ?? "").toUpperCase() };
}
