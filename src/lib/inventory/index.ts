// "Is this car still for sale?" The AI checks the dealership's inventory instead of guessing. It reads the copy of the
// website saved in the database (refreshed once a day at 7 pm; AutoDash never opens the website while answering a customer).
// A car that's listed is available; one that isn't is "may be sold, please call". If there is no saved copy, the AI says a
// salesperson will confirm (never "sold").
import type { Inventory } from "./fetch";
import { getDealershipInfo } from "@/lib/ai/settings";
import { describeListing, formatLot, sameModel, similarTo, type Listing } from "./match";
import { readSnapshot } from "./store";

export { type Listing } from "./match";

export type Availability =
  | { status: "available"; match: Listing; exact: boolean }
  | { status: "maybe_sold"; similar: Listing[]; wasListed: Listing | null; confirmed: boolean }
  | { status: "unknown"; reason: string };

type Snapshot = Omit<Inventory, "via"> & { sold: Listing[]; source: "saved" };

async function snapshot(): Promise<Snapshot | null> {
  const saved = await readSnapshot().catch(() => null);
  return saved ? { ...saved, source: "saved" } : null;
}

/** Looks a customer's car up. vin may be the full VIN or the last 6; stock is the lead's stock number. */
export async function checkAvailability(vehicle: string | null | undefined, { vin, stock }: { vin?: string | null; stock?: string | null } = {}): Promise<Availability> {
  if (!vehicle?.trim() && !stock && !vin) return { status: "unknown", reason: "No car was named" };
  const inv = await snapshot();
  if (!inv) return { status: "unknown", reason: "The website couldn't be checked right now" };

  const live = inv.listings.filter((l) => !l.sold);
  const stockId = String(stock ?? "").replace(/\D/g, "");
  if (stockId.length >= 6) {
    const byStock = live.find((l) => l.id === stockId || l.financeId === stockId);
    if (byStock) return { status: "available", match: byStock, exact: true };
  }

  const candidates = sameModel(vehicle, live);
  const wanted = String(vin ?? "").replace(/\s/g, "");
  // Saved VINs settle it without asking the website: the lead's full VIN or last 6 against the cars' own VINs.
  if (wanted.length === 17 || wanted.length === 6) {
    const known = live.filter((l) => l.vin);
    const byVin = known.find((l) => (wanted.length === 17 ? l.vin!.toUpperCase() === wanted.toUpperCase() : l.vin!.toUpperCase().endsWith(wanted.toUpperCase())));
    if (byVin) return { status: "available", match: byVin, exact: true };
  }
  // If one of several matching cars has a deposit on it, the customer is told about one that is still open first.
  if (candidates.length) return { status: "available", match: candidates.find((c) => !c.deposit) ?? candidates[0], exact: candidates.length === 1 };
  // Not on the website. Only say "may be sold" if every page was read; a half-read inventory proves nothing.
  if (!inv.complete) return { status: "unknown", reason: "Only part of the website could be read" };
  if (!vehicle?.trim() || !/\b(?:19|20)\d{2}\b/.test(vehicle)) return { status: "unknown", reason: "The lead didn't name a specific year, make and model" };
  const was = sameModel(vehicle, inv.sold)[0] ?? null;
  return { status: "maybe_sold", similar: similarTo(vehicle, live), wasListed: was, confirmed: false };
}

/** The text the AI gets, so every email and text answers "is it available?" from the inventory instead of guessing. */
export async function availabilityNote(vehicle: string | null | undefined, opts: { vin?: string | null; stock?: string | null; phone?: string } = {}): Promise<string> {
  // The whole lot goes to the AI every time, so it can answer about any car the customer names, not only the one on their lead.
  const lot = await lotNote().catch(() => "");
  const specific = await carNote(vehicle, opts);
  return [specific, lot].filter(Boolean).join("\n\n");
}

/** The car's page on Carfax Car Listings (the same link Carfax puts in its own leads): it shows the car with its Carfax report. */
export const CARFAX_LISTING = "https://www.carfax.com/vehicle/{VIN}";

/** The dealership's Carfax link pattern; Carfax Car Listings' own page for the car when none is set. */
async function carfaxTemplate(): Promise<string> {
  return (await getDealershipInfo().catch(() => null))?.carfaxLink?.trim() || CARFAX_LISTING;
}

/** The list of cars on the lot (empty if the saved copy of the website is missing or too old). */
export async function lotNote(): Promise<string> {
  const snap = await readSnapshot();
  if (!snap) return "";
  return formatLot(snap.listings, { complete: snap.complete, minutesAgo: (Date.now() - snap.fetchedAt) / 60_000, carfax: await carfaxTemplate() });
}

async function carNote(vehicle: string | null | undefined, opts: { vin?: string | null; stock?: string | null; phone?: string }): Promise<string> {
  if (!vehicle?.trim() && !opts.vin && !opts.stock) return "";
  const result = await checkAvailability(vehicle, opts).catch((): Availability => ({ status: "unknown", reason: "The check failed" }));
  const ct = await carfaxTemplate();
  const call = opts.phone ? `call us at ${opts.phone}` : "give the dealership a call";
  if (result.status === "available" && result.match.deposit) {
    return `LIVE INVENTORY CHECK (from our inventory, just now)
RESULT: DEPOSIT TAKEN. ${describeListing(result.match, ct)}.
A customer has put a deposit on this car, so it is spoken for. Do NOT say it is available, do NOT invite them to come see it, and do NOT pressure them. Tell them plainly it has a deposit on it right now, and offer similar cars from the lot (with links) or say a sales rep can let them know if it comes back.`;
  }
  if (result.status === "available") {
    return `LIVE INVENTORY CHECK (from our website inventory, just now)
RESULT: AVAILABLE. ${result.exact ? "This car" : "A car like this"} is listed for sale on our website right now: ${describeListing(result.match, ct)}.
You may say it is available, share that link, and answer questions about its price and mileage from it. Invite them to come see it.`;
  }
  if (result.status === "maybe_sold") {
    const similar = result.similar.length ? `\nSimilar cars that ARE listed right now (offer these, with their links):\n${result.similar.map((l) => `- ${describeListing(l, ct)}`).join("\n")}` : "";
    const was = result.wasListed ? ` It was on our website recently (${describeListing(result.wasListed, ct)}) and is no longer listed.` : "";
    return `LIVE INVENTORY CHECK (from our website inventory, just now)
RESULT: NOT LISTED. ${vehicle ?? "This car"} is not on our website's inventory, so it may be sold.${was}
Tell the customer plainly that this vehicle may be sold, and ask them to ${call} so the team can confirm and help them find something that fits. Do NOT say it is available. Do NOT say it is definitely sold.${similar}`;
  }
  return `LIVE INVENTORY CHECK: could not be done (${result.reason}).
Do not say whether the car is available or sold. Say a salesperson will confirm its availability.`;
}
