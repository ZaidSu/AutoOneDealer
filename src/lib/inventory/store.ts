// The dealership's inventory, kept in the database: every car on the website, when we first saw it, and what sold.
// The timer copies the website here every 5 minutes. A car that disappears from the website for 3 checks in a row
// (15 minutes, with every page read each time) is recorded as sold; staff can correct that by hand.
import { readyDb } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/db/data";
import { foldAttempts, type Attempt, type PageStats } from "./attempts";
import { fetchInventory, getHtml, type Inventory } from "./fetch";
import { cached, dropCached } from "@/lib/utils/cache";
import { seedText } from "./seed";
import { makeSlug, matchSheetCar, priceChanges, sheetTitle, type ExistingCar, type PriceChange } from "./sheet-match";
import type { SheetCar } from "./sheet-parse";
import { dailyReadDue, inReadWindow, localClock } from "./schedule";
import { dealership } from "@/lib/dealership";
import { makeAndModel, mergePageStore, parseDetailPage, parsePastedInventory, type Listing, type PageStore } from "./match";

export type SyncState = { at: number; ok: boolean; count: number; complete: boolean; added: number; sold: number; error: string | null; via?: "direct" | "helper" | "pushed" | "pasted"; pagesRead?: number; pagesExpected?: number | null };
const SYNC_KEY = "inventory_sync";

export async function getSyncState(): Promise<SyncState | null> {
  try { const raw = await getSetting(SYNC_KEY); return raw ? (JSON.parse(raw) as SyncState) : null; } catch { return null; }
}

const FRESH_MS = 30 * 60_000;
const BACKOFF_MS = 30 * 60_000;
/** A pasted copy stays trusted for a day (like a daily feed would). The website's own reads are only trusted for 30 minutes. */
const PASTED_FRESH_MS = 24 * 3600_000;

/** Reads the website from the server: every page, in one go. The timer does this once a day at 7 pm (see runDailyRead), and
 *  "Check website now" does it on request. If the dealership computer has sent the inventory recently, that is used instead. */
export async function syncInventory(opts: { force?: boolean } = {}): Promise<SyncState> {
  const prev = await getSyncState();
  // A copy sent from the dealership computer, or pasted by hand, is used instead of reading the website from here.
  if (!opts.force && prev?.ok && ((prev.via === "pushed" && Date.now() - prev.at < 40 * 60_000) || (prev.via === "pasted" && Date.now() - prev.at < PASTED_FRESH_MS))) return prev;
  // Turned away last time? Don't keep asking (that can get AutoDash blocked for longer): wait 30 minutes between tries.
  // A person pressing "Check website now" always goes through.
  if (!opts.force && prev && !prev.ok && Date.now() - prev.at < BACKOFF_MS) return prev;
  let inv: Inventory;
  try { inv = await fetchInventory(); } catch (e) { await saveAttempts((e as { attempts?: Attempt[] }).attempts); return recordFailure(e instanceof Error ? e.message : "Couldn't read the website", prev); }
  await saveAttempts(inv.attempts);
  return applyInventory(await mergeWithRecent(inv));
}

const DAILY_KEY = "inventory_daily_day";
/** The once-a-day read: runs from the timer during the 7 pm hour (dealership time) until one succeeds, then not again until tomorrow.
 *  A failed read is tried once more 30 minutes later, still inside the hour. */
export async function runDailyRead(): Promise<string> {
  const now = Date.now();
  const lastDone = await getSetting(DAILY_KEY).catch(() => null);
  if (!dailyReadDue(now, dealership.timeZone, lastDone)) return "not due";
  const state = await syncInventory();
  if (state.ok) await setSetting(DAILY_KEY, localClock(now, dealership.timeZone).day).catch(() => undefined);
  return state.ok ? `read ${state.count} cars` : `failed: ${state.error ?? "unknown"}`;
}
/** True during the 7 pm hour: the only time the car pages are opened for VINs and photos. */
export const inDailyWindow = () => inReadWindow(Date.now(), dealership.timeZone);

const STATS_KEY = "inventory_page_stats";
/** Adds this run's page-by-page results to the running totals shown to the developer. */
async function saveAttempts(attempts: Attempt[] | undefined) {
  if (!attempts?.length) return;
  try {
    const raw = await getSetting(STATS_KEY);
    await setSetting(STATS_KEY, JSON.stringify(foldAttempts(raw ? (JSON.parse(raw) as PageStats) : {}, attempts, Date.now())));
  } catch { /* the totals are only a diagnostic */ }
}
export async function getPageStats(): Promise<PageStats> {
  try { const raw = await getSetting(STATS_KEY); return raw ? (JSON.parse(raw) as PageStats) : {}; } catch { return {}; }
}
export async function resetPageStats() { await setSetting(STATS_KEY, "{}").catch(() => undefined); }

const PAGES_KEY = "inventory_pages";
const PAGE_MAX_AGE_MS = 25 * 60_000;
async function loadPageStore(): Promise<PageStore> {
  try { const raw = await getSetting(PAGES_KEY); return raw ? (JSON.parse(raw) as PageStore) : {}; } catch { return {}; }
}
/** Adds pages read in the last 25 minutes to this read, so pages read on different runs still add up to the whole website. */
async function mergeWithRecent(inv: Inventory): Promise<Inventory> {
  if (!inv.parts) return inv;
  const m = mergePageStore(await loadPageStore(), inv.parts, Date.now(), PAGE_MAX_AGE_MS);
  await setSetting(PAGES_KEY, JSON.stringify(m.store)).catch(() => undefined);
  return { ...inv, listings: m.listings, complete: m.complete, pagesRead: m.read, pagesExpected: m.expected };
}

