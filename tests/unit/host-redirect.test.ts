import assert from "node:assert/strict";
import test from "node:test";
import { staffRedirectTarget as r } from "../../src/lib/host-redirect.ts";

test("old address goes to the staff address, keeping path and query", () => {
  assert.equal(r("auto-one-dealer.vercel.app", "GET", "/dashboard", "?a=1"), "https://staff.autoonemotorstx.com/dashboard?a=1");
  assert.equal(r("Auto-One-Dealer.vercel.app", "GET", "/", ""), "https://staff.autoonemotorstx.com/");
});
test("webhooks, API calls, other hosts and form posts are left alone", () => {
  assert.equal(r("auto-one-dealer.vercel.app", "POST", "/api/twilio/sms", ""), null);
  assert.equal(r("auto-one-dealer.vercel.app", "GET", "/api/google-callback", "?code=x"), null);
  assert.equal(r("auto-one-dealer.vercel.app", "POST", "/loans", ""), null);
  assert.equal(r("staff.autoonemotorstx.com", "GET", "/", ""), null);
  assert.equal(r("localhost:3000", "GET", "/", ""), null);
  assert.equal(r(null, "GET", "/", ""), null);
});
