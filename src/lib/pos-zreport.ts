import { businessDateOf, businessToday } from "./dates";
import { sql } from "./db";
import { listPosSalesInRange } from "./pos";
import { POS_ORDER_TYPES, type PosOrderType } from "./pos";

export type ZReport = {
  date: string;
  orderCount: number;
  refundedCount: number;
  voidedCount: number;
  grossSalesCents: number;
  discountCents: number;
  netSalesCents: number;
  taxCents: number;
  tipsCents: number;
  totalCollectedCents: number;
  cashSalesCents: number;
  cardSalesCents: number;
  cashCount: number;
  cardCount: number;
  refundedCents: number;
  byOrderType: Array<{ orderType: PosOrderType; count: number; netSalesCents: number }>;
  labor: {
    timesheetCostCents: number;
    openClockCostCents: number;
    totalLaborCostCents: number;
    laborPercentOfNetSales: number | null;
    clockedInNow: number;
  };
};

function cents(value: unknown): number {
  return Math.round(Number(value ?? 0) * 100);
}

function minutesBetweenTimes(clockIn: string, clockOut: string): number {
  const [ih, im] = clockIn.split(":").map(Number);
  const [oh, om] = clockOut.split(":").map(Number);
  let minutes = oh * 60 + om - (ih * 60 + im);
  if (minutes < 0) minutes += 24 * 60;
  return minutes;
}

function parseTimestamp(value: string): number {
  let iso = value.includes("T") ? value : value.replace(" ", "T");
  if (/[+-]\d\d$/.test(iso)) iso += ":00";
  if (!/(Z|[+-]\d\d:\d\d)$/.test(iso)) iso += "Z";
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Date.now();
}

/** Labor cost for one business day: recorded timesheets plus employees still clocked in. */
export async function dailyLaborCost(companyId: number, date: string, now = Date.now()) {
  const sheets = await sql<{ employee_id: number; clock_in: string; clock_out: string; break_minutes: number; overnight: boolean | number | null; pay_rate: string | number }>(
    "select t.employee_id, t.clock_in::text as clock_in, t.clock_out::text as clock_out, t.break_minutes, t.overnight, e.pay_rate from timesheets t join employees e on e.id = t.employee_id where e.company_id = $1 and t.work_date::text = $2",
    [companyId, date],
  );
  let timesheetCostCents = 0;
  const employeesWithSheets = new Set<number>();
  for (const row of sheets) {
    employeesWithSheets.add(Number(row.employee_id));
    const minutes = Math.max(0, minutesBetweenTimes(String(row.clock_in), String(row.clock_out)) - Number(row.break_minutes ?? 0));
    timesheetCostCents += Math.round((minutes / 60) * cents(row.pay_rate));
  }

  // Employees whose latest punch today (or overnight) is not a clock-out are still on the clock.
  const punches = await sql<{ employee_id: number; punch_type: string; punched_at: string; work_date: string; pay_rate: string | number }>(
    "select p.employee_id, p.punch_type, p.punched_at::text as punched_at, p.work_date::text as work_date, e.pay_rate from time_punches p join employees e on e.id = p.employee_id where p.company_id = $1 order by p.employee_id, p.punched_at, p.id",
    [companyId],
  );
  const lastByEmployee = new Map<number, (typeof punches)[number]>();
  const clockInByEmployee = new Map<number, string>();
  for (const punch of punches) {
    const id = Number(punch.employee_id);
    lastByEmployee.set(id, punch);
    if (punch.punch_type === "clock_in") clockInByEmployee.set(id, String(punch.punched_at));
  }
  let openClockCostCents = 0;
  let clockedInNow = 0;
  for (const [id, last] of lastByEmployee) {
    if (last.punch_type === "clock_out") continue;
    const start = clockInByEmployee.get(id);
    if (!start) continue;
    if (String(last.work_date).slice(0, 10) !== date && businessDateOf(start) !== date) continue;
    clockedInNow += 1;
    const minutes = Math.max(0, (now - parseTimestamp(start)) / 60000);
    openClockCostCents += Math.round((minutes / 60) * cents(last.pay_rate));
  }
  void employeesWithSheets;
  return { timesheetCostCents, openClockCostCents, clockedInNow };
}

