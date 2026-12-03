import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classifyCfs, parseFinanceApplication, parseWebsiteLead } from "../../src/lib/parsers/carsforsale.ts";
import { htmlToLines } from "../../src/lib/parsers/html.ts";

const finance = readFileSync(new URL("../fixtures/cfs-finance.html", import.meta.url), "utf8");
const lead = readFileSync(new URL("../fixtures/cfs-lead.html", import.meta.url), "utf8");

test("classifies CarsForSale emails by sender and subject", () => {
  assert.equal(classifyCfs("comm+abc@carsforsalemail.com", "New Loan App Submitted – Carsforsale.com"), "finance_application");
  assert.equal(classifyCfs("comm+abc@carsforsalemail.com", "New Lead – Carsforsale.com"), "website_lead");
  assert.equal(classifyCfs("no-reply@carsforsalemail.com", "Carsforsale.com - Login Activity"), "other");
  assert.equal(classifyCfs("someone@gmail.com", "New Loan App Submitted"), "other", "spoofed subjects from other senders are ignored");
});

test("parses a finance application", () => {
  assert.deepEqual(parseFinanceApplication(finance), {
    name: "Jane Testcase",
    phone: "4695550100",
    email: null,
    location: "Garland, TX",
    applicationId: "11880000",
    loanAmount: 24245,
    downPayment: 1500,
    source: "secure.carsforsale.com",
    viewUrl: "http://reply.example.com/view?a=1&b=2",
    vehicle: null,
    stock: null,
  });
});

test("parses a website lead", () => {
  const parsed = parseWebsiteLead(lead);
  assert.equal(parsed.name, "JOHN SAMPLE");
  assert.equal(parsed.phone, "4695550199");
  assert.equal(parsed.email, "john@example.com");
  assert.equal(parsed.source, "autoonemotorstx.com");
  assert.equal(parsed.comments, "Is the 2019 Camry still available? I'd like to see it Saturday.");
  assert.equal(parsed.replyUrl, "http://reply.example.com/reply?x=1");
});

test("missing fields stay empty instead of being guessed", () => {
  const parsed = parseFinanceApplication("<p>You have a NEW Finance Application!</p><p>Loan Amount: n/a</p>");
  assert.equal(parsed.name, null);
  assert.equal(parsed.phone, null);
  assert.equal(parsed.loanAmount, null);
  assert.equal(parsed.applicationId, null);
});

test("html is reduced to text without styles or scripts", () => {
  assert.deepEqual(htmlToLines("<style>x{}</style><script>alert(1)</script><p>Hi &amp; bye</p>"), ["Hi & bye"]);
});

const financeWithVehicle = readFileSync(new URL("../fixtures/cfs-finance-vehicle.html", import.meta.url), "utf8");
test("finance application with a Vehicle Information block still finds the applicant's name", () => {
  const app = parseFinanceApplication(financeWithVehicle);
  assert.equal(app.name, "Sam Samplename");
  assert.equal(app.phone, "2145550123");
  assert.equal(app.location, "Lewisville, TX");
  assert.equal(app.applicationId, "11890000");
  assert.equal(app.loanAmount, 23000);
  assert.equal(app.downPayment, 0);
  assert.equal(app.vehicle, "2022 Dodge Charger");
  assert.equal(app.stock, null); // the email leaves Stock # blank
});

const leadWithVehicle = readFileSync(new URL("../fixtures/cfs-lead-vehicle.html", import.meta.url), "utf8");
test("website lead reads the car from its Vehicle Information block", () => {
  const web = parseWebsiteLead(leadWithVehicle);
  assert.equal(web.vehicle, "2017 Toyota Corolla");
  assert.equal(web.stock, null);
  assert.equal(web.name, "Pat Example");
  assert.equal(web.phone, "2145550188");
  assert.equal(web.comments, "Hi. Is this still available? Interested in coming to take a look at it.");
});

// "New Lead! A Vehicle History Report Was Pulled" (Dec 2026 layout): the name sits alone above "Reply to <first name>",
// with no phone or email. (Real structure, made-up person.)
const historyReport = `<table><tr><td>New Lead! A Vehicle History Report Was Pulled!</td></tr>
<tr><td><span style="font-weight: bold;">Source:</span> carsforsale.com</td></tr>
<tr><td><table><tr><td>Vehicle Information</td></tr><tr><td><span>Year</span>: 2025<br><span>Make</span>: Honda<br><span>Model</span>: Accord Hybrid<br><span>Color</span>: Black<br><span>Price</span>: $22,995<br><span>Mileage</span>: 1,423 Miles<br><span>Stock #</span>: <br><span>Lot</span>: Auto One Motors<br></td></tr></table></td></tr>
<tr><td><table><tr><td>Comments</td></tr><tr><td><span style="font-style: italic;">Jordan E pulled a vehicle history report on this Honda Accord Hybrid from Cars For Sale and requested to be contacted.</span></td></tr>
<tr><td>Jordan Ellis<br><br>   </td></tr>
<tr id="btnLeadLogin"><td><a href="http://reply.example.com/ls/click?upn=abc">Reply to Jordan</a></td></tr></table></td></tr>
<tr><td>© 2022 Carsforsale.com<sup>®</sup> All rights reserved.</td></tr></table>`;

test("a history-report lead: the name comes from the line above Reply to, and isn't left in the comments", async () => {
  const web = parseWebsiteLead(historyReport);
  assert.equal(web.name, "Jordan Ellis");
  assert.equal(web.phone, null);
  assert.equal(web.email, null);
  assert.equal(web.comments, "Jordan E pulled a vehicle history report on this Honda Accord Hybrid from Cars For Sale and requested to be contacted.");
  assert.equal(web.vehicle, "2025 Honda Accord Hybrid");
  assert.equal(web.replyUrl, "http://reply.example.com/ls/click?upn=abc");

  const { parseLead } = await import("../../src/lib/parsers/leads.ts");
  const lead = parseLead({ from: "Jordan Ellis <comm+735q4e5a@carsforsalemail.com>", subject: "New Lead! A Vehicle History Report Was Pulled - Carsforsale.com", text: "You have a NEW Lead!", html: historyReport });
  assert.ok(lead);
  assert.equal(lead.name, "Jordan Ellis");
  assert.equal(lead.type, "Pulled a vehicle history report");
  assert.equal(lead.provider, "CarsForSale");
});

test("a lead line that isn't the customer's name isn't taken as one", () => {
  const html = historyReport.replace("Jordan Ellis<br>", "Call me after 5<br>");
  assert.equal(parseWebsiteLead(html).name, null);
  // The sender's name still fills in when the body has none.
});