/** A failed read is saved so the Inventory page can say why, unless a good copy from the last 30 minutes exists (then that one stays). */
async function recordFailure(error: string, prev: SyncState | null): Promise<SyncState> {
  if (prev?.ok && Date.now() - prev.at < (prev.via === "pasted" ? PASTED_FRESH_MS : FRESH_MS)) return { ...prev, ok: false, error };
  const state: SyncState = { at: Date.now(), ok: false, count: prev?.count ?? 0, complete: false, added: 0, sold: 0, error };
  await setSetting(SYNC_KEY, JSON.stringify(state)).catch(() => undefined);
  return state;
}

/** Saves a read of the website (from the server, or sent by the dealership computer) into the inventory table. */
export async function applyInventory(inv: Inventory): Promise<SyncState> {
  dropCached("inv:");
  const sql = await readyDb();
  if (!sql) return recordFailure("The database isn't connected.", await getSyncState());
  const started = new Date();
  const toRow = (l: Listing) => {
    const { make, model } = makeAndModel(l);
    return { id: l.id, finance_id: l.financeId, url: l.url, year: l.year, make, model, slug: l.slug, title: l.title || `${l.year ?? ""} ${make} ${model}`.trim(), price: l.price, mileage: l.mileage, image_url: null, carfax_url: l.carfax ?? null };
  };
  const live = inv.listings.filter((l) => !l.sold).map(toRow);
  const flagged = inv.listings.filter((l) => l.sold).map(toRow);
  const shape = "id text, finance_id text, url text, year int, make text, model text, slug text, title text, price int, mileage int, image_url text, carfax_url text";
  const cols = "id, finance_id, url, year, make, model, slug, title, price, mileage, image_url, carfax_url";
  let added = 0;
  const before = new Set((await sql`select id from inventory`).map((r) => r.id as string));
  added = live.filter((r) => !before.has(r.id)).length;

  for (let i = 0; i < live.length; i += 200) {
    await sql`insert into inventory (${sql.unsafe(cols)}, status, last_seen, missed)
      select ${sql.unsafe(cols)}, 'available', now(), 0 from jsonb_to_recordset(${sql.json(live.slice(i, i + 200))}::jsonb) as x(${sql.unsafe(shape)})
      on conflict (id) do update set finance_id = excluded.finance_id, url = excluded.url, year = excluded.year, make = excluded.make, model = excluded.model,
        slug = excluded.slug, title = excluded.title, price = excluded.price, mileage = excluded.mileage, image_url = coalesce(excluded.image_url, inventory.image_url), carfax_url = coalesce(excluded.carfax_url, inventory.carfax_url), last_seen = now(), missed = 0, updated_at = now(),
        -- A car that left the website and came back is available again, unless staff marked it sold by hand.
        -- A deleted car stays deleted even if the website lists it. Otherwise: available again, unless staff marked it sold by hand.
        status = case when inventory.status in ('deleted', 'removed', 'replaced', 'duplicate', 'unconfirmed') then inventory.status when inventory.sold_by is not null then inventory.status else 'available' end,
        sold_at = case when inventory.sold_by is not null then inventory.sold_at else null end,
        sold_price = case when inventory.sold_by is not null then inventory.sold_price else null end,
        sold_note = case when inventory.sold_by is not null then inventory.sold_note else null end`;
  }
  // Cards the website itself marks Sold. A car we already had for sale and now see as Sold sold sometime since: dated now.
  // A car we have never had on the lot that is already Sold on the website is NOT added to AutoDash at all (no row is created).
  let soldNow = 0;
  const flaggedIds = flagged.map((r) => r.id);
  if (flaggedIds.length) {
    const rows = await sql`update inventory set last_seen = now(), updated_at = now(),
        status = 'sold', sold_at = now(), sold_price = coalesce(sold_price, price), sold_note = 'Marked sold on the website'
      where id = any(${flaggedIds}) and status = 'available' returning id`;
    soldNow += rows.length;
  }
  // Cars that came from the daily inventory sheet (ids "sheet-…") are replaced by the website's own row for the same car (same year,
  // make and mileage), which carries the link. The sheet's VIN is copied over first.
  await sql`update inventory w set vin = coalesce(w.vin, s.vin) from inventory s
    where s.id like 'sheet-%' and w.id not like 'sheet-%' and w.status = 'available' and w.year = s.year and w.mileage = s.mileage and lower(w.make) = lower(s.make)`;
  await sql`delete from inventory s where s.id like 'sheet-%' and exists (select 1 from inventory w where w.id not like 'sheet-%' and w.status = 'available'
    and w.year = s.year and w.mileage = s.mileage and lower(w.make) = lower(s.make))`;
  // A car deleted by staff (not the dealership's own) stays deleted: any other row for the same car (same name and mileage), like one
  // that the website lists under a new id, is deleted too.
  await sql`update inventory r set status = 'deleted', deleted_at = now(), updated_at = now() where r.status not in ('deleted', 'removed', 'replaced') and exists (
    select 1 from inventory d where d.status in ('deleted', 'removed') and d.id <> r.id and lower(d.title) = lower(r.title) and d.mileage is not distinct from r.mileage)`;
  // Cars added from pasted text have made-up ids and no link. Once the website itself has been read in full, every real car is in the
  // table with its own link, so the made-up copies on the lot go (whether or not they matched a real one by name).
  if (inv.complete && inv.via !== "pasted") {
    await sql`delete from inventory where id like 'txt-%' and status in ('available', 'ignored')`;
  }
  // Duplicates: the same car listed twice (same name and mileage, or the same VIN). The newest copy stays on the lot; the other is set
  // aside as "duplicate" (hidden everywhere, but remembered so the website listing it again doesn't bring it back).
  await sql`update inventory a set status = 'duplicate', updated_at = now() from inventory b
    where a.id <> b.id and a.status = 'available' and b.status = 'available' and a.sold_by is null
      and ((a.mileage is not null and a.mileage = b.mileage and lower(a.title) = lower(b.title)) or (a.vin is not null and a.vin = b.vin))
      and (b.last_seen > a.last_seen or (b.last_seen = a.last_seen and b.id > a.id))`;
  // If the copy that stayed has since left the website but the other is still listed, the other is the car on the lot.
  await sql`update inventory d set status = 'available', missed = 0, updated_at = now() where d.status = 'duplicate' and d.last_seen >= ${started}
    and not exists (select 1 from inventory k where k.status = 'available' and k.id <> d.id
      and ((d.mileage is not null and k.mileage = d.mileage and lower(k.title) = lower(d.title)) or (d.vin is not null and k.vin = d.vin)))`;
  // Cars that weren't on the website this time. Only counted when every page was read, so a half-loaded website
  // can't make cars look sold; and only after 3 checks in a row.
  if (inv.complete) {
    await sql`update inventory set missed = missed + 1, updated_at = now() where status = 'available' and last_seen < ${started}`;
    const gone = await sql`update inventory set status = 'sold', sold_at = now(), sold_price = price, sold_by = null, sold_note = 'Left the website', updated_at = now()
      where status = 'available' and missed >= 3 returning id`;
    soldNow += gone.length;
  }
  await reconcileVins(sql);
  const state: SyncState = { at: Date.now(), ok: true, count: live.length, complete: inv.complete, added, sold: soldNow, error: null, via: inv.via, pagesRead: inv.pagesRead, pagesExpected: inv.pagesExpected };
  await setSetting(SYNC_KEY, JSON.stringify(state)).catch(() => undefined);
  await setSetting("inventory_last_good", String(state.at)).catch(() => undefined);
  return state;
}

