// Pure part of the "waiting for you" count (kept apart so it can be unit tested).
import { isTollFree } from "../parsers/contact.ts";

export type Draft = { who: string; phone: string | null };

/** One entry per person, skipping company numbers. Pure, so it can be tested. */
export function distinctPeople(drafts: Draft[]): number {
  const seen = new Set<string>();
  for (const d of drafts) {
    const ten = (d.phone ?? "").replace(/\D/g, "").slice(-10);
    if (ten && isTollFree(ten)) continue;
    seen.add(d.who);
  }
  return seen.size;
}

