import { addDays, businessToday } from "./dates";
import { sql } from "./db";
import { listPosItems } from "./pos";
import {
  DEFAULT_BIN_SETTINGS,
  binChartCsv,
  buildHourlyBinChart,
  buildWeekdayParLookup,
  computeFoodCostVariance,
  dayOfWeekFromIsoDate,
  lookbackRange,
  normalizeBinSettings,
  parseBinDayOfWeek,
  parseBinLookbackDays,
  parseBinVariancePeriod,
  recommendedParForSlot,
  variancePeriodRange,
  zoneCompletedSales,
  type BinCatalogItem,
  type BinChartSettings,
  type BinDayOfWeek,
  type BinPrepLogInput,
  type BinSaleLine,
  type BinVariancePeriod,
  type FoodCostVariance,
  type HourlyBinChart,
} from "./pos-bin-charts";
import { HttpError } from "./validate";

function asBool(value: boolean | number | null | undefined): boolean {
  return value === true || value === 1;
}

function num(value: number | string | null | undefined): number {
  return Number(value ?? 0) || 0;
}

export type BinPrepLog = BinPrepLogInput & {
  id: number;
  companyId: number;
  itemName: string;
  sku: string;
  notes: string;
  createdBy: string;
  createdAt: string;
};

export async function companyBinTimezone(companyId: number): Promise<string> {
  const rows = await sql<{ timezone: string | null }>("select timezone from companies where id = $1", [companyId]);
  return rows[0]?.timezone?.trim() || "America/Chicago";
}

export async function readBinSettings(companyId: number): Promise<BinChartSettings> {
  const rows = await sql<Record<string, unknown>>(
    `select bin_charts_enabled, bin_lookback_days, bin_safety_buffer_pct, bin_open_hour, bin_close_hour
     from pos_bin_settings where company_id = $1`,
    [companyId],
  );
  const row = rows[0];
  if (!row) return { ...DEFAULT_BIN_SETTINGS };
  return normalizeBinSettings({
    enabled: asBool(row.bin_charts_enabled as boolean | number),
    lookbackDays: parseBinLookbackDays(num(row.bin_lookback_days as number)),
    safetyBufferPct: num(row.bin_safety_buffer_pct as number),
    openHour: num(row.bin_open_hour as number),
    closeHour: num(row.bin_close_hour as number),
  });
}

export async function saveBinSettings(
  companyId: number,
  patch: Partial<BinChartSettings>,
): Promise<BinChartSettings> {
  const current = await readBinSettings(companyId);
  const next = normalizeBinSettings({
    enabled: patch.enabled ?? current.enabled,
    lookbackDays: patch.lookbackDays ?? current.lookbackDays,
    safetyBufferPct: patch.safetyBufferPct ?? current.safetyBufferPct,
    openHour: patch.openHour ?? current.openHour,
    closeHour: patch.closeHour ?? current.closeHour,
  });
  await sql(
    `insert into pos_bin_settings
      (company_id, bin_charts_enabled, bin_lookback_days, bin_safety_buffer_pct, bin_open_hour, bin_close_hour, updated_at)
     values ($1, $2, $3, $4, $5, $6, now())
     on conflict (company_id) do update set
       bin_charts_enabled = excluded.bin_charts_enabled,
       bin_lookback_days = excluded.bin_lookback_days,
       bin_safety_buffer_pct = excluded.bin_safety_buffer_pct,
       bin_open_hour = excluded.bin_open_hour,
       bin_close_hour = excluded.bin_close_hour,
       updated_at = now()`,
    [companyId, next.enabled, next.lookbackDays, next.safetyBufferPct, next.openHour, next.closeHour],
  );
  return next;
}

async function catalogItems(companyId: number): Promise<BinCatalogItem[]> {
  const items = await listPosItems(companyId, true);
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    sku: item.sku,
    costCents: item.costCents,
    active: item.active,
  }));
}

