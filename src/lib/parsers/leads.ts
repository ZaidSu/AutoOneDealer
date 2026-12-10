// Turns any lead-notification email into one consistent lead record.
// Rules from the dealership: subject containing "Loan App" = credit application; subject containing "Lead" = lead.
// No project imports (unit tested directly).
import { containsAdf, niceName, parseAdf } from "./adf.ts";
import { isCoxSender, isLeadReminder, parseAutotrader, parseLeadReminder } from "./autotrader.ts";
import { parseFinanceApplication, parseWebsiteLead } from "./carsforsale.ts";
import { isCarZing, parseCarZing } from "./carzing.ts";
import { findEmail, findPhone, readContact } from "./contact.ts";
import { htmlToLines, htmlToText } from "./html.ts";
import { parseOfferUp } from "./offerup.ts";

export type LeadKind = "application" | "inquiry";

export type ParsedLead = {
  kind: LeadKind;
  provider: string;
  type: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  location: string | null;
  vehicle: string | null;
  vin: string | null;
  stock: string | null;
  comments: string | null;
  applicationId: string | null;
  loanAmount: number | null;
  downPayment: number | null;
  viewUrl: string | null;
};

export type LeadEmail = { from: string; subject: string; text: string; html: string; mailbox?: string };

export function leadKind(subject: string): LeadKind | null {
  if (/^\s*(re|fwd?)\s*:/i.test(subject)) return null; // replies and forwards aren't new leads
  if (/loan app/i.test(subject)) return "application";
  if (/pre-?qualif/i.test(subject)) return "application"; // lender pre-qualifications (Westlake): already approved to finance a car
  if (/\blead\b/i.test(subject)) return "inquiry";
  return null;
}

const PROVIDERS: [RegExp, string][] = [
  [/carfax/i, "Carfax"],
  [/carsforsale/i, "CarsForSale"],
  [/cars\.com/i, "Cars.com"],
  [/edmunds/i, "Edmunds"],
  [/cargurus/i, "CarGurus"],
  [/carzing/i, "CarZing"],
  [/autotrader/i, "Autotrader"],
  [/truecar/i, "TrueCar"],
  [/facebook|meta/i, "Facebook"],
  [/hammer/i, "Hammer"],
  [/myncu/i, "NCU (myncu.com)"],
  [/offerup/i, "OfferUp"],
  [/westlake/i, "Westlake Financial"],
];

export function providerFor(from: string, subject = ""): string {
  const haystack = `${from} ${subject}`;
  for (const [pattern, name] of PROVIDERS) if (pattern.test(haystack)) return name;
  const domain = from.match(/@([\w.-]+)/)?.[1] ?? "";
  return domain.replace(/^(mail|email|reply|notify|leads?)\./, "") || "Email";
}

function typeFromSubject(subject: string, kind: LeadKind): string {
  if (kind === "application") return "Credit application";
  if (/phone|call/i.test(subject)) return "Phone call";
  if (/chat/i.test(subject)) return "Chat";
  if (/\b(text|sms)\b/i.test(subject)) return "Text message";
  return "Inquiry";
}

/** "Cars.com Phone Lead Notice for Auto One Motors - 2014 Cadillac Cts" → "2014 Cadillac Cts" */
function vehicleFromSubject(rawSubject: string): string | null {
  const subject = rawSubject.replace(/\s*[–—-]\s*Carsforsale\.com\s*$/i, ""); // "New Lead – 2017 Toyota Corolla – Carsforsale.com"
  const match = subject.match(/\b((19|20)\d{2}\s+[A-Za-z][\w-]*(\s+[\w-]+){0,2})\s*$/);
  return match ? match[1].trim() : null;
}

function labeled(lines: string[], labels: string[]): string | null {
  const pattern = new RegExp(`^(${labels.join("|")})\\s*:\\s*(.+)$`, "i");
  for (const line of lines) {
    const match = line.match(pattern);
    if (match) return match[2].trim();
  }
  return null;
}

/** Reads "Label:" sections like Cars.com's "From:" block and "Comments:" block. */
function section(lines: string[], heading: string): string[] {
  const start = lines.findIndex((line) => new RegExp(`^${heading}\\s*:?\\s*$`, "i").test(line));
  if (start === -1) return [];
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^-{2,}$/.test(line) || /^[A-Z][\w ]{1,30}:\s*$/.test(line)) break;
    out.push(line);
  }
  return out;
}

function empty(kind: LeadKind, provider: string, type: string): ParsedLead {
  return {
    kind, provider, type, name: null, phone: null, email: null, location: null, vehicle: null, vin: null,
    stock: null, comments: null, applicationId: null, loanAmount: null, downPayment: null, viewUrl: null,
  };
}

