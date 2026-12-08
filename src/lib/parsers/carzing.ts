// CarZing leads ("CarZing: Customer Inquiry; 2018 TOYOTA TACOMA"), also sent through Westlake ("Westlake: Customer
// Inquiry; …") since CarZing is Westlake's dealer program. Layout (text part):
//   Customer Contact / <name> / <email> / <phone> / Customer's message / <message> / The above customer sales leads… /
//   Vehicle Info / *2018 TOYOTA TACOMA* / TRD SPORT / 89,108 miles / $22,995 / Stock #: / Last 6 VIN: 174690
import { readContact } from "./contact.ts";

/** CarZing leads from this day on get the AI's first email and text (they weren't read before December 8, 2026). */
export const CARZING_FROM = new Date("2026-11-01T05:00:00Z"); // midnight Nov 1, Dallas time

export const isCarZing = (from: string, subject: string) =>
  /carzing\.com/i.test(from) || (/westlakefinancial\.com/i.test(from) && /customer inquiry/i.test(subject));

/** "Garc&amp;#237;a" (CarZing escapes twice) -> "García". */
function decode(s: string): string {
  let out = s;
  for (let i = 0; i < 2; i++) {
    out = out.replace(/&amp;/g, "&").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  }
  return out;
}

export type CarZingLead = { name: string | null; phone: string | null; email: string | null; location: string | null; comments: string | null; vehicle: string | null; vin: string | null; stock: string | null };

export function parseCarZing(lines: string[]): CarZingLead | null {
  const clean = lines.map((l) => decode(l.trim())).filter((l) => l && !/^-{3,}$/.test(l) && !/^\(\s*https?:\/\/\S*\s*\)$/.test(l) && !/^\(\s*\)$/.test(l));
  const at = (re: RegExp, from = 0) => { const i = clean.slice(from).findIndex((l) => re.test(l)); return i < 0 ? -1 : i + from; };
  const contactAt = at(/^Customer Contact$/i);
  const messageAt = at(/^Customer'?s message$/i);
  if (contactAt < 0) return null;
  const contact = readContact(clean.slice(contactAt + 1, messageAt > contactAt ? messageAt : contactAt + 5));
  const endAt = at(/^The above customer sales lead/i, messageAt + 1);
  const message = messageAt >= 0 ? clean.slice(messageAt + 1, endAt > messageAt ? endAt : messageAt + 6).join("\n").trim() : "";
  const infoAt = at(/^Vehicle Info$/i);
  let vehicle: string | null = null;
  let stock: string | null = null;
  let vin: string | null = null;
  if (infoAt >= 0) {
    const title = clean.slice(infoAt + 1).find((l) => /^\*.*\*$/.test(l));
    const name = title?.replace(/\*/g, "").trim();
    if (name) {
      const trimLine = clean[clean.indexOf(title!) + 1];
      const trim = trimLine && !/miles|^\$|^stock|^last 6/i.test(trimLine) ? trimLine : "";
      vehicle = titleCase(`${name} ${trim}`.trim());
    }
    stock = /^Stock #:\s*(\S.*)$/i.exec(clean.slice(infoAt).find((l) => /^Stock #:/i.test(l)) ?? "")?.[1] ?? null;
    vin = /^Last 6 VIN:\s*([A-Z0-9]{6})$/i.exec(clean.slice(infoAt).find((l) => /^Last 6 VIN:/i.test(l)) ?? "")?.[1] ?? null;
  }
  // Some CarZing leads ("I saved your 2017 Dodge Charger as a favorite…") leave Vehicle Info empty: the car is in the message.
  if (!vehicle) vehicle = /\byour (\d{4} [A-Za-z][\w-]*(?: [A-Z0-9][\w-]*){1,3})/.exec(message)?.[1] ?? null;
  const zip = /\bin the (\d{5}) area\b/i.exec(message)?.[1] ?? null;
  return {
    name: contact.name ? decode(contact.name) : null, phone: contact.phone, email: contact.email, location: contact.location ?? zip,
    // Only the last 6 of the VIN come in, so they go in the comments (a partial VIN in the VIN field would match nothing).
    comments: [message, vin ? `Last 6 of the VIN: ${vin}` : null].filter(Boolean).join("\n") || null, vehicle, vin: null, stock,
  };
}

/** "2018 TOYOTA TACOMA TRD SPORT" -> "2018 Toyota Tacoma TRD Sport" (short all-caps words like TRD, LX, AWD stay). */
function titleCase(s: string): string {
  return s.split(/\s+/).map((w) => (/^\d/.test(w) || (w.length <= 3 && /^[A-Z0-9-]+$/.test(w)) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(" ");
}
