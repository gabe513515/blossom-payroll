import { addDays, businessDateOf, businessToday } from "./dates";
import { sql } from "./db";
import {
  SAMPLE_POS_ITEMS,
  buildDailyRestockSheet,
  computeSaleMath,
  decrementStock,
  restoreStock,
  type PosCartLineInput,
  type PosSaleRecord,
  type RestockItemInput,
} from "./pos-math";
import { readPosCompany } from "./pos-billing";
import { HttpError } from "./validate";

export type PosItem = {
  id: number;
  companyId: number;
  sku: string;
  name: string;
  category: string;
  salePriceCents: number;
  costCents: number;
  stockQty: number;
  parLevel: number;
  reorderPoint: number;
  supplierName: string;
  active: boolean;
};

export type PosSale = {
  id: number;
  companyId: number;
  cashierSub: string;
  receiptNumber: string;
  paymentMethod: "card" | "cash";
  status: "pending" | "completed" | "refunded" | "voided";
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  tipCents: number;
  totalCents: number;
  cogsCents: number;
  grossProfitCents: number;
  stripePaymentIntentId: string | null;
  stripeCheckoutSessionId: string | null;
  customerEmail: string;
  notes: string;
  createdAt: string;
  orderType: PosOrderType;
  kitchenStatus: "queued" | "bumped";
  kitchenBumpedAt: string | null;
  cashierEmployeeId: number | null;
  items: PosSaleItem[];
};

export type PosOrderType = "counter" | "dine_in" | "takeout" | "drive_thru";

export const POS_ORDER_TYPES: PosOrderType[] = ["counter", "dine_in", "takeout", "drive_thru"];

export function asPosOrderType(value: unknown): PosOrderType {
  if (value == null || value === "") return "counter";
  if (typeof value === "string" && (POS_ORDER_TYPES as string[]).includes(value)) return value as PosOrderType;
  throw new HttpError(400, "Order type must be counter, dine-in, takeout, or drive-thru.");
}

export type PosSaleItem = {
  id: number;
  saleId: number;
  itemId: number | null;
  itemName: string;
  sku: string;
  qty: number;
  unitPriceCents: number;
  unitCostCents: number;
  lineTotalCents: number;
  lineCogsCents: number;
};

function asBool(value: boolean | number | null | undefined): boolean {
  return value === true || value === 1;
}

function num(value: number | string | null | undefined): number {
  return Number(value ?? 0) || 0;
}

function mapItem(row: Record<string, unknown>): PosItem {
  return {
    id: num(row.id as number),
    companyId: num(row.company_id as number),
    sku: String(row.sku ?? ""),
    name: String(row.name ?? ""),
    category: String(row.category ?? "General"),
    salePriceCents: num(row.sale_price_cents as number),
    costCents: num(row.cost_cents as number),
    stockQty: num(row.stock_qty as number),
    parLevel: num(row.par_level as number),
    reorderPoint: num(row.reorder_point as number),
    supplierName: String(row.supplier_name ?? ""),
    active: asBool(row.active as boolean | number),
  };
}

export async function listPosItems(companyId: number, includeInactive = false): Promise<PosItem[]> {
  const rows = await sql<Record<string, unknown>>(
    `select * from pos_items
     where company_id = $1 ${includeInactive ? "" : "and active = true"}
     order by category, name`,
    [companyId],
  );
  return rows.map(mapItem);
}

export async function getPosItem(companyId: number, itemId: number): Promise<PosItem> {
  const rows = await sql<Record<string, unknown>>(
    "select * from pos_items where company_id = $1 and id = $2",
    [companyId, itemId],
  );
  if (!rows[0]) throw new HttpError(404, "That catalog item was not found.");
  return mapItem(rows[0]);
}

