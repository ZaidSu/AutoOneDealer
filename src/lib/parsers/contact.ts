// Shared helpers for pulling contact details out of lead emails. No project imports (unit tested directly).

export type Contact = { name: string | null; phone: string | null; email: string | null; location: string | null };

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_ANYWHERE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_LINE = /^[+()\d\s.-]+$/;
const LOCATION = /,\s*[A-Za-z]{2}(\s+\d{5})?$/;

export function digits(value: string) {
  return value.replace(/\D/g, "");
}

/** A real US number: the area code and the exchange (the next 3 digits) never start with 0 or 1. "1214306160" is a
 *  mistyped number (an extra 1 in front, a digit missing at the end): texts to it can never arrive, so it isn't used. */
export const isUsNumber = (ten: string) => /^[2-9]\d{2}[2-9]\d{6}$/.test(ten);

/** 800/888/877... numbers belong to companies (listing sites' support lines, lenders), never to a shopper. Taking one from
 *  an email's footer once merged many people into one "customer" and texted Autotrader's support line again and again. */
export const isTollFree = (ten: string) => /^8(?:00|33|44|55|66|77|88)\d{7}$/.test(ten);

export function normalizePhone(value: string | null | undefined): string | null {
  const d = digits(String(value ?? ""));
  const ten = d.length === 10 ? d : d.length === 11 && d.startsWith("1") ? d.slice(1) : null;
  return ten && isUsNumber(ten) && !isTollFree(ten) ? ten : null;
}

export function isPhone(line: string) {
  return PHONE_LINE.test(line) && normalizePhone(line) !== null;
}

/** Reads a block of name / phone / email / "City, ST" lines in any order. */
export function readContact(lines: string[]): Contact {
  const contact: Contact = { name: null, phone: null, email: null, location: null };
  for (const line of lines) {
    if (!contact.phone && isPhone(line)) contact.phone = normalizePhone(line);
    else if (!contact.email && EMAIL.test(line)) contact.email = line.toLowerCase();
    else if (!contact.location && LOCATION.test(line)) contact.location = line.replace(/\s*,\s*/, ", ");
    else if (!contact.name) contact.name = line;
  }
  return contact;
}

/** Finds the first email in free text that isn't in the ignore list. */
export function findEmail(text: string, ignore: string[] = []): string | null {
  const skip = ignore.map((e) => e.toLowerCase());
  for (const match of text.match(EMAIL_ANYWHERE) ?? []) {
    const email = match.toLowerCase();
    if (!skip.includes(email) && !/(no-?reply|support|notifications?|leads?)@/.test(email)) return email;
  }
  return null;
}

/** Finds the first US phone number written anywhere in free text. */
export function findPhone(text: string): string | null {
  for (const match of text.match(/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g) ?? []) {
    const phone = normalizePhone(match);
    if (phone) return phone;
  }
  return null;
}