// ---- reading ----
export type StoredCar = {
  id: string; url: string | null; year: number | null; make: string | null; model: string | null; slug: string | null; title: string; price: number | null; mileage: number | null;
  status: "available" | "sold" | "deleted"; firstSeen: number; lastSeen: number; soldAt: number | null; soldPrice: number | null; soldBy: string | null; soldNote: string | null; soldCustomerKey: string | null; soldCustomerName: string | null; depositAt: number | null;
  vin: string | null; imageUrl: string | null; images: string[];
  /** The car's own CARFAX report link from the website, when it has one. */ carfax: string | null;
};
const ms = (v: unknown) => (v ? new Date(v as string).getTime() : null);
const toCar = (r: Record<string, unknown>): StoredCar => ({
  id: r.id as string, url: (r.url as string) ?? null, year: (r.year as number) ?? null, make: (r.make as string) ?? null, model: (r.model as string) ?? null, slug: (r.slug as string) ?? null,
  title: (r.title as string) || [r.year, r.make, r.model].filter(Boolean).join(" "), price: (r.price as number) ?? null, mileage: (r.mileage as number) ?? null,
  status: r.status as "available" | "sold" | "deleted", firstSeen: ms(r.first_seen) ?? 0, lastSeen: ms(r.last_seen) ?? 0, soldAt: ms(r.sold_at), soldPrice: (r.sold_price as number) ?? null,
  soldBy: (r.sold_by as string) ?? null, soldNote: (r.sold_note as string) ?? null,
  soldCustomerKey: (r.sold_customer_key as string) ?? null, soldCustomerName: (r.sold_customer_name as string) ?? null, depositAt: ms(r.deposit_at),
  vin: (r.vin as string) ?? null, imageUrl: (r.image_url as string) ?? null, images: Array.isArray(r.images) ? (r.images as string[]) : [],
  carfax: (r.carfax_url as string) ?? null,
});

/** The columns the pages and the AI use. (Never `select *` here: this is read on every page and every reply, and the extra columns are saved data that is sent for nothing.) */
const CAR_COLS = "id, finance_id, url, year, make, model, slug, title, price, mileage, vin, status, first_seen, last_seen, sold_at, sold_by, sold_customer_key, sold_customer_name, sold_note, sold_price, deposit_at, carfax_url";

export async function listCars(status: "available" | "sold" | "deleted", limit = 200): Promise<StoredCar[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = status === "available"
    ? await sql`select ${sql.unsafe(CAR_COLS)} from inventory where status = 'available' order by price desc nulls last limit ${limit}`
    : status === "deleted"
    ? await sql`select ${sql.unsafe(CAR_COLS)} from inventory where status = 'deleted' order by updated_at desc limit ${limit}`
    : await sql`select ${sql.unsafe(CAR_COLS)} from inventory where status = 'sold' order by sold_at desc nulls last limit ${limit}`;
  return rows.map(toCar);
}

/** When the lot was last copied successfully: the saved time of the last good read, or (for copies made before that was saved)
 *  the newest time any car on the lot was seen. Pasted text and the dealership computer's pushes count too. */
async function lastGoodAt(sql: NonNullable<Awaited<ReturnType<typeof readyDb>>>): Promise<number | null> {
  const saved = Number(await getSetting("inventory_last_good").catch(() => null)) || null;
  if (saved) return saved;
  const [r] = await sql`select max(last_seen) as at from inventory where status = 'available'`.catch(() => [] as Record<string, unknown>[]);
  return r?.at ? new Date(r.at as string).getTime() : null;
}

