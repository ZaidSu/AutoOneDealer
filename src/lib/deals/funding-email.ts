// Lender funding emails, read into a deal's funding status. Pure (relative imports only), so it is unit tested.
// Westlake sends two kinds to the dealership's Gmail, one per deal:
//   "Westlake Financial - Auto One Motors LLC - Funding Notice, DC App #: 120553825"               -> funded, money on the way
//   "Westlake Financial - Auto One Motors LLC - Funding Status Notification, DC App #: 120853001"  -> booked, but funds on hold
// Both list the application number, the customer, the VIN, the net check and the amount financed; the hold one says why.
import { htmlToLines } from "../parsers/html.ts";

export type FundingEmail = {
  lender: string; appNumber: string; customerName: string | null; vin: string | null;
  status: "funded" | "hold"; holdReason: string | null; netCheck: number | null; amountFinanced: number | null;
};

/** The Gmail search for funding emails (cheap: only these two subjects, only from Westlake). */
export const FUNDING_QUERY = `from:westlakefinancial.com (subject:"Funding Notice" OR subject:"Funding Status Notification") -in:sent -in:drafts`;

const amount = (s: string | undefined) => {
  if (!s) return null;
  const n = Number(s.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};

export function parseFundingEmail(input: { from: string; subject: string; text?: string; html?: string }): FundingEmail | null {
  if (!/westlakefinancial\.com/i.test(input.from)) return null;
  const subject = input.subject.replace(/\s+/g, " ");
  const isHold = /Funding Status Notification/i.test(subject);
  const isFunded = !isHold && /Funding Notice/i.test(subject);
  if (!isHold && !isFunded) return null;
  // Westlake puts HTML even in the plain-text part, so both go through the HTML reader. Embedded images are dropped first.
  const raw = [input.html, input.text].filter(Boolean).join("\n").replace(/src="data:[^"]*"/gi, "");
  const lines = htmlToLines(raw);
  const all = lines.join("\n");
  const appNumber = /App\s*#:?\s*(\d{6,12})/i.exec(subject)?.[1] ?? /Application\s*#:?\s*(\d{6,12})/i.exec(all)?.[1];
  if (!appNumber) return null;
  const customerName = /Customer:\s*(.+?)\s+VIN:/i.exec(all)?.[1]?.replace(/\s+/g, " ").trim()
    ?? /Customer:\s*([^\n]+)/i.exec(all)?.[1]?.trim() ?? null;
  const vin = /VIN:\s*([A-HJ-NPR-Z0-9]{17})\b/i.exec(all)?.[1]?.toUpperCase() ?? null;
  const netCheck = amount(/Net Check is\s*\$?\s*([\d,]+\.?\d*)/i.exec(all)?.[1]);
  const amountFinanced = amount(/Amount Financed:?\s*\n?\s*\$?\s*([\d,]+\.?\d*)/i.exec(all)?.[1]);
  let holdReason: string | null = null;
  if (isHold) {
    const at = lines.findIndex((l) => /What'?s Holding your Funds/i.test(l));
    const reason = at >= 0 ? lines.slice(at + 1).find((l) => !/^your net check/i.test(l)) : undefined;
    // "Dealer Compliance Hold - Please contact WFS Dealer Compliance at (888) 333-0196 or your sales rep" -> keep it whole, it says who to call.
    holdReason = reason ? reason.slice(0, 300) : "Westlake put the funds on hold";
  }
  return {
    lender: "Westlake", appNumber, customerName: customerName ? customerName.slice(0, 120) : null, vin,
    status: isHold ? "hold" : "funded", holdReason, netCheck, amountFinanced,
  };
}
