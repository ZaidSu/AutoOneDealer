import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, hashToken, isPortalHost, normalizePhone, passwordProblem, portalRewritePath, verifyPassword } from "../../src/lib/bhph/portal-core.ts";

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