const SNAPSHOT_MAX_AGE_MS = 30 * 60_000;
/** A saved copy up to a week old is still used: the AI can say "yes, that car is listed", but never "it may be sold" once it is not fresh. */
const SNAPSHOT_STALE_MS = 7 * 24 * 3600_000;
/** What the AI reads: the saved copy of the website. Fresh (30 minutes) it can say a car is gone; up to 3 hours old it can only say a car is listed. */
export async function readSnapshot(): Promise<{ listings: Listing[]; sold: Listing[]; complete: boolean; fetchedAt: number } | null> {
  const sql = await readyDb();
  if (!sql) return null;
  const state = await getSyncState();
  // A failed read doesn't erase the copy we already have: the last good read still counts for as long as it's recent enough.
  const lastGood = state?.ok ? state.at : await lastGoodAt(sql);
  const age = lastGood ? Date.now() - lastGood : Infinity;
  if (!state || !lastGood || age > (state.via === "pasted" && state.ok ? PASTED_FRESH_MS : SNAPSHOT_STALE_MS)) return null;
  const [avail, sold] = await Promise.all([
    sql`select ${sql.unsafe(CAR_COLS)} from inventory where status = 'available'`,
    sql`select ${sql.unsafe(CAR_COLS)} from inventory where status = 'sold' and (sold_at is null or sold_at > now() - interval '90 days') and slug is not null`,
  ]);
  if (avail.length === 0) return null;
  const toListing = (r: Record<string, unknown>, isSold: boolean): Listing => ({
    id: r.id as string, financeId: (r.finance_id as string) ?? null, url: (r.url as string) ?? "", year: (r.year as number) ?? null, slug: (r.slug as string) ?? "",
    title: (r.title as string) ?? "", price: (r.price as number) ?? null, mileage: (r.mileage as number) ?? null, sold: isSold,
    vin: (r.vin as string) ?? null, deposit: Boolean(r.deposit_at) && !isSold, carfax: (r.carfax_url as string) ?? null,
  });
  const fresh = state.ok && (state.via === "pasted" || age <= SNAPSHOT_MAX_AGE_MS);
  return { listings: avail.map((r) => toListing(r, false)), sold: sold.map((r) => toListing(r, true)), complete: state.complete && fresh, fetchedAt: lastGood };
}

/** In plain words: what the AI can use right now to say whether a car is available, and what's wrong if it can't. */
export async function aiViewOfInventory(): Promise<{ ok: boolean; text: string; noLink: number }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, text: "The database isn't connected, so the AI can't check cars.", noLink: 0 };
  const state = await getSyncState();
  const [c] = await sql`select count(*) filter (where status = 'available')::int as n, count(*) filter (where status = 'available' and (url is null or url = ''))::int as no_link from inventory`;
  const n = c.n as number;
  const noLink = c.no_link as number;
  if (!state) return { ok: false, text: "The AI has nothing to check yet: the website hasn't been read.", noLink };
  const age = Date.now() - state.at;
  const mins = Math.round(age / 60_000);
  const agoText = mins < 60 ? `${mins} minutes ago` : `${Math.round(mins / 60)} hours ago`;
  const lastGood = state.ok ? state.at : await lastGoodAt(sql);
  if (!state.ok && !(lastGood && Date.now() - lastGood <= SNAPSHOT_STALE_MS && n > 0)) return { ok: false, text: `The AI can't check cars: the last website read failed (${state.error ?? "no reason given"}). It tells customers a salesperson will confirm until this is fixed. The website is turning AutoDash away: paste the website text below, or run the 15-second browser step in tools/README-inventory.md.`, noLink };
  if (!state.ok && lastGood) return { ok: true, text: `The last website read failed (${state.error ?? "no reason given"}), so the AI is using the copy of ${n} cars saved ${Math.round((Date.now() - lastGood) / 60_000) < 60 ? `${Math.round((Date.now() - lastGood) / 60_000)} minutes` : `${Math.round((Date.now() - lastGood) / 3600_000)} hours`} ago. It can say a car is listed but never that it may be sold.`, noLink };
  if (age > (state.via === "pasted" ? PASTED_FRESH_MS : SNAPSHOT_STALE_MS)) return { ok: false, text: `The AI can't check cars: the last good read of the website was ${agoText}, which is too old. It tells customers a salesperson will confirm. Click Check website now, or see whether the website is turning AutoDash away.`, noLink };
  if (n === 0) return { ok: false, text: "The AI can't check cars: no cars are on the lot in AutoDash.", noLink };
  const partial = !state.complete ? " Only part of the website was read, so it can say a car is available but never that it may be sold." : age > SNAPSHOT_MAX_AGE_MS && state.via !== "pasted" ? " The website is read once a day at 7 pm, so between reads the AI can say a car is listed but not that it may be sold." : "";
  return { ok: true, text: `The AI is checking ${n} cars from a copy saved ${agoText}.${partial}`, noLink };
}

// ---- one VIN, one car ----
type Sql = NonNullable<Awaited<ReturnType<typeof readyDb>>>;
export const cleanVin = (v: unknown): string | null => {
  const x = String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(x) ? x : null;
};

/** A VIN belongs to exactly one car. If the same VIN somehow sits on more than one row (a car deleted and added again, listed by the
 *  website and the sheet under different ids), only one row is kept: a sale entered by staff first, then a deleted car (so deleting
 *  sticks), then a car the system marked sold, then one for sale; the newest wins a tie. The others are set aside as "replaced"
 *  (hidden everywhere, so a car can never be for sale and sold, or deleted and sold, at the same time). */
