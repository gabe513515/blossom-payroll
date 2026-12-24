import { businessDateOf, businessToday } from "./dates";
import { sql } from "./db";
import { getPosSale, type PosOrderType, type PosSale } from "./pos";
import { HttpError } from "./validate";

export type KitchenTicket = {
  saleId: number;
  receiptNumber: string;
  orderType: PosOrderType;
  createdAt: string;
  elapsedMinutes: number;
  urgency: "green" | "amber" | "red";
  notes: string;
  items: Array<{ name: string; qty: number }>;
};

export const KITCHEN_AMBER_MINUTES = 5;
export const KITCHEN_RED_MINUTES = 10;

export function kitchenUrgency(elapsedMinutes: number): KitchenTicket["urgency"] {
  if (elapsedMinutes >= KITCHEN_RED_MINUTES) return "red";
  if (elapsedMinutes >= KITCHEN_AMBER_MINUTES) return "amber";
  return "green";
}

export function orderTypeLabel(orderType: PosOrderType): string {
  if (orderType === "dine_in") return "Dine-In";
  if (orderType === "takeout") return "Takeout";
  if (orderType === "drive_thru") return "Drive-Thru";
  return "Counter";
}

function parseTimestamp(value: string): number {
  const raw = value.trim();
  let iso = raw.includes("T") ? raw : raw.replace(" ", "T");
  if (/[+-]\d\d$/.test(iso)) iso += ":00";
  if (!/(Z|[+-]\d\d:\d\d)$/.test(iso)) iso += "Z";
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Date.now();
}

export function elapsedMinutesSince(createdAt: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - parseTimestamp(createdAt)) / 60000));
}

/** Open kitchen tickets: completed (paid) sales from today that have not been bumped. */
export async function listKitchenQueue(companyId: number, now = Date.now()): Promise<KitchenTicket[]> {
  const today = businessToday();
  const rows = await sql<{ id: number; created_at: string }>(
    "select id, created_at::text as created_at from pos_sales where company_id = $1 and status = 'completed' and kitchen_status = 'queued' order by id asc limit 300",
    [companyId],
  );
  const tickets: KitchenTicket[] = [];
  for (const row of rows) {
    if (businessDateOf(String(row.created_at)) < today) continue;
    const sale: PosSale = await getPosSale(companyId, Number(row.id));
    const elapsed = elapsedMinutesSince(sale.createdAt, now);
    tickets.push({
      saleId: sale.id,
      receiptNumber: sale.receiptNumber,
      orderType: sale.orderType,
      createdAt: sale.createdAt,
      elapsedMinutes: elapsed,
      urgency: kitchenUrgency(elapsed),
      notes: sale.notes,
      items: sale.items.map((item) => ({ name: item.itemName, qty: item.qty })),
    });
  }
  return tickets;
}

export async function bumpKitchenTicket(companyId: number, saleId: number): Promise<{ saleId: number; bumped: boolean }> {
  const rows = await sql<{ id: number }>("select id from pos_sales where company_id = $1 and id = $2", [companyId, saleId]);
  if (!rows[0]) throw new HttpError(404, "That order was not found.");
  await sql(
    "update pos_sales set kitchen_status = 'bumped', kitchen_bumped_at = coalesce(kitchen_bumped_at, now()) where company_id = $1 and id = $2",
    [companyId, saleId],
  );
  return { saleId, bumped: true };
}

export async function recallKitchenTicket(companyId: number, saleId: number): Promise<{ saleId: number; bumped: boolean }> {
  const rows = await sql<{ id: number }>("select id from pos_sales where company_id = $1 and id = $2", [companyId, saleId]);
  if (!rows[0]) throw new HttpError(404, "That order was not found.");
  await sql(
    "update pos_sales set kitchen_status = 'queued', kitchen_bumped_at = null where company_id = $1 and id = $2",
    [companyId, saleId],
  );
  return { saleId, bumped: false };
}
