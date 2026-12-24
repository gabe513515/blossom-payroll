import { businessDateOf } from "./dates";

export type PosCartLineInput = {
  itemId: number;
  name: string;
  sku: string;
  qty: number;
  unitPriceCents: number;
  unitCostCents: number;
  stockQty: number;
};

export type PosSaleMathInput = {
  lines: PosCartLineInput[];
  discountCents?: number;
  discountPercent?: number;
  tipCents?: number;
  taxRateBps: number;
};

export type PosSaleMath = {
  subtotalCents: number;
  discountCents: number;
  taxableCents: number;
  taxCents: number;
  tipCents: number;
  totalCents: number;
  cogsCents: number;
  grossProfitCents: number;
  lines: Array<PosCartLineInput & { lineTotalCents: number; lineCogsCents: number }>;
};

export type PosSaleRecord = {
  status: "pending" | "completed" | "refunded" | "voided";
  createdAt: string;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  tipCents: number;
  totalCents: number;
  cogsCents: number;
  grossProfitCents: number;
};

export type PosPnlSummary = {
  grossRevenueCents: number;
  cogsCents: number;
  grossProfitCents: number;
  grossMarginPercent: number;
  salesTaxCollectedCents: number;
  refundsVoidsCents: number;
  tipsCents: number;
  netProfitCents: number;
  laborCostCents: number;
  completedCount: number;
  refundVoidCount: number;
};

export type PosDailyPoint = {
  date: string;
  revenueCents: number;
  profitCents: number;
};

export type PosItemSalesStat = {
  itemId: number | null;
  name: string;
  sku: string;
  qty: number;
  revenueCents: number;
  cogsCents: number;
  profitCents: number;
  marginPercent: number;
};

export type RestockItemInput = {
  id: number;
  name: string;
  sku: string;
  stockQty: number;
  parLevel: number;
  reorderPoint: number;
  costCents: number;
  supplierName: string;
  soldToday: number;
  soldLast7Days: number;
};

export type RestockSuggestion = RestockItemInput & {
  suggestedOrderQty: number;
  estimatedRestockCostCents: number;
  daysOfStock: number | null;
  reason: "below_reorder" | "runout_3_days" | "both";
};

export function clampInt(value: number, min = 0): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.round(value));
}

export function taxCentsFromTaxable(taxableCents: number, taxRateBps: number): number {
  const taxable = Math.max(0, Math.round(taxableCents));
  const bps = Math.max(0, Math.round(taxRateBps));
  return Math.round((taxable * bps) / 10000);
}

export function marginPercent(salePriceCents: number, costCents: number): number {
  if (salePriceCents <= 0) return 0;
  return Math.round(((salePriceCents - costCents) / salePriceCents) * 1000) / 10;
}

export function stockTone(stockQty: number, reorderPoint: number, parLevel: number): "good" | "warn" | "bad" {
  if (stockQty <= 0 || stockQty <= reorderPoint) return "bad";
  if (parLevel > 0 && stockQty < parLevel) return "warn";
  if (stockQty <= reorderPoint + 2) return "warn";
  return "good";
}

export function decrementStock(stockQty: number, qty: number): number {
  const nextQty = clampInt(qty, 0);
  if (nextQty <= 0) throw new Error("Quantity must be at least 1.");
  if (stockQty < nextQty) throw new Error("Not enough stock for this sale.");
  return stockQty - nextQty;
}

export function restoreStock(stockQty: number, qty: number): number {
  return clampInt(stockQty, 0) + clampInt(qty, 0);
}

export function computeSaleMath(input: PosSaleMathInput): PosSaleMath {
  if (!input.lines.length) throw new Error("Add at least one item to the cart.");
  const lines = input.lines.map((line) => {
    const qty = clampInt(line.qty, 0);
    if (qty <= 0) throw new Error("Each cart line needs a quantity of at least 1.");
    if (line.stockQty < qty) throw new Error(`${line.name} does not have enough stock.`);
    const unitPriceCents = clampInt(line.unitPriceCents, 0);
    const unitCostCents = clampInt(line.unitCostCents, 0);
    return {
      ...line,
      qty,
      unitPriceCents,
      unitCostCents,
      lineTotalCents: unitPriceCents * qty,
      lineCogsCents: unitCostCents * qty,
    };
  });
  const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const percent = Number(input.discountPercent ?? 0);
  const percentDiscount =
    Number.isFinite(percent) && percent > 0 ? Math.round(subtotalCents * Math.min(percent, 100) / 100) : 0;
  const requestedDiscount = clampInt(input.discountCents ?? 0, 0) + percentDiscount;
  const discountCents = Math.min(requestedDiscount, subtotalCents);
  const taxableCents = subtotalCents - discountCents;
  const taxCents = taxCentsFromTaxable(taxableCents, input.taxRateBps);
  const tipCents = clampInt(input.tipCents ?? 0, 0);
  const cogsCents = lines.reduce((sum, line) => sum + line.lineCogsCents, 0);
  return {
    subtotalCents,
    discountCents,
    taxableCents,
    taxCents,
    tipCents,
    totalCents: taxableCents + taxCents + tipCents,
    cogsCents,
    grossProfitCents: taxableCents - cogsCents,
    lines,
  };
}

