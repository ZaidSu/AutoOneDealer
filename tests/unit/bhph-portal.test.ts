import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanResetCode, hashPassword, hashResetCode, hashToken, newResetCode, resetCodeText, isPortalHost, normalizePhone, passwordProblem, portalRewritePath, verifyPassword } from "../../src/lib/bhph/portal-core.ts";

test("phone numbers are normalized to 10 digits", () => {
  assert.equal(normalizePhone("(214) 555-0100"), "2145550100");
  assert.equal(normalizePhone("+1 214 555 0100"), "2145550100");
  assert.equal(normalizePhone("555-0100"), null);
  assert.equal(normalizePhone(""), null);
});
test("password rules", () => {
  assert.ok(passwordProblem("short"));
  assert.ok(passwordProblem("aaaaaaaaaa"));
  assert.ok(passwordProblem("Password1"));
  assert.equal(passwordProblem("blue-truck-42"), null);
});
test("passwords hash and verify; unknown accounts never match", () => {
  const h = hashPassword("blue-truck-42");
  assert.notEqual(h, hashPassword("blue-truck-42"));
  assert.ok(verifyPassword("blue-truck-42", h));
  assert.ok(!verifyPassword("blue-truck-43", h));
  assert.ok(!verifyPassword("anything", null));
  assert.ok(!verifyPassword("", h));
});
test("tokens are hashed, not stored", () => {
  assert.equal(hashToken("abc").length, 64);
  assert.notEqual(hashToken("abc"), "abc");
});
test("portal host and path rewriting", () => {
  assert.ok(isPortalHost("pay.autoonemotorstx.com"));
  assert.ok(isPortalHost("PAY.autoonemotorstx.com:443"));
  assert.ok(!isPortalHost("staff.autoonemotorstx.com"));
  assert.ok(!isPortalHost(null));
  assert.equal(portalRewritePath("/"), "/portal");
  assert.equal(portalRewritePath("/payments"), "/portal/payments");
  assert.equal(portalRewritePath("/finance"), "/portal/finance");
  assert.equal(portalRewritePath("/portal/history"), null);
  assert.equal(portalRewritePath("/_next/static/x.js"), null);
});

test("reset codes: 6 digits, typed any way, hashed with the phone number", () => {
  for (let i = 0; i < 200; i++) assert.match(newResetCode(), /^\d{6}$/);
  assert.equal(cleanResetCode("042 917"), "042917");
  assert.equal(cleanResetCode("04-29-17"), "042917");
  assert.equal(cleanResetCode("12345"), null);
  assert.equal(cleanResetCode("1234567"), null);
  assert.equal(cleanResetCode("abcdef"), null);
  assert.equal(hashResetCode("2145550100", "042917").length, 64);
  assert.notEqual(hashResetCode("2145550100", "042917"), hashResetCode("2145550101", "042917"), "same code, different phone, different hash");
  assert.ok(!hashResetCode("2145550100", "042917").includes("042917"));
  assert.match(resetCodeText("042917"), /042917/);
  assert.ok(resetCodeText("042917").length < 160, "fits in one text");
});