/** CarCode leads: the email address is CarCode's no-reply relay (not the shopper's), the comments are mostly CarCode's
 *  boilerplate, and the link opens the chat in CarCode, where the shopper is waiting for the answer. */
export function carCode(adf: { comments: string | null; email: string | null } & Record<string, unknown>) {
  const raw = String(adf.comments ?? "");
  const link = /https?:\/\/\S*carcode\S*/i.exec(raw)?.[0]?.replace(/[)\].,]+$/, "") ?? null;
  const said = raw.split(/\n/).map((l) => l.trim()).filter((l) => /^\[\d{1,2}:\d{2}\s?[AP]M\]/i.test(l)).map((l) => l.replace(/^\[[^\]]+\]\s*/, "")).join("\n");
  const sales = /Sales\s*#\s*(\d+)/i.exec(raw)?.[1];
  return {
    email: adf.email && /no-?reply.*@carcode\.com$/i.test(adf.email) ? null : adf.email,
    comments: [said || null, "Started a text chat on the website through Edmunds CarCode. Answer in CarCode (the shopper is waiting there).", sales ? `CarCode sales #${sales}` : null].filter(Boolean).join("\n"),
    viewUrl: link,
  };
}

export function parseLead(email: LeadEmail): ParsedLead | null {
  const lead = parseLeadEmail(email);
  // A Carfax email with nobody's name, phone or email in it is not a lead (a notice or newsletter), so it isn't saved as one.
  if (lead && lead.provider === "Carfax" && !lead.name && !lead.phone && !lead.email) return null;
  return lead;
}

