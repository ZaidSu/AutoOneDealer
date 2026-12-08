import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLead } from "../../src/lib/parsers/leads.ts";

// The CarZing layout from the dealership's inbox (Dec 2026), with made-up people.
const body = (name: string, email: string, phone: string, message: string, car: string[]) => [
  "( http://url4415.carzing.com/ls/click?upn=x ) www.carzing.com", "YOU'VE GOT A", "LEAD", "----------------", "Customer Contact", "----------------",
  name, email, phone, "Customer's message", message,
  "The above customer sales leads is provided to you through CarZing, a partnership with dealers and lenders.",
  "------------", "Vehicle Info", "------------", "( http://url4415.carzing.com/ls/click?upn=y )", ...car,
  "----------------------", "Dealership Information", "----------------------", "AUTO ONE MOTORS LLC", "3929 FOREST LN GARLAND, TX 75042", "(469) 888-0803",
  "(866) 280-8522 ( tel:8662808522 ) | support@carzing.com ( mailto:support@carzing.com ) | www.carzing.com",
].join("\n\n");

test("a CarZing inquiry is read as a lead: name, email, phone, car, message", () => {
  const lead = parseLead({
    from: "noreply@carzing.com", subject: "CarZing: Customer Inquiry; 2018 TOYOTA TACOMA", html: "", mailbox: "txautoone@gmail.com",
    text: body("Jordan Garc&amp;#237;a", "jordan.test@example.com", "(214) 555-0147", "I am interested in your 2018 TOYOTA TACOMA TRD SPORT and I am in the 75142 area.",
      ["*2018 TOYOTA TACOMA*", "TRD SPORT", "89,108 miles", "$22,995", "Stock #:", "Last 6 VIN: 174690"]),
  });
  assert.ok(lead);
  assert.equal(lead.kind, "inquiry");
  assert.equal(lead.provider, "CarZing");
  assert.equal(lead.name, "Jordan García");
  assert.equal(lead.email, "jordan.test@example.com");
  assert.equal(lead.phone, "2145550147");
  assert.equal(lead.vehicle, "2018 Toyota Tacoma TRD Sport");
  assert.equal(lead.location, "75142");
  assert.equal(lead.vin, null);
  assert.match(lead.comments ?? "", /^I am interested in your 2018 TOYOTA TACOMA/);
  assert.match(lead.comments ?? "", /Last 6 of the VIN: 174690/);
  assert.doesNotMatch(lead.comments ?? "", /support@carzing|partnership/);
});

test("a CarZing 'saved as a favorite' lead with an empty Vehicle Info takes the car from the message", () => {
  const lead = parseLead({
    from: "noreply@carzing.com", subject: "CarZing: Customer Inquiry", html: "", mailbox: "txautoone@gmail.com",
    text: body("Sam Rivers", "sam.test@example.com", "(870) 555-0199", "I saved your 2017 Dodge Charger as a favorite and qualified for financing with Westlake Financial. I am in the 72118 area.",
      ["* *", "miles", "Stock #:", "Last 6 VIN:", "( )"]),
  });
  assert.ok(lead);
  assert.equal(lead.name, "Sam Rivers");
  assert.equal(lead.vehicle, "2017 Dodge Charger");
  assert.equal(lead.phone, "8705550199");
});

test("Westlake's 'Customer Inquiry' (the same CarZing email) is a lead too; its pre-qualifications still read as applications", () => {
  const lead = parseLead({
    from: "noreply@westlakefinancial.com", subject: "Westlake: Customer Inquiry; 2018 HONDA ACCORD", html: "", mailbox: "txautoone@gmail.com",
    text: body("Lee Park", "lee.test@example.com", "(214) 555-0123", "I am interested in your 2018 HONDA ACCORD SPORT and I am in the 75040 area.", ["*2018 HONDA ACCORD*", "SPORT", "60,000 miles"]),
  });
  assert.ok(lead);
  assert.equal(lead.kind, "inquiry");
  assert.equal(lead.vehicle, "2018 Honda Accord Sport");
  assert.equal(parseLead({ from: "noreply@carzing.com", subject: "Re: CarZing: Customer Inquiry", text: "hi", html: "", mailbox: "txautoone@gmail.com" }), null);
});
