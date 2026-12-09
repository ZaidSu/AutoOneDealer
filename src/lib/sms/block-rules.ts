// After ONE failed text to a number, AutoDash stops texting it (every attempt costs money). Pure logic (unit tested directly).
// A failure that is about our own account or connection (not the customer's number) doesn't block anyone.

const OUR_SIDE = /not sent \(our side\)|twilio rejected the login|'from' number|a2p|carriers blocked|texting isn't set up|error (?:2\d{4}(?!\d)(?<!21211)(?<!21614)|3000[12]\b|30007|30010|30034)|twilio error (?:429|5\d\d)|too many requests|authenticat|insufficient funds|account (?:is )?(?:not active|suspended)|time(?:d)? ?out|aborted|fetch failed|network|econn|enotfound|socket/i;

/** True when a failed text means THIS number can't be texted. */
export const isNumberProblem = (error: string | null | undefined): boolean => !OUR_SIDE.test(String(error ?? ""));

export type FailedText = { error: string | null; at: number };

/** The failure that blocks this number, or null. A text FROM the customer after it proves the number works again. */
export function blockingFailure(failures: FailedText[], lastInboundAt: number | null): FailedText | null {
  return failures.find((f) => isNumberProblem(f.error) && (lastInboundAt === null || f.at > lastInboundAt)) ?? null;
}

export const blockedMessage = (error: string | null) =>
  `A text to this number already failed (${(error ?? "not delivered").replace(/\.$/, "")}), so AutoDash won't text it again. Call or email them. If they text you first, texting turns back on.`;