export async function reconcileVins(sql: Sql): Promise<number> {
  const rows = await sql`with ranked as (
      select id, row_number() over (partition by upper(vin) order by
        case when status = 'sold' and sold_by is not null then 0 when status = 'deleted' then 1 when status = 'sold' then 2 else 3 end,
        updated_at desc, id desc) as rn
      from inventory where vin is not null and length(trim(vin)) >= 11 and status in ('available', 'sold', 'deleted'))
    update inventory i set status = 'replaced', updated_at = now() from ranked r where i.id = r.id and r.rn > 1 returning i.id`;
  if (rows.length) dropCached("inv:");
  return rows.length;
}

/** Deleted cars clear themselves 48 hours later: they can no longer be restored and drop off the Deleted list. (The row stays, hidden,
 *  so the website listing the same car again doesn't bring it back.) */
export async function clearOldDeletedCars(): Promise<number> {
  const sql = await readyDb();
  if (!sql) return 0;
  const rows = await sql`update inventory set status = 'removed', updated_at = now()
    where status = 'deleted' and coalesce(deleted_at, updated_at) < now() - interval '48 hours' returning id`;
  if (rows.length) dropCached("inv:");
  return rows.length;
}

/** Housekeeping the timer runs: clear old deleted cars and make sure no VIN is on two cars. */
export async function inventoryHousekeeping(): Promise<{ cleared: number; merged: number }> {
  const sql = await readyDb();
  if (!sql) return { cleared: 0, merged: 0 };
  const merged = await reconcileVins(sql);
  const cleared = await clearOldDeletedCars();
  return { cleared, merged };
}

export type SaleCarResult = { ok: true; id: string } | { ok: false; error: string };
/** Gets the inventory row for a car sold by hand, never making a second row for a VIN we already have:
 *  on the lot -> that car; already sold -> refused; deleted/removed -> that same row is used again. No VIN -> a new row. */