export function saleDay(iso: string): string {
  return businessDateOf(iso);
}

export function aggregatePosPnl(
  sales: PosSaleRecord[],
  laborCostCents = 0,
): PosPnlSummary {
  let grossRevenueCents = 0;
  let cogsCents = 0;
  let salesTaxCollectedCents = 0;
  let refundsVoidsCents = 0;
  let tipsCents = 0;
  let completedCount = 0;
  let refundVoidCount = 0;

  for (const sale of sales) {
    const revenue = sale.subtotalCents - sale.discountCents;
    if (sale.status === "completed") {
      grossRevenueCents += revenue;
      cogsCents += sale.cogsCents;
      salesTaxCollectedCents += sale.taxCents;
      tipsCents += sale.tipCents;
      completedCount += 1;
    } else if (sale.status === "refunded" || sale.status === "voided") {
      refundsVoidsCents += revenue;
      refundVoidCount += 1;
    }
  }

  const grossProfitCents = grossRevenueCents - cogsCents;
  const labor = Math.max(0, Math.round(laborCostCents));
  return {
    grossRevenueCents,
    cogsCents,
    grossProfitCents,
    grossMarginPercent: grossRevenueCents > 0 ? Math.round((grossProfitCents / grossRevenueCents) * 1000) / 10 : 0,
    salesTaxCollectedCents,
    refundsVoidsCents,
    tipsCents,
    laborCostCents: labor,
    netProfitCents: grossProfitCents - labor,
    completedCount,
    refundVoidCount,
  };
}