export async function buildZReport(companyId: number, date = businessToday(), now = Date.now()): Promise<ZReport> {
  const sales = await listPosSalesInRange(companyId, date, date);
  const report: ZReport = {
    date,
    orderCount: 0,
    refundedCount: 0,
    voidedCount: 0,
    grossSalesCents: 0,
    discountCents: 0,
    netSalesCents: 0,
    taxCents: 0,
    tipsCents: 0,
    totalCollectedCents: 0,
    cashSalesCents: 0,
    cardSalesCents: 0,
    cashCount: 0,
    cardCount: 0,
    refundedCents: 0,
    byOrderType: POS_ORDER_TYPES.map((orderType) => ({ orderType, count: 0, netSalesCents: 0 })),
    labor: { timesheetCostCents: 0, openClockCostCents: 0, totalLaborCostCents: 0, laborPercentOfNetSales: null, clockedInNow: 0 },
  };
  for (const sale of sales) {
    if (sale.status === "pending") continue;
    if (sale.status === "voided") {
      report.voidedCount += 1;
      continue;
    }
    if (sale.status === "refunded") {
      report.refundedCount += 1;
      report.refundedCents += sale.totalCents;
      continue;
    }
    report.orderCount += 1;
    report.grossSalesCents += sale.subtotalCents;
    report.discountCents += sale.discountCents;
    const net = sale.subtotalCents - sale.discountCents;
    report.netSalesCents += net;
    report.taxCents += sale.taxCents;
    report.tipsCents += sale.tipCents;
    report.totalCollectedCents += sale.totalCents;
    if (sale.paymentMethod === "cash") {
      report.cashSalesCents += sale.totalCents;
      report.cashCount += 1;
    } else {
      report.cardSalesCents += sale.totalCents;
      report.cardCount += 1;
    }
    const bucket = report.byOrderType.find((row) => row.orderType === sale.orderType);
    if (bucket) {
      bucket.count += 1;
      bucket.netSalesCents += net;
    }
  }
  const labor = await dailyLaborCost(companyId, date, now);
  const totalLaborCostCents = labor.timesheetCostCents + labor.openClockCostCents;
  report.labor = {
    ...labor,
    totalLaborCostCents,
    laborPercentOfNetSales: report.netSalesCents > 0 ? Math.round((totalLaborCostCents / report.netSalesCents) * 1000) / 10 : null,
  };
  return report;
}

function money(value: number): string {
  return "$" + (value / 100).toFixed(2);
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function buildZReportHtml(report: ZReport, companyName: string, paper: "80mm" | "letter" = "80mm"): string {
  const line = (label: string, value: string) => "<div class=\"row\"><span>" + esc(label) + "</span><span>" + esc(value) + "</span></div>";
  const page = paper === "letter" ? "letter" : "80mm auto";
  const width = paper === "letter" ? "7in" : "72mm";
  const types = report.byOrderType
    .filter((row) => row.count > 0)
    .map((row) => line((row.orderType === "dine_in" ? "Dine-In" : row.orderType === "takeout" ? "Takeout" : row.orderType === "drive_thru" ? "Drive-Thru" : "Counter") + " (" + row.count + ")", money(row.netSalesCents)))
    .join("");
  return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\" /><title>Z-Report " + esc(report.date) + "</title><style>" +
    "@page { size: " + page + "; margin: " + (paper === "letter" ? "0.6in" : "0") + "; }" +
    "body { font-family: 'Courier New', monospace; width: " + width + "; margin: 0 auto; padding: 4px; font-size: 12px; color: #000; }" +
    "h1 { font-size: 15px; text-align: center; margin: 4px 0; } p { text-align: center; margin: 2px 0; }" +
    ".row { display: flex; justify-content: space-between; gap: 8px; } hr { border: none; border-top: 1px dashed #000; }" +
    ".total { font-weight: 700; } @media print { button { display: none; } }</style></head><body>" +
    "<button onclick=\"window.print()\">Print Z-Report</button>" +
    "<h1>" + esc(companyName) + "</h1><p>End-of-Day Z-Report</p><p>" + esc(report.date) + "</p><hr />" +
    line("Orders", String(report.orderCount)) +
    line("Gross sales", money(report.grossSalesCents)) +
    line("Discounts", "-" + money(report.discountCents)) +
    "<div class=\"row total\"><span>Net sales</span><span>" + money(report.netSalesCents) + "</span></div>" +
    line("Sales tax", money(report.taxCents)) +
    line("Tips", money(report.tipsCents)) +
    line("Total collected", money(report.totalCollectedCents)) +
    "<hr />" +
    line("Cash (" + report.cashCount + ")", money(report.cashSalesCents)) +
    line("Card (" + report.cardCount + ")", money(report.cardSalesCents)) +
    line("Refunds (" + report.refundedCount + ")", money(report.refundedCents)) +
    line("Voided", String(report.voidedCount)) +
    (types ? "<hr />" + types : "") +
    "<hr />" +
    line("Labor cost (timesheets)", money(report.labor.timesheetCostCents)) +
    line("Labor cost (still clocked in)", money(report.labor.openClockCostCents)) +
    "<div class=\"row total\"><span>Labor % of net sales</span><span>" + (report.labor.laborPercentOfNetSales == null ? "n/a" : report.labor.laborPercentOfNetSales.toFixed(1) + "%") + "</span></div>" +
    "<hr /><p>Labor cost uses hourly pay rates times recorded or open clock hours. Not a payroll run.</p>" +
    "</body></html>";
}