export async function carForSale(input: { title: string; year: number | null; vin: string | null; price: number | null }): Promise<SaleCarResult> {
  dropCached("inv:");
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  if (input.vin) {
    const rows = await sql`select id, status, title, sold_at, sold_customer_name from inventory where upper(vin) = ${input.vin} and status in ('available', 'unconfirmed', 'sold', 'deleted', 'removed') order by
      case status when 'sold' then 0 when 'available' then 1 when 'unconfirmed' then 2 else 3 end limit 1`;
    const hit = rows[0];
    if (hit?.status === "sold") {
      const when = hit.sold_at ? new Date(hit.sold_at as string).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : "earlier";
      return { ok: false, error: `That VIN is already sold (${hit.title ?? "this car"}, ${when}${hit.sold_customer_name ? ` to ${hit.sold_customer_name}` : ""}). A car can only be sold once. If that sale fell through, open it under Recent sales and use "Sale fell through" first.` };
    }
    if (hit) {
      // Same car: bring it back as the one row for this VIN (a deleted car being sold again is cleared of its deleted mark).
      await sql`update inventory set deleted_at = null, status = 'available', title = coalesce(nullif(${input.title}, ''), title), year = coalesce(${input.year}, year), updated_at = now() where id = ${hit.id}`;
      return { ok: true, id: hit.id as string };
    }
  }
  const slug = input.title.replace(/^\s*(?:19|20)\d{2}\s+/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const { make, model } = makeAndModel({ title: input.title, slug, year: input.year });
  const id = `manual-${Date.now()}`;
  await sql`insert into inventory (id, title, year, make, model, slug, price, vin, status, last_seen)
    values (${id}, ${input.title}, ${input.year}, ${make}, ${model}, ${slug}, ${input.price}, ${input.vin}, 'available', now())`;
  return { ok: true, id };
}

/** A sale that fell through: the car goes back on the lot and the customer is no longer marked as having bought it. */
export async function undoSaleFor(customerKey: string): Promise<number> {
  dropCached("inv:");
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  const rows = await sql`update inventory set status = 'available', sold_at = null, sold_price = null, sold_by = null, sold_note = null, sold_customer_key = null, sold_customer_name = null,
      deposit_at = null, deposit_by = null, missed = 0, last_seen = now(), updated_at = now() where sold_customer_key = ${customerKey} and status = 'sold' returning id`;
  return rows.length;
}

// ---- by hand ----
export async function markSold(id: string, price: number | null, soldOn: Date, by: string, buyer: { key: string; name: string | null } | null = null, note = "Marked sold by staff") {
  dropCached("inv:");
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  await sql`update inventory set status = 'sold', sold_at = ${soldOn}, sold_price = coalesce(${price}, price), sold_by = ${by}, sold_note = ${note}, deposit_at = null, deposit_by = null,
    sold_customer_key = ${buyer?.key ?? null}, sold_customer_name = ${buyer?.name ?? null}, updated_at = now() where id = ${id}`;
}
/** A car's title and listed price (for the sale form and the customer's record). */
/** A deposit is on this car (or the deposit fell through). The AI tells customers it is spoken for instead of offering it. */
export async function setDeposit(id: string, on: boolean, by: string): Promise<boolean> {
  dropCached("inv:");
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  const rows = on
    ? await sql`update inventory set deposit_at = coalesce(deposit_at, now()), deposit_by = ${by}, updated_at = now() where id = ${id} and status = 'available' returning id`
    : await sql`update inventory set deposit_at = null, deposit_by = null, updated_at = now() where id = ${id} returning id`;
  return rows.length > 0;
}

export async function carBasics(id: string): Promise<{ title: string; price: number | null } | null> {
  const sql = await readyDb();
  if (!sql) return null;
  const [r] = await sql`select title, year, make, model, price from inventory where id = ${id}`;
  if (!r) return null;
  return { title: (r.title as string) || [r.year, r.make, r.model].filter(Boolean).join(" "), price: (r.price as number) ?? null };
}
export async function markAvailable(id: string) {
  dropCached("inv:");
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  // Back on the lot. Cleared of the sale; the website decides from here (if it's still listed it stays available).
  await sql`update inventory set status = 'available', sold_at = null, sold_price = null, sold_by = null, sold_note = null, sold_customer_key = null, sold_customer_name = null, deposit_at = null, deposit_by = null, missed = 0, last_seen = now(), updated_at = now() where id = ${id}`;
}
export async function addSale(input: { title: string; year: number | null; price: number; soldOn: Date }, by: string) {
  dropCached("inv:");
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  const slug = input.title.replace(/^\s*(?:19|20)\d{2}\s+/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const { make, model } = makeAndModel({ title: input.title, slug, year: input.year });
  await sql`insert into inventory (id, title, year, make, model, slug, price, status, sold_at, sold_price, sold_by, sold_note, last_seen)
    values (${`manual-${Date.now()}`}, ${input.title}, ${input.year}, ${make}, ${model}, ${slug}, ${input.price}, 'sold', ${input.soldOn}, ${input.price}, ${by}, 'Added by staff', now())`;
}

// ---- VIN and photos from each car's own page ----
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Opens a few cars' own pages on the website and saves each one's VIN and photos. Only cars on the lot that have no VIN yet.
 *  A car whose page couldn't be read (or shows no VIN) is tried again after 24 hours, so a broken page isn't fetched every 5 minutes.
 *  `deadline` is when the caller's time runs out; nothing new is started in the last 25 seconds. */
export async function enrichInventory(opts: { max?: number; deadline?: number } = {}): Promise<{ saved: number; noVin: number; failed: number; waiting: number }> {
  const sql = await readyDb();
  if (!sql) return { saved: 0, noVin: 0, failed: 0, waiting: 0 };
  const rows = await sql`select id, url, image_url from inventory
    where status = 'available' and vin is null and url is not null and url <> '' and (details_at is null or details_at < now() - interval '24 hours')
    order by details_at asc nulls first, first_seen desc limit ${opts.max ?? 3}`;
  let saved = 0;
  let noVin = 0;
  let failed = 0;
  for (const r of rows) {
    if (opts.deadline && Date.now() > opts.deadline - 25_000) break;
    try {
      const { vin } = parseDetailPage(await getHtml(r.url as string), (r.image_url as string) ?? null);
      await sql`update inventory set vin = ${vin}, details_at = now(), updated_at = now() where id = ${r.id}`;
      if (vin) saved++; else noVin++;
    } catch (error) {
      failed++;
      console.error("[autodash:inventory] couldn't read a car's page:", error instanceof Error ? error.message : error);
      await sql`update inventory set details_at = now() where id = ${r.id}`.catch(() => undefined);
    }
    await sleep(1_500);
  }
  if (saved) await reconcileVins(sql);
  const [{ n }] = await sql`select count(*)::int as n from inventory where status = 'available' and vin is null and url is not null and url <> ''`;
  dropCached("inv:");
  return { saved, noVin, failed, waiting: n as number };
}

// ---- numbers for the page ----
export type InventoryStats = {
  available: number; sold: number; soldUnknown: number; avgAsking: number | null; totalAsking: number | null; soldTotal: number; avgSold: number | null;
  byMonth: { month: string; n: number; total: number }[];
  byMake: { make: string; n: number; avg: number | null }[];
  byPrice: { label: string; n: number }[];
  lotByMake: { make: string; n: number }[];
};

export function inventoryStats(timeZone: string): Promise<InventoryStats> {
  return cached(`inv:stats:${timeZone}`, 30_000, () => computeInventoryStats(timeZone));
}

/** Just the two numbers the Overview needs: one small query. */
export function inventoryCounts(): Promise<{ available: number; sold: number }> {
  return cached("inv:counts", 30_000, async () => {
    const sql = await readyDb();
    if (!sql) return { available: 0, sold: 0 };
    const [r] = await sql`select count(*) filter (where status = 'available')::int as available, count(*) filter (where status = 'sold' and sold_at is not null)::int as sold from inventory`;
    return { available: r.available as number, sold: r.sold as number };
  });
}

async function computeInventoryStats(timeZone: string): Promise<InventoryStats> {
  const sql = await readyDb();
  const empty: InventoryStats = { available: 0, sold: 0, soldUnknown: 0, avgAsking: null, totalAsking: null, soldTotal: 0, avgSold: null, byMonth: [], byMake: [], byPrice: [], lotByMake: [] };
  if (!sql) return empty;
  const [[c], months, makes, prices, lot] = await Promise.all([
    sql`select count(*) filter (where status = 'available')::int as available, count(*) filter (where status = 'sold')::int as sold, count(*) filter (where status = 'sold' and sold_at is null)::int as sold_unknown,
        avg(price) filter (where status = 'available')::float8 as avg_asking, sum(price) filter (where status = 'available')::float8 as total_asking,
        coalesce(sum(sold_price) filter (where status = 'sold' and sold_at is not null), 0)::float8 as sold_total, avg(sold_price) filter (where status = 'sold' and sold_at is not null)::float8 as avg_sold from inventory`,
    sql`select to_char(sold_at at time zone ${timeZone}, 'YYYY-MM') as m, count(*)::int as n, coalesce(sum(sold_price), 0)::float8 as total
        from inventory where status = 'sold' and sold_at is not null group by 1 order by 1 desc limit 12`,
    sql`select coalesce(make, 'Unknown') as make, count(*)::int as n, avg(sold_price)::float8 as avg from inventory where status = 'sold' and sold_at is not null group by 1 order by n desc, make limit 10`,
    sql`select case when sold_price is null then 'Price not known' when sold_price < 10000 then 'Under $10,000' when sold_price < 15000 then '$10,000 to $14,999'
          when sold_price < 20000 then '$15,000 to $19,999' when sold_price < 30000 then '$20,000 to $29,999' else '$30,000 and up' end as label, count(*)::int as n
        from inventory where status = 'sold' and sold_at is not null group by 1`,
    sql`select coalesce(make, 'Unknown') as make, count(*)::int as n from inventory where status = 'available' group by 1 order by n desc, make limit 10`,
  ]);
  const ORDER = ["Under $10,000", "$10,000 to $14,999", "$15,000 to $19,999", "$20,000 to $29,999", "$30,000 and up", "Price not known"];
  return {
    available: c.available, sold: c.sold, soldUnknown: c.sold_unknown, avgAsking: c.avg_asking, totalAsking: c.total_asking, soldTotal: c.sold_total, avgSold: c.avg_sold,
    byMonth: months.map((r) => ({ month: r.m as string, n: r.n as number, total: r.total as number })).reverse(),
    byMake: makes.map((r) => ({ make: r.make as string, n: r.n as number, avg: (r.avg as number) ?? null })),
    byPrice: ORDER.map((label) => ({ label, n: (prices.find((r) => r.label === label)?.n as number) ?? 0 })).filter((p) => p.n > 0),
    lotByMake: lot.map((r) => ({ make: r.make as string, n: r.n as number })),
  };
}

// ---- pasted from the website ----
export type PasteResult = { state: SyncState; cars: number; available: number; soldOnSite: number; total: number | null };

/** Cars from text copied off the website's inventory pages. A car already in the table (matched by its name and mileage) is
 *  updated in place; new ones get a made-up id until the website itself can be read. */
export async function importPasted(text: string): Promise<PasteResult> {
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  const { cars, total } = parsePastedInventory(text);
  if (cars.length === 0) throw new Error("no_cars");
  const existing = await sql`select id, title, mileage, url, finance_id from inventory order by (id like 'txt-%') asc`;
  const byKey = new Map<string, Record<string, unknown>>();
  for (const r of existing) { const k = `${String(r.title ?? "").toLowerCase()}|${r.mileage ?? ""}`; if (!byKey.has(k)) byKey.set(k, r); }
  const used = new Set<string>();
  const listings: Listing[] = cars.map((c) => {
    const hit = byKey.get(`${c.title.toLowerCase()}|${c.mileage ?? ""}`);
    let id = hit ? String(hit.id) : `txt-${c.slug}-${c.year}-${c.mileage ?? "x"}`;
    for (let n = 2; used.has(id); n++) id = `${id.replace(/-\d+$/, "")}-${n}`;
    used.add(id);
    return { id, financeId: (hit?.finance_id as string) ?? null, url: (hit?.url as string) ?? "", year: c.year, slug: c.slug, title: c.title, price: c.price, mileage: c.mileage, sold: c.sold };
  });
  const complete = total != null && cars.length >= total;
  const state = await applyInventory({ listings, complete, fetchedAt: Date.now(), via: "pasted" });
  return { state, cars: cars.length, available: cars.filter((c) => !c.sold).length, soldOnSite: cars.filter((c) => c.sold).length, total };
}

const SEED_FLAG = "inventory_seed_oct2";
/** One time: loads the 82 cars from the website's pages as of Oct 2, 2026 (see seed.ts), so the AI can answer "is it available?"
 *  before AutoDash can read the website itself. Skipped if the inventory is already mostly filled in some other way. */
export async function seedInventoryOnce(): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) return false;
  if (await getSetting(SEED_FLAG).catch(() => null)) return false;
  const state = await getSyncState();
  const [{ n }] = await sql`select count(*)::int as n from inventory`;
  if ((state?.ok && state.via === "pushed") || n >= 80) { await setSetting(SEED_FLAG, "skipped").catch(() => undefined); return false; }
  await importPasted(seedText());
  await setSetting(SEED_FLAG, "done").catch(() => undefined);
  return true;
}