export async function listBinSaleLines(companyId: number, startDate: string, endDate: string): Promise<BinSaleLine[]> {
  const paddedStart = addDays(startDate, -1);
  const paddedEnd = addDays(endDate, 1);
  const rows = await sql<Record<string, unknown>>(
    `select s.id as sale_id, s.status, s.created_at::text as created_at,
            (s.subtotal_cents - s.discount_cents) as revenue_cents,
            i.item_id, i.item_name, i.sku, i.qty, i.unit_cost_cents, i.line_total_cents, i.line_cogs_cents
     from pos_sales s
     join pos_sale_items i on i.sale_id = s.id
     where s.company_id = $1
       and s.status = 'completed'
       and substr(s.created_at::text, 1, 10) >= $2
       and substr(s.created_at::text, 1, 10) <= $3
     order by s.id, i.id`,
    [companyId, paddedStart, paddedEnd],
  );
  return rows.map((row) => ({
    saleId: num(row.sale_id as number),
    status: String(row.status ?? "completed"),
    createdAt: String(row.created_at ?? ""),
    revenueCents: num(row.revenue_cents as number),
    itemId: row.item_id == null ? null : num(row.item_id as number),
    itemName: String(row.item_name ?? ""),
    sku: String(row.sku ?? ""),
    qty: num(row.qty as number),
    unitCostCents: num(row.unit_cost_cents as number),
    lineTotalCents: num(row.line_total_cents as number),
    lineCogsCents: num(row.line_cogs_cents as number),
  }));
}

function mapLog(row: Record<string, unknown>): BinPrepLog {
  return {
    id: num(row.id as number),
    companyId: num(row.company_id as number),
    itemId: num(row.item_id as number),
    itemName: String(row.item_name ?? ""),
    sku: String(row.sku ?? ""),
    logDate: String(row.log_date ?? "").slice(0, 10),
    hourOfDay: num(row.hour_of_day as number),
    recommendedPar: num(row.recommended_par as number),
    preppedQty: num(row.prepped_qty as number),
    wasteQty: num(row.waste_qty as number),
    unitCostCents: num(row.unit_cost_cents as number),
    notes: String(row.notes ?? ""),
    createdBy: String(row.created_by ?? ""),
    createdAt: String(row.created_at ?? ""),
  };
}

export async function listBinPrepLogs(companyId: number, startDate?: string, endDate?: string, limit = 80): Promise<BinPrepLog[]> {
  const rows = await sql<Record<string, unknown>>(
    `select l.*, l.log_date::text as log_date, l.created_at::text as created_at, i.name as item_name, i.sku
     from pos_bin_prep_logs l
     join pos_items i on i.id = l.item_id
     where l.company_id = $1
       and ($2::text is null or l.log_date::text >= $2)
       and ($3::text is null or l.log_date::text <= $3)
     order by l.log_date desc, l.hour_of_day desc, l.id desc
     limit $4`,
    [companyId, startDate ?? null, endDate ?? null, limit],
  );
  return rows.map(mapLog);
}

export async function requireBinChartsEnabled(companyId: number): Promise<BinChartSettings> {
  const settings = await readBinSettings(companyId);
  if (!settings.enabled) {
    throw new HttpError(409, "Enable Bin Charts & Food Waste Control before logging prep and waste.");
  }
  return settings;
}

export async function createBinPrepLog(input: {
  companyId: number;
  createdBy: string;
  itemId: number;
  logDate: string;
  hourOfDay: number;
  preppedQty: number;
  wasteQty: number;
  notes?: string;
}): Promise<BinPrepLog> {
  const settings = await requireBinChartsEnabled(input.companyId);
  const hour = Math.round(input.hourOfDay);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new HttpError(400, "Hour must be between 0 and 23.");
  const preppedQty = Math.round(input.preppedQty);
  const wasteQty = Math.round(input.wasteQty);
  if (preppedQty < 0 || wasteQty < 0) throw new HttpError(400, "Prep and waste quantities cannot be negative.");
  if (preppedQty === 0 && wasteQty === 0) throw new HttpError(400, "Enter a prepped quantity, a waste quantity, or both.");

  const items = await catalogItems(input.companyId);
  const item = items.find((row) => row.id === input.itemId);
  if (!item) throw new HttpError(404, "That catalog item was not found.");

  const timezone = await companyBinTimezone(input.companyId);
  const today = businessToday(timezone);
  const lookback = lookbackRange(today, settings.lookbackDays);
  const sales = zoneCompletedSales(await listBinSaleLines(input.companyId, lookback.startDate, lookback.endDate), timezone);
  const chart = buildHourlyBinChart({
    items,
    sales,
    today,
    dayOfWeek: dayOfWeekFromIsoDate(input.logDate) as BinDayOfWeek,
    lookbackDays: settings.lookbackDays,
    safetyBufferPct: settings.safetyBufferPct,
    openHour: settings.openHour,
    closeHour: settings.closeHour,
  });
  const recommendedPar = recommendedParForSlot(chart, item.id, hour);

  const inserted = await sql<{ id: number }>(
    `insert into pos_bin_prep_logs
      (company_id, item_id, log_date, hour_of_day, recommended_par, prepped_qty, waste_qty, unit_cost_cents, notes, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     returning id`,
    [
      input.companyId,
      item.id,
      input.logDate,
      hour,
      recommendedPar,
      preppedQty,
      wasteQty,
      item.costCents,
      (input.notes ?? "").trim(),
      input.createdBy,
    ],
  );
  const logs = await listBinPrepLogs(input.companyId, input.logDate, input.logDate, 200);
  const created = logs.find((row) => row.id === inserted[0].id);
  if (!created) throw new HttpError(500, "The prep log was saved but could not be reloaded.");
  return created;
}

