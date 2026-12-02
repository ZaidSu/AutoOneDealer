import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLinks, cleanUrl, guessLabel, linksBlock, linksFromText, reviewLink } from "../../src/lib/ai/links.ts";

test("web addresses: https added when missing, junk refused", () => {
  assert.equal(cleanUrl("autoonemotorstx.com/finance"), "https://autoonemotorstx.com/finance");
  assert.equal(cleanUrl("https://www.autoonemotorstx.com/cars-for-sale."), "https://www.autoonemotorstx.com/cars-for-sale");
  assert.equal(cleanUrl("file:///C:/Users/x.pdf"), null);
  assert.equal(cleanUrl("javascript:alert(1)"), null);
  assert.equal(cleanUrl("call us"), null);
  assert.equal(cleanUrl(""), null);
});

test("the old one-box links become named links", () => {
  const out = linksFromText("Inventory: https://www.autoonemotorstx.com/cars-for-sale\nhttps://www.autoonemotorstx.com/finance\n- Reviews - https://g.page/r/CZAQX7QPe8XtEBM/review\nno link here");
  assert.deepEqual(out, [
    { label: "Inventory", url: "https://www.autoonemotorstx.com/cars-for-sale" },
    { label: "Credit application", url: "https://www.autoonemotorstx.com/finance" },
    { label: "Reviews", url: "https://g.page/r/CZAQX7QPe8XtEBM/review" },
  ]);
});

test("cleaning: rows without a working address are dropped, duplicates removed, names filled in", () => {
  const out = cleanLinks([{ label: "", url: "https://maps.app.goo.gl/abc" }, { label: "Cars", url: "" }, { label: "Dup", url: "https://maps.app.goo.gl/abc" }, { label: "  Trade   value ", url: "kbb.com/whats-my-car-worth" }]);
  assert.deepEqual(out, [{ label: "Directions (Google Maps)", url: "https://maps.app.goo.gl/abc" }, { label: "Trade value", url: "https://kbb.com/whats-my-car-worth" }]);
  assert.deepEqual(cleanLinks(null), []);
  assert.equal(guessLabel("https://www.autoonemotorstx.com/cars-for-sale"), "Cars for sale");
});

test("what the AI reads: each link with its name, and when to send which", () => {
  assert.equal(linksBlock([]), "");
  const block = linksBlock([{ label: "Cars for sale", url: "https://x.com/cars-for-sale" }, { label: "Credit application", url: "https://x.com/finance" }]);
  assert.match(block, /- Cars for sale: https:\/\/x\.com\/cars-for-sale/);
  assert.match(block, /- Credit application: https:\/\/x\.com\/finance/);
  assert.match(block, /never make up/);
});

test("review link: the server setting first, otherwise the list", () => {
  const list = [{ label: "Google review", url: "https://g.page/r/abc/review" }];
  assert.equal(reviewLink(list, "https://g.page/r/server/review"), "https://g.page/r/server/review");
  assert.equal(reviewLink(list, ""), "https://g.page/r/abc/review");
  assert.equal(reviewLink([], null), null);
});