/** For cars that aren't the dealership's (they're on the website for someone else): gone from the lot, the sold list, every number, and the AI.
 *  Stays deleted even if the website keeps listing it. Restore brings it back. */
export async function removeCar(id: string | string[]): Promise<number> {
  const ids = Array.isArray(id) ? id : [id];
  dropCached("inv:");
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  const rows = await sql`update inventory set status = 'deleted', deleted_at = now(), sold_note = 'Deleted by staff', updated_at = now() where id = any(${ids}) returning id`;
  return rows.length;
}


// ---- the daily inventory sheet (PDF from CarsForSale) ----
// Everything in the sheet is available. A car that was on the lot but is NOT in the newest sheet is no longer available for sure:
// it is taken off the lot at once (status "unconfirmed", so the AI, the counts and the lists all skip it) until staff say whether
// it was sold or should be removed.
const SHEET_KEY = "inventory_sheet_state";
export type PendingCar = { id: string; title: string; vin: string | null; price: number | null; mileage: number | null };
export type SheetState = { at: number; file: string; count: number; pending: PendingCar[] };

export async function getSheetState(): Promise<SheetState> {
  let meta: { at?: number; file?: string; count?: number } = {};
  try { const raw = await getSetting(SHEET_KEY); meta = raw ? JSON.parse(raw) : {}; } catch { /* none yet */ }
  const sql = await readyDb();
  const rows = sql ? await sql`select id, title, vin, price, mileage from inventory where status = 'unconfirmed' order by updated_at desc, title`.catch(() => []) : [];
  return {
    at: Number(meta.at) || 0, file: String(meta.file ?? ""), count: Number(meta.count) || 0,
    pending: rows.map((r) => ({ id: r.id as string, title: (r.title as string) ?? "", vin: (r.vin as string) ?? null, price: (r.price as number) ?? null, mileage: (r.mileage as number) ?? null })),
  };
}