export async function upsertPosItem(
  companyId: number,
  input: {
    id?: number;
    sku: string;
    name: string;
    category: string;
    salePriceCents: number;
    costCents: number;
    stockQty: number;
    parLevel: number;
    reorderPoint: number;
    supplierName: string;
    active?: boolean;
  },
): Promise<PosItem> {
  if (!input.name.trim()) throw new HttpError(400, "Item name is required.");
  if (input.salePriceCents < 0 || input.costCents < 0) throw new HttpError(400, "Price and cost cannot be negative.");
  if (input.id) {
    await sql(
      `update pos_items
       set sku = $3, name = $4, category = $5, sale_price_cents = $6, cost_cents = $7, stock_qty = $8,
           par_level = $9, reorder_point = $10, supplier_name = $11, active = $12, updated_at = now()
       where company_id = $1 and id = $2`,
      [
        companyId,
        input.id,
        input.sku.trim(),
        input.name.trim(),
        input.category.trim() || "General",
        Math.round(input.salePriceCents),
        Math.round(input.costCents),
        Math.round(input.stockQty),
        Math.round(input.parLevel),
        Math.round(input.reorderPoint),
        input.supplierName.trim(),
        input.active !== false,
      ],
    );
    return getPosItem(companyId, input.id);
  }
  const inserted = await sql<{ id: number }>(
    `insert into pos_items
      (company_id, sku, name, category, sale_price_cents, cost_cents, stock_qty, par_level, reorder_point, supplier_name, active)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)
     returning id`,
    [
      companyId,
      input.sku.trim(),
      input.name.trim(),
      input.category.trim() || "General",
      Math.round(input.salePriceCents),
      Math.round(input.costCents),
      Math.round(input.stockQty),
      Math.round(input.parLevel),
      Math.round(input.reorderPoint),
      input.supplierName.trim(),
    ],
  );
  return getPosItem(companyId, inserted[0].id);
}

export async function archivePosItem(companyId: number, itemId: number): Promise<void> {
  await sql("update pos_items set active = false, updated_at = now() where company_id = $1 and id = $2", [
    companyId,
    itemId,
  ]);
}

export async function seedSamplePosItems(companyId: number): Promise<PosItem[]> {
  const existing = await listPosItems(companyId, true);
  if (existing.length > 0) return listPosItems(companyId);
  for (const item of SAMPLE_POS_ITEMS) {
    await upsertPosItem(companyId, { ...item, active: true });
  }
  return listPosItems(companyId);
}

async function nextReceiptNumber(companyId: number): Promise<string> {
  const day = businessToday().replace(/-/g, "");
  const rows = await sql<{ count: number | string }>(
    "select count(*) as count from pos_sales where company_id = $1 and receipt_number like $2",
    [companyId, `POS-${day}-%`],
  );
  const next = Number(rows[0]?.count ?? 0) + 1;
  return `POS-${day}-${String(next).padStart(4, "0")}`;
}

async function loadCartLines(companyId: number, lines: Array<{ itemId: number; qty: number }>): Promise<PosCartLineInput[]> {
  const items = await listPosItems(companyId, true);
  const byId = new Map(items.map((item) => [item.id, item]));
  return lines.map((line) => {
    const item = byId.get(line.itemId);
    if (!item || !item.active) throw new HttpError(400, "One of the cart items is no longer available.");
    return {
      itemId: item.id,
      name: item.name,
      sku: item.sku,
      qty: line.qty,
      unitPriceCents: item.salePriceCents,
      unitCostCents: item.costCents,
      stockQty: item.stockQty,
    };
  });
}

