import assert from "node:assert/strict";
import { test } from "node:test";
import { carfaxUrl, describeListing, type Listing } from "../../src/lib/inventory/match.ts";
import { parseLead } from "../../src/lib/parsers/leads.ts";

const base = { id: "1", financeId: null, url: "https://www.autoonemotorstx.com/cars/x", year: 2025, make: "Hyundai", model: "Sonata", slug: "hyundai-sonata", title: "2025 Hyundai Sonata", price: 21995, mileage: 39707, image: null, vin: "KMHL54JC5SA442554", sold: false, deposit: false } as unknown as Listing;
const T = "https://www.carfax.com/vehicle/{VIN}";

test("the Carfax link is built from the VIN, only when set up", () => {
  assert.equal(carfaxUrl(T, "kmhl54jc5sa442554"), "https://www.carfax.com/vehicle/KMHL54JC5SA442554");
  assert.equal(carfaxUrl("", "KMHL54JC5SA442554"), null);
  assert.equal(carfaxUrl("https://www.carfax.com/vehicle/", "KMHL54JC5SA442554"), null); // no {VIN} in it
  assert.equal(carfaxUrl(T, null), null);
  assert.equal(carfaxUrl(T, "SHORT"), null);
});

test("the AI is given the full VIN, and the Carfax link when there is one", () => {
  assert.match(describeListing(base), /VIN KMHL54JC5SA442554/);
  assert.doesNotMatch(describeListing(base), /CARFAX/);
  assert.match(describeListing(base, T), /CARFAX report: https:\/\/www\.carfax\.com\/vehicle\/KMHL54JC5SA442554/);
});

test("a Carfax lead email is saved as a lead, even when the subject doesn't say lead", () => {
  const lead = parseLead({
    from: "Carfax <leads@carfax.com>", subject: "A shopper is interested in 2019 Toyota Camry SE",
    text: "Name: Sam Rivera\nPhone: (214) 555-0182\nEmail: sam@example.com\nVehicle: 2019 Toyota Camry SE\nVIN: 4T1B11HK5KU123456\nMessage: Is this still available?",
    html: "",
  });
  assert.ok(lead);
  assert.equal(lead.provider, "Carfax");
  assert.equal(lead.name, "Sam Rivera");
  assert.equal(lead.phone?.replace(/\D/g, ""), "2145550182");
  assert.equal(lead.vin, "4T1B11HK5KU123456");
});

test("a Carfax email with nobody in it is not a lead", () => {
  assert.equal(parseLead({ from: "news@carfax.com", subject: "Tips for used car shoppers", text: "Read our latest guide.", html: "" }), null);
});

// The website's list page, cut down to the parts that matter: each card's details link, a lot of other markup, then the
// "Show me the CARFAX" badge at the bottom of the card (more than 6000 characters after the card starts).
const card = (slug: string, id: string, carfax: string | null) => `
<div class="vehicle-snapshot"><a href="/details/${slug}/${id}"><img src="x.jpg"></a>
<a href="/details/${slug}/${id}">${slug.replace(/-/g, " ")}</a>
<div>Price $ 21,995</div><div>Mileage 39,707</div>
<svg>${"<path d=\"M1,2,3\"></path>".repeat(600)}</svg>
<div class="vehicle-snapshot__contact-footer"><a href="/finance?id=97014390&amp;sourceId=3">Apply for Financing</a>
${carfax ? `<a href="${carfax}" target="_blank" rel="noopener" data-trackingid="search-contact-carfax"><img src="https://partnerstatic.carfax.com/img/valuebadge/1own.svg" alt="Show me the CARFAX"></a>` : ""}
</div></div>`;
const GMC = "https://www.carfax.com/vehiclehistory/ar20/YmwKZGqGiClMVXKsZunqlRPTdRfs2CtOAYGDy9zvmPlnoZV5vLc0msnrmx4XtP-1tG5OotIMmEqTf3rCx5twfLr3JlikKxTyIRQ";
const ACURA = "https://www.carfax.com/vehiclehistory/ar20/TiAeSl9n7ZUa12TUp4u4TwxPXl-t0NILSPEk-ZPWHpJYE9VNUSrMRbe9xCdBspNZMVEyLBcPioVtUrT22LdyVvAZBsYIQNcSddE";

test("each car's own CARFAX report link is read from its card on the website", async () => {
  const { parseInventoryPage, carfaxLinkIn } = await import("../../src/lib/inventory/match.ts");
  const html = `<p>Results 1 - 3 of 3</p>${card("used-2024-gmc-sierra-1500", "133990603", GMC)}${card("used-2022-honda-pilot", "134232187", null)}${card("used-2019-acura-ilx", "134196433", ACURA)}`;
  const { listings } = parseInventoryPage(html);
  const by = Object.fromEntries(listings.map((l) => [l.id, l.carfax]));
  assert.equal(by["133990603"], GMC);
  assert.equal(by["134232187"], null); // no badge: never borrows the next car's link
  assert.equal(by["134196433"], ACURA);
  assert.equal(carfaxLinkIn(`<a href="https://www.carfax.com/vehiclehistory/ar20/abc?x=1&amp;y=2">`), "https://www.carfax.com/vehiclehistory/ar20/abc?x=1&y=2");
  assert.equal(carfaxLinkIn(`<img src="https://partnerstatic.carfax.com/img/valuebadge/1own.svg">`), null);
});

test("the AI sends the car's own CARFAX report first, and the VIN link only when the car has none", () => {
  assert.match(describeListing({ ...base, carfax: GMC }, T), new RegExp(`CARFAX report: ${GMC.replace(/[.?]/g, "\\$&")}`));
  assert.doesNotMatch(describeListing({ ...base, carfax: GMC }, T), /carfax\.com\/vehicle\//);
  assert.match(describeListing({ ...base, carfax: null }, T), /carfax\.com\/vehicle\/KMHL54JC5SA442554/);
});
