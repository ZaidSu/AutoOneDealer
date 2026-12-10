// Fixing a sale that was typed in wrong: the buyer's name and phone, the car, the price and the day of the sale.
// A phone number is part of the customer's key, so changing it moves the customer's whole history (texts, notes, board card) to the new key.
import type { Sql, TransactionSql } from "postgres";

const TABLES_WITH_KEY = ["activities", "ai_replies", "customer_summaries", "sms_messages", "customer_replies", "pipeline", "pipeline_events", "ai_followups", "appointments", "deals", "allocations", "registrations"];

export const keyForPhone = (phone: string) => `p-${phone}`;

/** Moves everything that belongs to one customer key to another (the new key must not be used by anyone else). */
export async function rekeyCustomer(tx: Sql | TransactionSql, oldKey: string, newKey: string, newPhone: string): Promise<void> {
  if (oldKey === newKey) return;
  for (const table of TABLES_WITH_KEY) {
    const [t] = await tx`select to_regclass(${`public.${table}`}) as r`;
    if (!t?.r) continue;
    await tx`update ${tx(table)} set customer_key = ${newKey} where customer_key = ${oldKey}`;
  }
  await tx`update customers set key = ${newKey}, phone = ${newPhone}, updated_at = now() where key = ${oldKey}`;
  await tx`update customers set co_buyer_of = ${newKey} where co_buyer_of = ${oldKey}`;
  await tx`update inventory set sold_customer_key = ${newKey} where sold_customer_key = ${oldKey}`;
}

export type SaleEdit = { key: string; name: string; phone: string; vehicle: string; price: number | null; date: string; coName: string; coPhone: string };

export async function editSale(sql: Sql, e: SaleEdit, by: string): Promise<{ ok: true; key: string; changed: string[] } | { ok: false; error: string }> {
  const when = new Date(`${e.date}T12:00:00-05:00`);
  try {
    return await sql.begin(async (tx) => {
      const [cur] = await tx`select key, name, phone, status, coalesce(purchased_vehicle, last_vehicle) as vehicle, purchased_at from customers where key = ${e.key} and status = 'purchased' for update`;
      if (!cur) return { ok: false as const, error: "That sale isn't there anymore. Refresh the page." };
      const changed: string[] = [];
      let key = e.key;
      const newKey = e.phone ? keyForPhone(e.phone) : e.key;
      if (e.phone && newKey !== e.key) {
        const [taken] = await tx`select name from customers where key = ${newKey}`;
        if (taken) return { ok: false as const, error: `That phone number already belongs to ${taken.name || "another customer"}. Use a different number, or fix that customer first.` };
        await rekeyCustomer(tx, e.key, newKey, e.phone);
        key = newKey; changed.push("phone");
      }
      if ((cur.name ?? "") !== e.name) changed.push("name");
      if ((cur.vehicle ?? "") !== e.vehicle) changed.push("car");
      if (new Date(cur.purchased_at as string).toISOString().slice(0, 10) !== when.toISOString().slice(0, 10)) changed.push("day");
      await tx`update customers set name = ${e.name}, purchased_vehicle = ${e.vehicle || null}, purchased_at = ${when}, updated_at = now() where key = ${key}`;
      const inv = await tx`update inventory set sold_at = ${when}, sold_price = coalesce(${e.price}, sold_price), sold_customer_name = ${e.name}, updated_at = now()
        where sold_customer_key = ${key} and status = 'sold' returning sold_price`;
      if (e.price != null && inv.length) changed.push("price");

      // The co-buyer, if the sale has one.
      const [co] = await tx`select key, name from customers where co_buyer_of = ${key} and status = 'purchased' limit 1 for update`;
      if (co && (e.coName || e.coPhone)) {
        let coKey = co.key as string;
        if (e.coPhone && keyForPhone(e.coPhone) !== coKey) {
          if (e.coPhone === e.phone) return { ok: false as const, error: "The co-buyer's phone number is the same as the main buyer's." };
          const [taken] = await tx`select name from customers where key = ${keyForPhone(e.coPhone)}`;
          if (taken) return { ok: false as const, error: `The co-buyer's phone number already belongs to ${taken.name || "another customer"}.` };
          await rekeyCustomer(tx, coKey, keyForPhone(e.coPhone), e.coPhone);
          coKey = keyForPhone(e.coPhone); changed.push("co-buyer phone");
        }
        if (e.coName && e.coName !== co.name) { await tx`update customers set name = ${e.coName}, updated_at = now() where key = ${coKey}`; changed.push("co-buyer name"); }
        await tx`update customers set purchased_at = ${when}, purchased_vehicle = ${e.vehicle || null} where key = ${coKey}`;
      }
      if (changed.length) await tx`insert into activities (customer_key, kind, body, staff) values (${key}, 'note', ${`Sale edited (${changed.join(", ")})`}, ${by})`;
      return { ok: true as const, key, changed };
    });
  } catch {
    return { ok: false, error: "Couldn't save the change. Try again." };
  }
}