function parseLeadEmail(email: LeadEmail): ParsedLead | null {
  // 0. OfferUp: a buyer's message about a car. Its subject is "Re: <car>", which would otherwise be skipped as a reply.
  //    The buyer's contact is OfferUp's private reply address: answering there reaches them inside OfferUp.
  const offer = parseOfferUp(email);
  if (offer) {
    return { ...empty("inquiry", "OfferUp", "OfferUp message"), name: offer.name, email: offer.replyAddress, vehicle: offer.vehicle || null, comments: offer.message };
  }
  // A "lead reminder" usually repeats a lead that already arrived (the sync ignores it then), but when the shopper has never been seen
  // before it is the only notice there is, so it is read as a lead.
  if (isLeadReminder(email.from, email.subject)) {
    const r = parseLeadReminder(email);
    if (!r) return null;
    return { ...empty("inquiry", "Autotrader", "Lead reminder"), name: r.name, phone: r.phone, email: r.email, vehicle: r.vehicle, comments: r.comments };
  }
  // Carfax sends its leads from its own addresses, and the subject doesn't always say "lead".
  const fromCarfax = /carfax/i.test(email.from) && !/^\s*(re|fwd?)\s*:/i.test(email.subject) && !/receipt|invoice|newsletter|webinar|unsubscribe/i.test(email.subject);
  // Edmunds CarCode: a shopper started a text chat from the website ("Respond to a New Shopper from Edmunds CarCode").
  const fromCarCode = /carcode\.com/i.test(email.from) && !/^\s*(re|fwd?)\s*:/i.test(email.subject);
  // Autotrader (Cox Automotive) shopper emails: their subjects often say "inquiry" or "message", not "lead".
  const fromAutotrader = /autotrader\.com|coxautoinc\.com/i.test(email.from) && !/^\s*(re|fwd?)\s*:/i.test(email.subject)
    && /inquir|shopper|message|interested|request|question|contact|quote|offer|appointment|availability/i.test(email.subject)
    && !/receipt|invoice|statement|newsletter|webinar|report|performance|account|password|unsubscribe|billing|survey/i.test(email.subject);
  // CarZing (and Westlake's "Customer Inquiry", the same CarZing email): the subject says "Customer Inquiry", not "lead".
  const fromCarZing = isCarZing(email.from, email.subject) && /customer inquiry|lead/i.test(email.subject) && !/^\s*(re|fwd?)\s*:/i.test(email.subject)
    && !/pre-?qualif/i.test(email.subject);
  const kind = leadKind(email.subject) ?? (fromCarfax || fromCarCode || fromAutotrader || fromCarZing ? "inquiry" : null);
  if (!kind) return null;
  const provider = providerFor(email.from, email.subject);
  const lead = empty(kind, provider, typeFromSubject(email.subject, kind));
  const ignore = [email.mailbox ?? ""].filter(Boolean);

  // 1. CarsForSale's own layouts.
  if (/carsforsalemail\.com/i.test(email.from) && email.html) {
    if (kind === "application") {
      const app = parseFinanceApplication(email.html);
      return {
        ...lead, name: app.name, phone: app.phone, email: app.email, location: app.location,
        applicationId: app.applicationId, loanAmount: app.loanAmount, downPayment: app.downPayment, viewUrl: app.viewUrl,
        vehicle: app.vehicle, stock: app.stock,
      };
    }
    const web = parseWebsiteLead(email.html);
    // CarsForSale sends each lead "from" the customer's name ("Robert Palmer <comm+…@carsforsalemail.com>"): a fallback name.
    const fromName = /^\s*"?([^"<@]{2,60}?)"?\s*</.exec(email.from)?.[1]?.trim() ?? null;
    const senderName = fromName && !/cars\s*for\s*sale|carsforsale|no-?reply|comm\b/i.test(fromName) ? fromName : null;
    const historyReport = /history report/i.test(email.subject);
    return { ...lead, name: web.name ?? senderName, phone: web.phone, email: web.email, location: web.location, comments: web.comments, viewUrl: web.replyUrl,
      type: historyReport ? "Pulled a vehicle history report" : "Website inquiry",
      vehicle: web.vehicle ?? vehicleFromSubject(email.subject), stock: web.stock };
  }

  // 1b. CarZing customer inquiries.
  if (fromCarZing) {
    const lines = (email.text.trim() ? email.text.split(/\r?\n/) : email.html ? htmlToLines(email.html) : []).map((l) => l.trim()).filter(Boolean);
    const cz = parseCarZing(lines) ?? (email.html ? parseCarZing(htmlToLines(email.html)) : null);
    if (cz) return { ...lead, kind: "inquiry", provider: "CarZing", type: "Customer inquiry", ...cz, vehicle: cz.vehicle ?? vehicleFromSubject(email.subject) };
  }

  // 2. Westlake Financial pre-qualifications: each label on its own line, the value on the next.
  if (/westlake/i.test(`${email.from} ${email.subject}`) && /pre-?qualif/i.test(email.subject)) {
    const lines = (email.text.trim() ? email.text.split(/\r?\n/) : email.html ? htmlToLines(email.html) : []).map((l) => l.trim()).filter(Boolean);
    return { ...lead, ...parseWestlake(lines, email.subject) };
  }

  // 3. ADF / XML leads (Edmunds, CarGurus, Autotrader…). The XML may be in the text part or escaped inside HTML.
  const adfSource = containsAdf(email.text) ? email.text : email.html && containsAdf(htmlToText(email.html)) ? htmlToText(email.html) : null;
  if (adfSource) {
    const adf = parseAdf(adfSource);
    if (fromCarCode) return { ...lead, ...adf, ...carCode(adf), provider: "Edmunds", type: "CarCode text chat" };
    return {
      ...lead,
      ...adf,
      provider: adf.provider && provider === "Email" ? adf.provider : provider,
      type: adf.type ?? lead.type,
    };
  }

  // 3b. Autotrader / Kelley Blue Book / Car and Driver.
  if (isCoxSender(email.from)) {
    const at = parseAutotrader(email);
    if (at) return { ...lead, ...at, vehicle: at.vehicle ?? vehicleFromSubject(email.subject.replace(/\s*-\s*Owner\s+\d+\s*$/i, "")) };
  }

  // 4. Labeled text layouts (Cars.com and similar). Use whichever version of the body has more detail.
  const textLines = email.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const htmlLines = email.html ? htmlToLines(email.html) : [];
  const lines = htmlLines.length > textLines.length * 1.5 && !textLines.some((l) => /^From\s*:?$/i.test(l)) ? htmlLines : textLines;
  // The dealership's own block (and anything after it) never holds the shopper's details.
  const dealerAt = lines.findIndex((l) => /^dealer(?:ship information)?\s*:?$/i.test(l));
  const all = (dealerAt > 0 ? lines.slice(0, dealerAt) : lines).join("\n");

  const fromBlock = readContact(section(lines, "From").slice(0, 5));
  const shopper = /cars\.com/i.test(email.from) ? carsComShopper(lines) : null;
  const first = labeled(lines, ["First Name"]);
  const last = labeled(lines, ["Last Name"]);
  const year = labeled(lines, ["Year"]);
  const make = labeled(lines, ["Make"]);
  const model = labeled(lines, ["Model"]);
  const commentLines = section(lines, "Comments");

  return {
    ...lead,
    name: fromBlock.name ?? shopper?.name ?? labeled(lines, ["Name", "Full Name", "Customer Name", "Customer"]) ?? ([first, last].filter(Boolean).join(" ") || null),
    phone: fromBlock.phone ?? shopper?.phone ?? findPhone(labeled(lines, ["Phone", "Phone Number", "Mobile", "Cell"]) ?? "") ?? findPhone(all),
    email: fromBlock.email ?? shopper?.email ?? findEmail(labeled(lines, ["Email", "E-mail", "Email Address"]) ?? "", ignore) ?? findEmail(all, ignore),
    location: fromBlock.location,
    vehicle: [year, make, model].filter(Boolean).join(" ") || vehicleFromSubject(email.subject),
    vin: labeled(lines, ["VIN"]),
    stock: labeled(lines, ["Stock Number", "Stock #", "Stock"]),
    comments: commentLines.length ? commentLines.join("\n").slice(0, 1500) : labeled(lines, ["Comments", "Message", "Question"]),
  };
}

