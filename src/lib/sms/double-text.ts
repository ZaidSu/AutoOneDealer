// No double texting: the AI never sends a second text in a row to someone who hasn't answered, except the ONE follow-up.
// A customer who stays quiet gets two texts in total (the first text and one follow-up). Pure logic, no imports (unit tested directly).

export type AutoKind =
  | "first" // the first text to a new lead
  | "followup" // the one check-in after they went quiet
  | "reply" // an answer to something the customer wrote (they are waiting, so this is never double texting)
  | "purchase"; // the after-purchase thank-you / review text (a different conversation)

/** How many texts we already sent them since they last wrote to us (counting all of ours: the AI's and the team's). */
export function autoTextAllowed(kind: AutoKind, sentSinceTheyWrote: number): { ok: true } | { ok: false; why: string } {
  if (kind === "reply" || kind === "purchase") return { ok: true };
  if (kind === "first") {
    return sentSinceTheyWrote === 0 ? { ok: true } : { ok: false, why: "they were already texted and haven't answered, so no second text in a row" };
  }
  return sentSinceTheyWrote <= 1 ? { ok: true } : { ok: false, why: "they already got two texts without answering, so the AI leaves them alone" };
}

/** What the activity note says when a new inquiry from someone we already text is NOT texted again. */
export function alsoAskedNote(vehicle: string | null | undefined, provider: string | null | undefined): string {
  const car = String(vehicle ?? "").trim();
  const from = String(provider ?? "").trim();
  return `Also asked about ${car || "another car"}${from ? ` (${from})` : ""}. Not texted again: they were already texted, and the AI doesn't text the same person twice.`;
}
