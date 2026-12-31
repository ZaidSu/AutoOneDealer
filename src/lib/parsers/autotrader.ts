// Autotrader, Kelley Blue Book and Car and Driver leads (all sent by Cox Automotive in the same layout). The email ends with
// Autotrader's own support number, so only the "Customer Information" block is ever used for the person's contact details.
// No project imports other than the parser helpers (unit tested directly).
import { niceName } from "./adf.ts";
import { EMAIL, normalizePhone } from "./contact.ts";
import { htmlToLines } from "./html.ts";

export type AutotraderLead = {
  name: string | null; phone: string | null; email: string | null; location: string | null;
  vehicle: string | null; vin: string | null; comments: string | null; viewUrl: string | null;
};

export const isCoxSender = (from: string) => /@(?:[\w-]+\.)*(?:autotrader|kbb|coxautoinc)\.com/i.test(from);

/** "Autotrader Shopper Lead Reminder: ..." repeats a lead that already arrived. */
export const isLeadReminder = (from: string, subject: string) => isCoxSender(from) && /\breminder\b/i.test(subject);

const LABELS = ["Name", "E-?Mail(?: Address)?", "Phone", "Best Contact Time", "ZIP Code", "Buyer Comments", "Shopper Location", "Lead Type",
  "Make", "Model", "Year", "Price", "Mileage", "Body Style", "Color", "Cylinders", "Transmission", "Engine", "Stock(?: Number| #)?", "VIN", "Trim"];
const ANY_LABEL = new RegExp(`^(?:${LABELS.join("|")})\\s*:`, "i");
const HEADING = /^(?:vehicle information|customer information|fraud awareness|if you have any questions|this email was sent by)/i;
const NOTHING = /^(?:customer did not specify|not provided(?: by shopper)?|n\/?a|none|unknown)\.?$/i;

/** The value after "Label:", on the same line or the next one. */
function field(lines: string[], label: string): string | null {
  const pattern = new RegExp(`^${label}\\s*:\\s*(.*)$`, "i");
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(pattern);
    if (!m) continue;
    let value = m[1].trim();
    const next = lines[i + 1] ?? "";
    if (!value && next && !ANY_LABEL.test(next) && !HEADING.test(next)) value = next.trim();
    return value && !NOTHING.test(value) ? value : null;
  }
  return null;
}

/** The shopper's email address under an "Email:" label. Autotrader sometimes puts a tracking link on the line after the label and the real address below it,
 *  so look at the next few lines (stopping at the next label) and take the first thing that really is an address. */
function emailNear(lines: string[]): string | null {
  const i = lines.findIndex((l) => /^e-?mail(?: address)?\s*:/i.test(l));
  if (i === -1) return null;
  const chunk = [lines[i].replace(/^[^:]*:\s*/, "")];
  for (const l of lines.slice(i + 1, i + 5)) { if (ANY_LABEL.test(l) || HEADING.test(l)) break; chunk.push(l); }
  for (const raw of chunk.join(" ").split(/\s+/)) {
    const t = raw.replace(/^mailto:/i, "").replace(/^[<(\[]+|[>)\],.;]+$/g, "");
    if (t && !/^https?:/i.test(t) && EMAIL.test(t)) return t.toLowerCase();
  }
  return null;
}

/** Everything the shopper wrote, up to the next section. Autotrader's list of "other vehicles" is left out. */
function buyerComments(lines: string[]): string | null {
  const start = lines.findIndex((l) => /^buyer comments\s*:/i.test(l));
  if (start === -1) return null;
  const out = [lines[start].replace(/^buyer comments\s*:\s*/i, "")];
  for (const line of lines.slice(start + 1)) {
    if (HEADING.test(line) || ANY_LABEL.test(line) || /^other vehicles this shopper/i.test(line)) break;
    out.push(line);
  }
  return out.join("\n").trim().slice(0, 1500) || null;
}

/** Autotrader's note about a phone call to its tracking number, in plain words (the recording link is left out). */
function phoneCall(text: string): string | null {
  if (!/called your call tracking number/i.test(text)) return null;
  const answered = /call answer status\s*:?\s*(not ?answered|answered)/i.exec(text)?.[1];
  const how = !answered ? "" : /^not/i.test(answered) ? " Nobody answered, so call them back." : " The call was answered.";
  return `They called the dealership from the Autotrader listing.${how}`;
}