export async function deleteBinPrepLog(companyId: number, logId: number): Promise<void> {
  const rows = await sql<{ id: number }>(
    "select id from pos_bin_prep_logs where company_id = $1 and id = $2",
    [companyId, logId],
  );
  if (!rows[0]) throw new HttpError(404, "That prep and waste log was not found.");
  await sql("delete from pos_bin_prep_logs where company_id = $1 and id = $2", [companyId, logId]);
}

export type BinChartsPayload = {
  settings: BinChartSettings;
  timezone: string;
  today: string;
  dayOfWeek: BinDayOfWeek;
  lookbackDays: number;
  safetyBufferPct: number;
  period: BinVariancePeriod;
  items: BinCatalogItem[];
  chart: HourlyBinChart | null;
  weekdayPars: Array<{ itemId: number; dayOfWeek: number; hour: number; recommendedPar: number }>;
  variance: FoodCostVariance | null;
  logs: BinPrepLog[];
};

export async function loadBinChartsPayload(
  companyId: number,
  query: {
    dayOfWeek?: unknown;
    lookbackDays?: unknown;
    safetyBufferPct?: unknown;
    period?: unknown;
  },
): Promise<BinChartsPayload> {
  const settings = await readBinSettings(companyId);
  const timezone = await companyBinTimezone(companyId);
  const today = businessToday(timezone);
  const items = await catalogItems(companyId);
  const dayOfWeek = parseBinDayOfWeek(query.dayOfWeek);
  const lookbackDays = query.lookbackDays == null || query.lookbackDays === ""
    ? settings.lookbackDays
    : parseBinLookbackDays(query.lookbackDays, settings.lookbackDays);
  const safetyBufferPct =
    query.safetyBufferPct == null || query.safetyBufferPct === ""
      ? settings.safetyBufferPct
      : Math.min(100, Math.max(0, Math.round(Number(query.safetyBufferPct) || 0)));
  const period = parseBinVariancePeriod(query.period);

  if (!settings.enabled) {
    return {
      settings,
      timezone,
      today,
      dayOfWeek,
      lookbackDays,
      safetyBufferPct,
      period,
      items: items.filter((item) => item.active),
      chart: null,
      weekdayPars: [],
      variance: null,
      logs: [],
    };
  }

  const lookback = lookbackRange(today, lookbackDays);
  const varianceRange = variancePeriodRange(period, today);
  const saleStart = lookback.startDate < varianceRange.startDate ? lookback.startDate : varianceRange.startDate;
  const sales = zoneCompletedSales(await listBinSaleLines(companyId, saleStart, today), timezone);
  const logs = await listBinPrepLogs(companyId, varianceRange.startDate, varianceRange.endDate, 120);
  const chartInput = {
    items,
    sales,
    today,
    lookbackDays,
    safetyBufferPct,
    openHour: settings.openHour,
    closeHour: settings.closeHour,
  };
  const chart = buildHourlyBinChart({ ...chartInput, dayOfWeek });
  const variance = computeFoodCostVariance({
    sales,
    logs,
    items,
    period,
    today,
  });
  return {
    settings,
    timezone,
    today,
    dayOfWeek,
    lookbackDays,
    safetyBufferPct,
    period,
    items: items.filter((item) => item.active),
    chart,
    weekdayPars: buildWeekdayParLookup(chartInput),
    variance,
    logs,
  };
}

export function binChartsCsvResponse(chart: HourlyBinChart): Response {
  return new Response(binChartCsv(chart), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="blossom-bin-charts.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