/** Cars.com's "You have a new lead from Cars.com" layout: the shopper's name, email and phone sit on their own lines under it. */
function carsComShopper(lines: string[]) {
  const start = lines.findIndex((l) => /new lead from cars\.com/i.test(l));
  if (start === -1) return null;
  const block: string[] = [];
  for (const line of lines.slice(start + 1, start + 7)) {
    if (/^see this shopper|^-{2,}|^vehicle details|^https?:|:$/i.test(line)) break;
    block.push(line);
  }
  if (!block.some((l) => l.includes("@") || /\d{3}\D?\d{4}/.test(l))) return null;
  const contact = readContact(block);
  return { ...contact, name: niceName(contact.name) };
}

const money = (v: string | null) => (v && /\$?\s*[\d,]+(\.\d+)?/.test(v) ? Number(v.replace(/[^\d.]/g, "")) : null);

/** Westlake: "Amount Financed" on one line, "$8,538" on the next. */
function nextAfter(lines: string[], label: RegExp): string | null {
  const i = lines.findIndex((l) => label.test(l));
  return i >= 0 && i + 1 < lines.length ? lines[i + 1] : null;
}

export function parseWestlake(lines: string[], subject: string): Partial<ParsedLead> {
  const all = lines.join("\n");
  // The customer's own contact block (Westlake's phone numbers and emails elsewhere are ignored).
  const start = lines.findIndex((l) => /^customer contact$/i.test(l));
  const end = lines.findIndex((l, i) => i > start && /^need help|^how to get your deal/i.test(l));
  const contact = start >= 0 ? lines.slice(start + 1, end > start ? end : start + 8).filter((l) => !/icon$/i.test(l)) : [];
  const name = contact.find((l) => /^[A-Za-z][A-Za-z .'-]{1,60}$/.test(l) && !/@/.test(l))
    ?? all.match(/^(.+?) has been pre-qualified/m)?.[1]?.trim() ?? null;
  const vehicle = subject.match(/for\s+((19|20)\d{2}\s+.+)$/i)?.[1]?.trim() ?? nextAfter(lines, /^vehicle image$/i);
  const financed = money(nextAfter(lines, /^amount financed$/i));
  const down = money(nextAfter(lines, /^down payment$/i));
  const monthly = nextAfter(lines, /^monthly payment$/i);
  const term = nextAfter(lines, /^term \(months\)$/i);
  const apr = nextAfter(lines, /^apr$/i);
  const price = nextAfter(lines, /^vehicle price$/i);
  const voucher = nextAfter(lines, /^voucher code$/i);
  const expires = nextAfter(lines, /^voucher expires$/i);
  const bringStart = lines.findIndex((l) => /customer brings the following/i.test(l));
  const bring = bringStart >= 0 ? lines.slice(bringStart + 1).filter((l) => !/^dealer instructions|^\(|^this vehicle|westlake/i.test(l)).slice(0, 6) : [];
  const summary = [
    `Pre-qualified by Westlake Financial${vehicle ? ` for the ${vehicle}` : ""}.`,
    [price && `Price ${price}`, down !== null && `$${down.toLocaleString()} down`, financed !== null && `$${financed.toLocaleString()} financed`,
      monthly && `${monthly}/mo`, term && `${term} months`, apr && `${apr} APR`].filter(Boolean).join(", ") + ".",
    voucher ? `Voucher ${voucher}${expires ? `, expires ${expires}` : ""}.` : "",
    bring.length ? `Customer should bring: ${bring.join(", ")}.` : "",
    "A pre-qualification is not a final approval.",
  ].filter(Boolean).join(" ");
  return {
    type: "Pre-qualification",
    name,
    email: findEmail(contact.join("\n"), ["westlakefinancial.com"]) ?? findEmail(all, ["westlakefinancial.com", "prequalify@"]),
    phone: findPhone(contact.join("\n")),
    vehicle,
    vin: all.match(/Last 6 VIN:\s*(\w+)/i)?.[1] ?? null,
    applicationId: voucher,
    loanAmount: financed,
    downPayment: down,
    comments: summary,
  };
}
