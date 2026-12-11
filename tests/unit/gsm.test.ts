import test from "node:test";
import assert from "node:assert/strict";
import { plainPunctuation, smsSegments } from "../../src/lib/sms/gsm.ts";

test("smart punctuation becomes plain, so the text stays in the cheap 160-character kind", () => {
  const raw = "We’re open until 8 — come by! “Ask for Sam…”";
  assert.equal(smsSegments(raw), 1);
  const plain = plainPunctuation(raw);
  assert.equal(plain, `We're open until 8 - come by! "Ask for Sam..."`);
  const long = "It’s ready — ".repeat(10);
  assert.ok(smsSegments(long) > smsSegments(plainPunctuation(long)));
});

test("Spanish accents and emoji are kept as written", () => {
  assert.equal(plainPunctuation("¿Cuándo puede venir? Está listo 🚗"), "¿Cuándo puede venir? Está listo 🚗");
});