export function parseAutotrader(email: { text: string; html: string }): AutotraderLead | null {
  const fromHtml = email.html ? htmlToLines(email.html.replace(/<\/?blockquote\b[^>]*>/gi, "<br>")) : [];
  const fromText = email.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const has = (ls: string[]) => ls.some((l) => /^(?:name|e-?mail(?: address)?|phone|shopper location)\s*:/i.test(l));
  const lines = has(fromHtml) ? fromHtml : has(fromText) ? fromText : null;
  if (!lines) return null;

  // Contact details come only from above the vehicle section, never from the footer.
  const end = lines.findIndex((l) => /^vehicle information/i.test(l) || /^if you have any questions/i.test(l));
  const contact = end > 0 ? lines.slice(0, end) : lines;
  const email_ = emailNear(contact) ?? field(contact, "E-?Mail(?: Address)?")?.split(/\s+/)[0]?.toLowerCase() ?? null;
  const zip = field(contact, "ZIP Code")?.match(/^\d{5}/)?.[0] ?? null;
  const city = field(contact, "Shopper Location");
  const year = field(lines, "Year");
  const make = field(lines, "Make");
  const model = field(lines, "Model");
  const trim = field(lines, "Trim");
  const car = [year, make, model, trim && !(model ?? "").toLowerCase().includes(trim.toLowerCase()) ? trim : null].filter(Boolean).join(" ");
  const said = buyerComments(contact);
  const appointment = /requested a test drive[^\n]*\n\s*(\d{1,2}\/\d{1,2}\/\d{4} at \d{1,2}:\d{2}[^\n]*)/i.exec(lines.join("\n"))?.[1]?.trim();
  const comments = [
    phoneCall(said ?? lines.join("\n")) ?? said,
    appointment ? `Asked for a test drive on ${appointment}.` : null,
  ].filter(Boolean).join("\n") || null;
  const name = field(contact, "Name");

  return {
    name: name && !/@|\d{3}/.test(name) ? niceName(name) : null,
    phone: normalizePhone(field(contact, "Phone")),
    email: email_ && EMAIL.test(email_) ? email_ : null,
    location: city ? `${city.replace(/\s*,\s*/, ", ")}${zip ? ` ${zip}` : ""}` : zip,
    vehicle: car || null,
    vin: field(lines, "VIN")?.match(/^[A-HJ-NPR-Z0-9]{17}$/i)?.[0]?.toUpperCase() ?? null,
    comments,
    viewUrl: /https:\/\/www\.autotrader\.com\/lead-dashboard\/[\w-]+/i.exec(`${email.html}\n${email.text}`)?.[0] ?? null,
  };
}

/** The shopper in an "Autotrader Shopper Lead Reminder" email ("Recent Lead": Name, Phone, Email, Vehicle Year / Make / Model, Trim, Price).
 *  Returns null when the email has no way to reach the shopper. */
export function parseLeadReminder(email: { text: string; html: string }): AutotraderLead | null {
  const fromHtml = email.html ? htmlToLines(email.html) : [];
  const fromText = email.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const has = (ls: string[]) => ls.some((l) => /^phone\s*:/i.test(l));
  const lines = has(fromText) ? fromText : has(fromHtml) ? fromHtml : null;
  if (!lines) return null;
  const email_ = emailNear(lines) ?? field(lines, "E-?Mail(?: Address)?")?.split(/\s+/)[0]?.toLowerCase() ?? null;
  const phone = normalizePhone(field(lines, "Phone"));
  const name = field(lines, "Name");
  const trim = field(lines, "Trim");
  const model = field(lines, "(?:Vehicle )?Model");
  const car = [field(lines, "(?:Vehicle )?Year"), field(lines, "(?:Vehicle )?Make"), model, trim && !(model ?? "").toLowerCase().includes(trim.toLowerCase()) ? trim : null]
    .filter(Boolean).join(" ");
  if (!phone && !(email_ && EMAIL.test(email_))) return null;
  const price = field(lines, "Price");
  return {
    name: name && !/@|\d{3}/.test(name) ? niceName(name) : null,
    phone, email: email_ && EMAIL.test(email_) ? email_ : null,
    location: null, vehicle: car || null, vin: null,
    comments: `Autotrader's 24-hour reminder: this shopper is interested in the ${car || "car"}${price ? ` (listed at ${price.replace(/\.00$/, "")})` : ""}. They may not have been contacted yet.`,
    viewUrl: null,
  };
}