async function insertSaleItems(saleId: number, math: ReturnType<typeof computeSaleMath>): Promise<void> {
  for (const line of math.lines) {
    await sql(
      `insert into pos_sale_items
        (sale_id, item_id, item_name, sku, qty, unit_price_cents, unit_cost_cents, line_total_cents, line_cogs_cents)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        saleId,
        line.itemId,
        line.name,
        line.sku,
        line.qty,
        line.unitPriceCents,
        line.unitCostCents,
        line.lineTotalCents,
        line.lineCogsCents,
      ],
    );
  }
}

async function applyStockDelta(companyId: number, saleId: number, direction: "decrement" | "restore"): Promise<void> {
  const items = await sql<{ item_id: number | null; qty: number | string }>(
    "select item_id, qty from pos_sale_items where sale_id = $1",
    [saleId],
  );
  for (const line of items) {
    if (!line.item_id) continue;
    const item = await getPosItem(companyId, line.item_id);
    const qty = num(line.qty);
    const next = direction === "decrement" ? decrementStock(item.stockQty, qty) : restoreStock(item.stockQty, qty);
    await sql("update pos_items set stock_qty = $3, updated_at = now() where company_id = $1 and id = $2", [
      companyId,
      item.id,
      next,
    ]);
  }
}

export async function createPosSale(input: {
  companyId: number;
  cashierSub: string;
  paymentMethod: "card" | "cash";
  status: "pending" | "completed";
  lines: Array<{ itemId: number; qty: number }>;
  discountCents?: number;
  discountPercent?: number;
  tipCents?: number;
  customerEmail?: string;
  notes?: string;
  stripeCheckoutSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  orderType?: unknown;
  cashierEmployeeId?: number | null;
}): Promise<PosSale> {
  const company = await readPosCompany(input.companyId);
  const cart = await loadCartLines(input.companyId, input.lines);
  let math;
  try {
    math = computeSaleMath({
      lines: cart,
      discountCents: input.discountCents,
      discountPercent: input.discountPercent,
      tipCents: input.tipCents,
      taxRateBps: company.posTaxRateBps,
    });
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "Could not total this sale.");
  }
  const receipt = await nextReceiptNumber(input.companyId);
  const orderType = asPosOrderType(input.orderType);
  const inserted = await sql<{ id: number }>(
    `insert into pos_sales
      (company_id, cashier_sub, receipt_number, payment_method, status, subtotal_cents, discount_cents, tax_cents,
       tip_cents, total_cents, cogs_cents, gross_profit_cents, stripe_payment_intent_id, stripe_checkout_session_id,
       customer_email, notes, order_type, cashier_employee_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
     returning id`,
    [
      input.companyId,
      input.cashierSub,
      receipt,
      input.paymentMethod,
      input.status,
      math.subtotalCents,
      math.discountCents,
      math.taxCents,
      math.tipCents,
      math.totalCents,
      math.cogsCents,
      math.grossProfitCents,
      input.stripePaymentIntentId ?? null,
      input.stripeCheckoutSessionId ?? null,
      (input.customerEmail ?? "").trim().toLowerCase(),
      (input.notes ?? "").trim(),
      orderType,
      input.cashierEmployeeId ?? null,
    ],
  );
  const saleId = inserted[0].id;
  await insertSaleItems(saleId, math);
  if (input.status === "completed") {
    try {
      await applyStockDelta(input.companyId, saleId, "decrement");
    } catch (error) {
      await sql("update pos_sales set status = 'voided' where id = $1", [saleId]);
      throw new HttpError(400, error instanceof Error ? error.message : "Could not update inventory.");
    }
  }
  return getPosSale(input.companyId, saleId);
}

export async function completePendingCardSale(input: {
  companyId: number;
  saleId: number;
  paymentIntentId: string | null;
  checkoutSessionId: string | null;
}): Promise<PosSale> {
  const sale = await getPosSale(input.companyId, input.saleId);
  if (sale.status === "completed") return sale;
  if (sale.status !== "pending") throw new HttpError(409, "That card sale is no longer pending.");
  await applyStockDelta(input.companyId, sale.id, "decrement");
  await sql(
    `update pos_sales
     set status = 'completed',
         stripe_payment_intent_id = coalesce($3, stripe_payment_intent_id),
         stripe_checkout_session_id = coalesce($4, stripe_checkout_session_id)
     where company_id = $1 and id = $2`,
    [input.companyId, sale.id, input.paymentIntentId, input.checkoutSessionId],
  );
  return getPosSale(input.companyId, sale.id);
}

export async function attachCheckoutSession(companyId: number, saleId: number, sessionId: string): Promise<void> {
  await sql("update pos_sales set stripe_checkout_session_id = $3 where company_id = $1 and id = $2", [
    companyId,
    saleId,
    sessionId,
  ]);
}

export async function attachPaymentIntent(companyId: number, saleId: number, paymentIntentId: string): Promise<void> {
  await sql("update pos_sales set stripe_payment_intent_id = $3 where company_id = $1 and id = $2", [
    companyId,
    saleId,
    paymentIntentId,
  ]);
}

export async function refundOrVoidSale(input: {
  companyId: number;
  saleId: number;
  status: "refunded" | "voided";
  restoreInventory: boolean;
}): Promise<PosSale> {
  const sale = await getPosSale(input.companyId, input.saleId);
  if (sale.status === "refunded" || sale.status === "voided") {
    throw new HttpError(409, "That sale is already refunded or voided.");
  }
  if (sale.status === "completed" && input.restoreInventory) {
    await applyStockDelta(input.companyId, sale.id, "restore");
  }
  await sql("update pos_sales set status = $3 where company_id = $1 and id = $2", [
    input.companyId,
    sale.id,
    input.status,
  ]);
  return getPosSale(input.companyId, sale.id);
}

function mapSale(row: Record<string, unknown>, items: PosSaleItem[]): PosSale {
  return {
    id: num(row.id as number),
    companyId: num(row.company_id as number),
    cashierSub: String(row.cashier_sub ?? ""),
    receiptNumber: String(row.receipt_number ?? ""),
    paymentMethod: row.payment_method === "card" ? "card" : "cash",
    status: (["pending", "completed", "refunded", "voided"].includes(String(row.status))
      ? String(row.status)
      : "completed") as PosSale["status"],
    subtotalCents: num(row.subtotal_cents as number),
    discountCents: num(row.discount_cents as number),
    taxCents: num(row.tax_cents as number),
    tipCents: num(row.tip_cents as number),
    totalCents: num(row.total_cents as number),
    cogsCents: num(row.cogs_cents as number),
    grossProfitCents: num(row.gross_profit_cents as number),
    stripePaymentIntentId: row.stripe_payment_intent_id ? String(row.stripe_payment_intent_id) : null,
    stripeCheckoutSessionId: row.stripe_checkout_session_id ? String(row.stripe_checkout_session_id) : null,
    customerEmail: String(row.customer_email ?? ""),
    orderType: (POS_ORDER_TYPES as string[]).includes(String(row.order_type)) ? (String(row.order_type) as PosOrderType) : "counter",
    kitchenStatus: row.kitchen_status === "bumped" ? "bumped" : "queued",
    kitchenBumpedAt: row.kitchen_bumped_at ? String(row.kitchen_bumped_at) : null,
    cashierEmployeeId: row.cashier_employee_id == null ? null : num(row.cashier_employee_id as number),
    notes: String(row.notes ?? ""),
    createdAt: String(row.created_at ?? ""),
    items,
  };
}

async function itemsForSales(saleIds: number[]): Promise<Map<number, PosSaleItem[]>> {
  const map = new Map<number, PosSaleItem[]>();
  if (!saleIds.length) return map;
  const placeholders = saleIds.map((_, index) => `$${index + 1}`).join(", ");
  const rows = await sql<Record<string, unknown>>(
    `select * from pos_sale_items where sale_id in (${placeholders}) order by id`,
    saleIds,
  );
  for (const row of rows) {
    const saleId = num(row.sale_id as number);
    const list = map.get(saleId) ?? [];
    list.push({
      id: num(row.id as number),
      saleId,
      itemId: row.item_id == null ? null : num(row.item_id as number),
      itemName: String(row.item_name ?? ""),
      sku: String(row.sku ?? ""),
      qty: num(row.qty as number),
      unitPriceCents: num(row.unit_price_cents as number),
      unitCostCents: num(row.unit_cost_cents as number),
      lineTotalCents: num(row.line_total_cents as number),
      lineCogsCents: num(row.line_cogs_cents as number),
    });
    map.set(saleId, list);
  }
  return map;
}

export async function getPosSale(companyId: number, saleId: number): Promise<PosSale> {
  const rows = await sql<Record<string, unknown>>(
    "select *, created_at::text as created_at from pos_sales where company_id = $1 and id = $2",
    [companyId, saleId],
  );
  if (!rows[0]) throw new HttpError(404, "That sale was not found.");
  const items = await itemsForSales([saleId]);
  return mapSale(rows[0], items.get(saleId) ?? []);
}

export async function getPosSaleByCheckoutSession(companyId: number, sessionId: string): Promise<PosSale | null> {
  const rows = await sql<{ id: number }>(
    "select id from pos_sales where company_id = $1 and stripe_checkout_session_id = $2",
    [companyId, sessionId],
  );
  if (!rows[0]) return null;
  return getPosSale(companyId, rows[0].id);
}

export async function getPosSaleByPaymentIntent(companyId: number, paymentIntentId: string): Promise<PosSale | null> {
  const rows = await sql<{ id: number }>(
    "select id from pos_sales where company_id = $1 and stripe_payment_intent_id = $2",
    [companyId, paymentIntentId],
  );
  if (!rows[0]) return null;
  return getPosSale(companyId, rows[0].id);
}

export async function listPosSales(companyId: number, limit = 40): Promise<PosSale[]> {
  const rows = await sql<Record<string, unknown>>(
    `select *, created_at::text as created_at from pos_sales
     where company_id = $1
     order by id desc
     limit $2`,
    [companyId, limit],
  );
  const items = await itemsForSales(rows.map((row) => num(row.id as number)));
  return rows.map((row) => mapSale(row, items.get(num(row.id as number)) ?? []));
}

export async function listPosSalesInRange(companyId: number, startDate: string | null, endDate: string | null): Promise<PosSale[]> {
  // Filter by the business (Central) calendar day, not the UTC date stored in created_at.
  // Pad one UTC day on each side in SQL, then keep only sales whose local date is in range.
  const rows = (
    await sql<Record<string, unknown>>(
      `select *, created_at::text as created_at from pos_sales
     where company_id = $1
       and ($2::text is null or substr(created_at::text, 1, 10) >= $2)
       and ($3::text is null or substr(created_at::text, 1, 10) <= $3)
     order by id`,
      [companyId, startDate ? addDays(startDate, -1) : null, endDate ? addDays(endDate, 1) : null],
    )
  ).filter((row) => {
    const day = businessDateOf(String(row.created_at ?? ""));
    if (startDate && day < startDate) return false;
    if (endDate && day > endDate) return false;
    return true;
  });
  const items = await itemsForSales(rows.map((row) => num(row.id as number)));
  return rows.map((row) => mapSale(row, items.get(num(row.id as number)) ?? []));
}

export function salesToPnlRecords(sales: PosSale[]): PosSaleRecord[] {
  return sales
    .filter((sale) => sale.status !== "pending")
    .map((sale) => ({
      status: sale.status === "pending" ? "completed" : sale.status,
      createdAt: sale.createdAt,
      subtotalCents: sale.subtotalCents,
      discountCents: sale.discountCents,
      taxCents: sale.taxCents,
      tipCents: sale.tipCents,
      totalCents: sale.totalCents,
      cogsCents: sale.cogsCents,
      grossProfitCents: sale.grossProfitCents,
    }));
}

export async function payrollLaborCostCents(companyId: number, startDate: string | null, endDate: string | null): Promise<number> {
  const rows = await sql<{ labor: number | string | null }>(
    `select coalesce(sum(s.gross_pay), 0) as labor
     from pay_stubs s
     join pay_runs r on r.id = s.pay_run_id
     where r.company_id = $1
       and ($2::text is null or r.period_end::text >= $2)
       and ($3::text is null or r.period_start::text <= $3)`,
    [companyId, startDate, endDate],
  );
  return Math.round(Number(rows[0]?.labor ?? 0) * 100);
}

export async function soldQtyByItem(
  companyId: number,
  startDate: string,
): Promise<Map<number, number>> {
  const rows = await sql<{ item_id: number | null; qty: number | string; created_at: string }>(
    `select i.item_id, i.qty, s.created_at::text as created_at
     from pos_sale_items i
     join pos_sales s on s.id = i.sale_id
     where s.company_id = $1 and s.status = 'completed' and substr(s.created_at::text, 1, 10) >= $2`,
    [companyId, addDays(startDate, -1)],
  );
  const map = new Map<number, number>();
  for (const row of rows) {
    if (businessDateOf(String(row.created_at ?? "")) < startDate) continue;
    if (row.item_id) map.set(row.item_id, (map.get(row.item_id) ?? 0) + num(row.qty));
  }
  return map;
}

export async function dailyRestockSheet(companyId: number) {
  const items = await listPosItems(companyId);
  const today = businessToday();
  const weekAgo = new Date(`${today}T00:00:00.000Z`);
  weekAgo.setUTCDate(weekAgo.getUTCDate() - 6);
  const weekStart = weekAgo.toISOString().slice(0, 10);
  const soldToday = await soldQtyByItem(companyId, today);
  const soldWeek = await soldQtyByItem(companyId, weekStart);
  const input: RestockItemInput[] = items.map((item) => ({
    id: item.id,
    name: item.name,
    sku: item.sku,
    stockQty: item.stockQty,
    parLevel: item.parLevel,
    reorderPoint: item.reorderPoint,
    costCents: item.costCents,
    supplierName: item.supplierName,
    soldToday: soldToday.get(item.id) ?? 0,
    soldLast7Days: soldWeek.get(item.id) ?? 0,
  }));
  return buildDailyRestockSheet(input);
}

export async function markRestockOrdered(companyId: number, itemId: number, qty?: number): Promise<void> {
  const item = await getPosItem(companyId, itemId);
  const qtyOrdered = Math.max(1, Math.round(qty ?? Math.max(item.parLevel - item.stockQty, 1)));
  await sql(
    `insert into pos_restock_orders (company_id, item_id, qty_ordered, unit_cost_cents, supplier_name, status)
     values ($1, $2, $3, $4, $5, 'ordered')`,
    [companyId, item.id, qtyOrdered, item.costCents, item.supplierName],
  );
}

export async function receiveRestock(companyId: number, orderId: number): Promise<void> {
  const rows = await sql<{ id: number; item_id: number; qty_ordered: number | string; status: string }>(
    "select id, item_id, qty_ordered, status from pos_restock_orders where company_id = $1 and id = $2",
    [companyId, orderId],
  );
  const order = rows[0];
  if (!order) throw new HttpError(404, "That restock order was not found.");
  if (order.status === "received") throw new HttpError(409, "That restock order is already received.");
  const item = await getPosItem(companyId, order.item_id);
  await sql("update pos_items set stock_qty = $3, updated_at = now() where company_id = $1 and id = $2", [
    companyId,
    item.id,
    item.stockQty + num(order.qty_ordered),
  ]);
  await sql("update pos_restock_orders set status = 'received', received_at = now() where id = $1", [order.id]);
}

export async function listOpenRestockOrders(companyId: number) {
  return sql<{
    id: number;
    item_id: number;
    qty_ordered: number;
    unit_cost_cents: number;
    supplier_name: string;
    status: string;
    ordered_at: string;
    item_name: string;
  }>(
    `select o.id, o.item_id, o.qty_ordered, o.unit_cost_cents, o.supplier_name, o.status,
            o.ordered_at::text as ordered_at, i.name as item_name
     from pos_restock_orders o
     join pos_items i on i.id = o.item_id
     where o.company_id = $1
     order by o.id desc
     limit 50`,
    [companyId],
  );
}

export async function setEmployeeCashier(companyId: number, employeeId: number, cashier: boolean): Promise<void> {
  await sql("update employees set pos_cashier = $3, updated_at = now() where company_id = $1 and id = $2", [
    companyId,
    employeeId,
    cashier,
  ]);
}

export async function listCashierCandidates(companyId: number) {
  return sql<{ id: number; first_name: string; last_name: string; email: string; pos_cashier: boolean | number; app_role: string }>(
    `select id, first_name, last_name, email, pos_cashier, app_role
     from employees
     where company_id = $1 and status not in ('inactive', 'terminated')
     order by last_name, first_name`,
    [companyId],
  );
}
