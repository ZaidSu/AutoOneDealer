// The card processing fee the customer pays. Pure (relative imports only) so it can be unit tested.
// Texas Finance Code 348.416 allows a fee for an electronic payment only if it is reasonably related to the processing cost
// and does not exceed the lesser of $10 or 5% of the payment, so the fee is capped at that.
export const CARD_PCT = 0.029; // Square: 2.9% + 30 cents for an online card payment
export const CARD_FLAT_CENTS = 30;
export const FEE_CAP_CENTS = 1000;
export const FEE_CAP_PCT = 0.05;

/** What the customer adds on top of `amountCents` when paying by card (0 when the fee is switched off). */
export function cardFeeCents(amountCents: number, on = true): number {
  if (!on || !(amountCents > 0)) return 0;
  const cost = Math.ceil((CARD_PCT * amountCents + CARD_FLAT_CENTS) / (1 - CARD_PCT)); // enough that what Square keeps is covered
  return Math.max(0, Math.min(cost, FEE_CAP_CENTS, Math.floor(amountCents * FEE_CAP_PCT)));
}