export function dailyRevenueProfit(sales: PosSaleRecord[]): PosDailyPoint[] {
  const byDay = new Map<string, PosDailyPoint>();
  for (const sale of sales) {
    if (sale.status !== "completed") continue;
    const date = saleDay(sale.createdAt);
    const row = byDay.get(date) ?? { date, revenueCents: 0, profitCents: 0 };
    row.revenueCents += sale.subtotalCents - sale.discountCents;
    row.profitCents += sale.grossProfitCents;
    byDay.set(date, row);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function rankItemSales(
  lines: Array<{
    itemId: number | null;
    name: string;
    sku: string;
    qty: number;
    lineTotalCents: number;
    lineCogsCents: number;
    saleStatus: string;
  }>,
): { topSelling: PosItemSalesStat[]; highestMargin: PosItemSalesStat[]; lowestMargin: PosItemSalesStat[] } {
  const byKey = new Map<string, PosItemSalesStat>();
  for (const line of lines) {
    if (line.saleStatus !== "completed") continue;
    const key = `${line.itemId ?? "x"}:${line.sku}:${line.name}`;
    const row = byKey.get(key) ?? {
      itemId: line.itemId,
      name: line.name,
      sku: line.sku,
      qty: 0,
      revenueCents: 0,
      cogsCents: 0,
      profitCents: 0,
      marginPercent: 0,
    };
    row.qty += line.qty;
    row.revenueCents += line.lineTotalCents;
    row.cogsCents += line.lineCogsCents;
    row.profitCents = row.revenueCents - row.cogsCents;
    row.marginPercent = row.revenueCents > 0 ? Math.round((row.profitCents / row.revenueCents) * 1000) / 10 : 0;
    byKey.set(key, row);
  }
  const all = [...byKey.values()];
  const topSelling = [...all].sort((a, b) => b.qty - a.qty || b.revenueCents - a.revenueCents).slice(0, 8);
  const withSales = all.filter((row) => row.revenueCents > 0);
  const highestMargin = [...withSales].sort((a, b) => b.marginPercent - a.marginPercent).slice(0, 5);
  const lowestMargin = [...withSales].sort((a, b) => a.marginPercent - b.marginPercent).slice(0, 5);
  return { topSelling, highestMargin, lowestMargin };
}

export function suggestedOrderQty(parLevel: number, stockQty: number): number {
  return Math.max(clampInt(parLevel, 0) - clampInt(stockQty, 0), 1);
}

export function daysOfStock(stockQty: number, soldLast7Days: number): number | null {
  const velocity = soldLast7Days / 7;
  if (velocity <= 0) return null;
  return Math.round((stockQty / velocity) * 10) / 10;
}

export function restockReason(item: RestockItemInput): RestockSuggestion["reason"] | null {
  const below = item.stockQty <= item.reorderPoint;
  const days = daysOfStock(item.stockQty, item.soldLast7Days);
  const runout = days != null && days <= 3;
  if (below && runout) return "both";
  if (below) return "below_reorder";
  if (runout) return "runout_3_days";
  return null;
}

export function buildDailyRestockSheet(items: RestockItemInput[]): RestockSuggestion[] {
  return items
    .map((item) => {
      const reason = restockReason(item);
      if (!reason) return null;
      const suggested = suggestedOrderQty(item.parLevel, item.stockQty);
      return {
        ...item,
        suggestedOrderQty: suggested,
        estimatedRestockCostCents: suggested * clampInt(item.costCents, 0),
        daysOfStock: daysOfStock(item.stockQty, item.soldLast7Days),
        reason,
      };
    })
    .filter((row): row is RestockSuggestion => row != null)
    .sort((a, b) => a.stockQty - b.stockQty || a.name.localeCompare(b.name));
}

export function restockSheetCsv(rows: RestockSuggestion[]): string {
  const header = [
    "Item",
    "SKU",
    "Current Stock",
    "Sold Today",
    "Sold Last 7 Days",
    "Par Level",
    "Reorder Point",
    "Suggested Order Qty",
    "Supplier",
    "Estimated Restock Cost",
    "Reason",
  ];
  const lines = rows.map((row) =>
    [
      csvCell(row.name),
      csvCell(row.sku),
      row.stockQty,
      row.soldToday,
      row.soldLast7Days,
      row.parLevel,
      row.reorderPoint,
      row.suggestedOrderQty,
      csvCell(row.supplierName),
      (row.estimatedRestockCostCents / 100).toFixed(2),
      row.reason,
    ].join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

export function pnlCsv(summary: PosPnlSummary, periodLabel: string): string {
  const rows = [
    ["Period", periodLabel],
    ["Gross Revenue", dollars(summary.grossRevenueCents)],
    ["Cost of Goods Sold", dollars(summary.cogsCents)],
    ["Gross Profit", dollars(summary.grossProfitCents)],
    ["Gross Margin %", String(summary.grossMarginPercent)],
    ["Sales Tax Collected", dollars(summary.salesTaxCollectedCents)],
    ["Refunds/Voids", dollars(summary.refundsVoidsCents)],
    ["Tips", dollars(summary.tipsCents)],
    ["Payroll Labor Cost", dollars(summary.laborCostCents)],
    ["Net Profit", dollars(summary.netProfitCents)],
    ["Completed Sales", String(summary.completedCount)],
    ["Refund/Void Count", String(summary.refundVoidCount)],
  ];
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function dollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export const SAMPLE_POS_ITEMS = [
  { sku: "COF-001", name: "Drip Coffee", category: "Drinks", salePriceCents: 350, costCents: 70, stockQty: 40, parLevel: 30, reorderPoint: 10, supplierName: "West Texas Roasters" },
  { sku: "COF-002", name: "Latte", category: "Drinks", salePriceCents: 525, costCents: 140, stockQty: 8, parLevel: 24, reorderPoint: 8, supplierName: "West Texas Roasters" },
  { sku: "PAS-001", name: "Butter Croissant", category: "Pastry", salePriceCents: 395, costCents: 120, stockQty: 6, parLevel: 18, reorderPoint: 6, supplierName: "Basin Bakery" },
  { sku: "PAS-002", name: "Blueberry Muffin", category: "Pastry", salePriceCents: 375, costCents: 110, stockQty: 14, parLevel: 18, reorderPoint: 6, supplierName: "Basin Bakery" },
  { sku: "MER-001", name: "Blossom Tote", category: "Merch", salePriceCents: 1800, costCents: 650, stockQty: 12, parLevel: 10, reorderPoint: 3, supplierName: "Prairie Goods" },
  { sku: "MER-002", name: "Ceramic Mug", category: "Merch", salePriceCents: 1600, costCents: 500, stockQty: 2, parLevel: 8, reorderPoint: 3, supplierName: "Prairie Goods" },
] as const;
