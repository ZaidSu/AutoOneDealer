import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentLinkBody, parsePaymentEvent, squareBase, squareSignature, uuidFromText, verifySquareSignature } from "../../src/lib/bhph/square-core.ts";

test("signature: only the right key, address and body pass", () => {
  const url = "https://staff.autoonemotorstx.com/api/square/webhook";
  const body = '{"type":"payment.updated"}';
  const sig = squareSignature("key-123", url, body);
  assert.ok(verifySquareSignature("key-123", url, body, sig));
  assert.ok(!verifySquareSignature("other-key", url, body, sig));
  assert.ok(!verifySquareSignature("key-123", url + "x", body, sig));
  assert.ok(!verifySquareSignature("key-123", url, body + " ", sig));
  assert.ok(!verifySquareSignature("key-123", url, body, null));
  assert.ok(!verifySquareSignature("", url, body, sig));
  assert.ok(!verifySquareSignature("key-123", url, body, "short"));
});
test("a Square payment always maps to the same uuid", () => {
  assert.equal(uuidFromText("abc"), uuidFromText("abc"));
  assert.notEqual(uuidFromText("abc"), uuidFromText("abd"));
  assert.match(uuidFromText("abc"), /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
test("payment notifications are read; other events are not", () => {
  const ev = parsePaymentEvent({ type: "payment.updated", event_id: "e1", data: { object: { payment: { id: "P1", status: "completed", order_id: "O1", amount_money: { amount: 40000, currency: "USD" } } } } });
  assert.deepEqual(ev, { eventId: "e1", paymentId: "P1", status: "COMPLETED", orderId: "O1", amountCents: 40000 });
  assert.equal(parsePaymentEvent({ type: "refund.updated" }), null);
  assert.equal(parsePaymentEvent({ type: "payment.updated", data: {} }), null);
  assert.equal(parsePaymentEvent(null), null);
});
test("sandbox and production addresses; the payment page request", () => {
  assert.equal(squareBase("sandbox"), "https://connect.squareupsandbox.com");
  assert.equal(squareBase(undefined), "https://connect.squareup.com");
  const b = paymentLinkBody({ key: "k", locationId: "L1", accountNo: "AO-1001", customerName: "Sam Test", cents: 40000, feeCents: 1000, phone: "2145550100", redirectUrl: "https://pay.example/payments" });
  assert.equal(b.order.line_items[0].base_price_money.amount, 40000);
  assert.equal(b.order.line_items[1].base_price_money.amount, 1000, "the fee is its own line");
  assert.equal(b.pre_populated_data.buyer_phone_number, "+12145550100");
  assert.ok(b.payment_note.includes("AO-1001"));
});
