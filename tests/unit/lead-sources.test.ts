// Update 130: company phone numbers are never a shopper's, and Autotrader / Cars.com leads are read properly. All data here is made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { normalizePhone } from "../../src/lib/parsers/contact.ts";
import { parseLead } from "../../src/lib/parsers/leads.ts";

const AT = readFileSync(new URL("../fixtures/autotrader-lead.html", import.meta.url), "utf8");
const autotrader = (html = AT, subject = "Lead: Autotrader Vehicle: 2021 Chrysler 300 - Owner 00000000", from = "dealerleads@autotrader.com") =>
  parseLead({ from, subject, text: "", html, mailbox: "dealer@example.com" });

test("toll-free numbers are never a customer's phone", () => {
  for (const n of ["+1 800-353-9350", "(888) 252-7731", "877-285-6971", "8662808522", "833 555 0100"]) assert.equal(normalizePhone(n), null, n);
  assert.equal(normalizePhone("(469) 555-0111"), "4695550111");
});

test("Autotrader without a phone: no support number, but name, email, question and car are read", () => {
  const lead = autotrader()!;
  assert.equal(lead.phone, null);
  assert.equal(lead.name, "Pat Sample");
  assert.equal(lead.email, "pat.sample@example.com");
  assert.equal(lead.location, "Rockwall, TX 75087");
  assert.equal(lead.vehicle, "2021 Chrysler 300 S");
  assert.equal(lead.vin, "2C3CCABG6MH000000");
  assert.equal(lead.comments, "Is your Used 2021 Chrysler 300 S listed for $17,220 still available?");
  assert.equal(lead.provider, "Autotrader");
  assert.match(lead.viewUrl!, /lead-dashboard/);
});

test("Autotrader with a phone keeps the shopper's number", () => {
  const lead = autotrader(AT.replace("<b>Phone:</b> <em>Customer did not specify</em>", "<b>Phone:</b> 469-555-0111"))!;
  assert.equal(lead.phone, "4695550111");
});

test("Autotrader with neither phone nor email: no contact details at all", () => {
  const lead = autotrader(AT.replace("pat.sample@example.com", "<em>Customer did not specify</em>"))!;
  assert.equal(lead.phone, null);
  assert.equal(lead.email, null);
});

test("Autotrader phone call and test drive requests are described in plain words", () => {
  const call = autotrader(AT.replace(/Is your Used[\s\S]*?\$17,220\s*<\/blockquote>/, "An interested shopper has called your call tracking number. Call time: 2:01 PM Call answer status: notanswered Voice Recording URL: https://example.com/r</blockquote>"))!;
  assert.equal(call.comments, "They called the dealership from the Autotrader listing. Nobody answered, so call them back.");
  const drive = autotrader(AT.replace("Lead Type: Lead</p>", "Lead Type: Appointment Lead</p><p>Customer requested a test drive at the following date and time:<br>12/03/2026 at 09:00</p>"))!;
  assert.match(drive.comments!, /Asked for a test drive on 12\/03\/2026 at 09:00/);
});

test("an Autotrader lead reminder with a shopper in it is read (the sync drops it if the shopper is already known); one with nobody in it is not a lead", () => {
  assert.ok(autotrader(AT, "Autotrader Shopper Lead Reminder: 2021 Chrysler 300", "email@messages.autotrader.com"));
  assert.equal(autotrader("Nothing about a shopper here.", "Autotrader Shopper Lead Reminder: 2021 Chrysler 300", "email@messages.autotrader.com"), null);
});

test("Cars.com: the shopper's name is read, and the footer and dealer block are ignored", () => {
  const text = "You have a new lead from Cars.com\n\nPat Sample\npat.sample@example.com\n\nSee this shopper's activity here:\nhttps://hub.cars.com/x/leads/1\n----\nVehicle Details:\nMake: Honda\nModel: Civic\nYear: 2022\nMessage: Is it still available?\n---\nDealer:\nAuto One Motors\ndealer@example.com\n(469) 888-0803";
  const lead = parseLead({ from: "salesleads@cars.com", subject: "Cars.com Used Car Lead for Auto One Motors - 2022 Honda Civic", text, html: "", mailbox: "dealer@example.com" })!;
  assert.equal(lead.name, "Pat Sample");
  assert.equal(lead.email, "pat.sample@example.com");
  assert.equal(lead.phone, null);
  assert.equal(lead.comments, "Is it still available?");
  const html = "<h1>You have a new lead from Cars.com</h1><h2>Pat Sample</h2><p>pat.sample@example.com</p><p>See this shopper's activity</p><p>Year: 2022</p><p>Make: Honda</p><p>(888) 252-7731 / support@cars.com</p>";
  const fromHtml = parseLead({ from: "salesleads@cars.com", subject: "Cars.com Used Car Lead for Auto One Motors - 2022 Honda Civic", text: "", html, mailbox: "dealer@example.com" })!;
  assert.equal(fromHtml.name, "Pat Sample");
  assert.equal(fromHtml.phone, null);
});