export type SheetResult = { total: number; added: number; updated: number; priceChanges: PriceChange[]; pending: PendingCar[]; backOnLot: number; withLink: number };

/** Saves the cars in an inventory sheet: prices, VINs and links are updated, new cars added, and cars missing from the sheet come off the lot. */
export async function importSheet(cars: SheetCar[], fileName: string): Promise<SheetResult> {
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  dropCached("inv:");
  const started = new Date();
  const rows = await sql`select id, finance_id, title, year, make, vin, price, mileage, status, url from inventory where status in ('available', 'unconfirmed', 'sold', 'deleted')`;
  const existing: ExistingCar[] = rows.map((r) => ({
    id: r.id as string, financeId: (r.finance_id as string) ?? null, title: (r.title as string) ?? "", year: (r.year as number) ?? null, make: (r.make as string) ?? null,
    vin: (r.vin as string) ?? null, price: (r.price as number) ?? null, mileage: (r.mileage as number) ?? null, status: r.status as string, url: (r.url as string) ?? null,
  }));
  const claimed = new Set<string>();
  const out: SheetResult = { total: cars.length, added: 0, updated: 0, priceChanges: [], pending: [], backOnLot: 0, withLink: 0 };

  for (const car of cars) {
    const hit = matchSheetCar(car, existing, claimed);
    const title = sheetTitle(car);
    if (car.url) out.withLink++;
    if (!hit) {
      await sql`insert into inventory (id, url, year, make, model, slug, title, price, mileage, vin, status, last_seen, missed, first_seen)
        values (${`sheet-${car.vin}`}, ${car.url}, ${car.year}, ${car.make}, ${car.model}, ${makeSlug(car.make, car.model)}, ${title}, ${car.price}, ${car.mileage}, ${car.vin}, 'available', now(), 0, coalesce(${car.listedOn ? `${car.listedOn}T12:00:00-06:00` : null}::timestamptz, now()))
        on conflict (id) do update set url = coalesce(excluded.url, inventory.url), title = excluded.title, price = excluded.price, mileage = excluded.mileage, vin = excluded.vin,
          status = 'available', last_seen = now(), missed = 0, updated_at = now()`;
      out.added++;
      continue;
    }
    claimed.add(hit.id);
    const change = priceChanges(hit, car);
    if (change) out.priceChanges.push(change);
    // The sheet lists only cars that are available, so a car marked sold, removed or unconfirmed that appears in it is back on the lot.
    if (hit.status !== "available") out.backOnLot++;
    await sql`update inventory set vin = coalesce(${car.vin}, vin), price = coalesce(${car.price}, price), mileage = coalesce(${car.mileage}, mileage),
        url = coalesce(${car.url}, url), title = case when id like 'sheet-%' then ${title} else title end,
        last_seen = now(), missed = 0, updated_at = now(),
        status = 'available', sold_at = null, sold_price = null, sold_by = null, sold_note = null
      where id = ${hit.id}`;
    out.updated++;
  }

  // On the lot before, not in this sheet: no longer available for sure.
  await sql`update inventory set status = 'unconfirmed', updated_at = now() where status = 'available' and last_seen < ${started}`;
  await reconcileVins(sql);
  await setSetting(SHEET_KEY, JSON.stringify({ at: Date.now(), file: fileName.slice(0, 120), count: cars.length }));
  out.pending = (await getSheetState()).pending;

  // The sheet counts as a full, trusted copy of the lot for a day (like pasted text), so the AI uses it right away.
  const state: SyncState = { at: Date.now(), ok: true, count: cars.length, complete: true, added: out.added, sold: 0, error: null, via: "pasted" };
  await setSetting(SYNC_KEY, JSON.stringify(state)).catch(() => undefined);
  await setSetting("inventory_last_good", String(state.at)).catch(() => undefined);
  dropCached("inv:");
  return out;
}

/** Staff's answer for a car that dropped out of the sheet: it sold, or it should be removed from the inventory. */
export async function resolveMissing(id: string | string[], choice: "sold" | "remove", by: string): Promise<number> {
  const ids = Array.isArray(id) ? id : [id];
  const sql = await readyDb();
  if (!sql) throw new Error("no_db");
  dropCached("inv:");
  const rows = choice === "sold"
    ? await sql`update inventory set status = 'sold', sold_at = now(), sold_price = price, sold_by = ${by}, sold_note = 'Marked sold by staff (left the inventory sheet)', updated_at = now() where id = any(${ids}) and status = 'unconfirmed' returning id`
    : await sql`update inventory set status = 'deleted', deleted_at = now(), sold_note = 'Removed by staff (left the inventory sheet)', updated_at = now() where id = any(${ids}) and status = 'unconfirmed' returning id`;
  return rows.length;
}
