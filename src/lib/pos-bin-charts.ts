import { addDays, DEFAULT_COMPANY_TIMEZONE, parseIsoDate } from "./dates";

export const BIN_LOOKBACK_OPTIONS = [14, 28, 56] as const;
export const BIN_SAFETY_BUFFER_OPTIONS = [0, 5, 10, 15, 20, 25] as const;
export const DEFAULT_BIN_TIMEZONE = DEFAULT_COMPANY_TIMEZONE;

export type BinLookbackDays = (typeof BIN_LOOKBACK_OPTIONS)[number];
export type BinDayOfWeek = "all" | 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type BinVariancePeriod = "today" | "7d" | "28d";

export type BinChartSettings = {
  enabled: boolean;
  lookbackDays: BinLookbackDays;
  safetyBufferPct: number;
  openHour: number;
  closeHour: number;
};

export const DEFAULT_BIN_SETTINGS: BinChartSettings = {
  enabled: false,
  lookbackDays: 28,
  safetyBufferPct: 0,
  openHour: 5,
  closeHour: 22,
};

export type BinCatalogItem = {
  id: number;
  name: string;
  sku: string;
  costCents: number;
  active: boolean;
};

export type BinSaleLine = {
  saleId: number;
  status: string;
  createdAt: string;
  revenueCents: number;
  itemId: number | null;
  itemName: string;
  sku: string;
  qty: number;
  unitCostCents: number;
  lineTotalCents: number;
  lineCogsCents: number;
};

export type BinPrepLogInput = {
  id?: number;
  itemId: number;
  itemName?: string;
  sku?: string;
  logDate: string;
  hourOfDay: number;
  recommendedPar: number;
  preppedQty: number;
  wasteQty: number;
  unitCostCents: number;
  notes?: string;
  createdBy?: string;
  createdAt?: string;
};

export type ZonedBinSale = {
  date: string;
  dayOfWeek: number;
  hour: number;
  itemId: number | null;
  itemName: string;
  sku: string;
  qty: number;
  unitCostCents: number;
  lineCogsCents: number;
  lineTotalCents: number;
  saleId: number;
  revenueCents: number;
};

export type BinHourCell = {
  hour: number;
  label: string;
  soldUnits: number;
  avgUnits: number;
  recommendedPar: number;
  peak: boolean;
};

export type BinItemRow = {
  itemId: number;
  name: string;
  sku: string;
  costCents: number;
  hours: BinHourCell[];
  peakHour: number | null;
  peakHourLabel: string;
  dailyBuildTo: number;
  totalSoldUnits: number;
};

export type BinChartSeriesPoint = {
  hour: number;
  label: string;
  avgUnits: number;
  recommendedPar: number;
  soldUnits: number;
  peak: boolean;
};

export type HourlyBinChart = {
  dayOfWeek: BinDayOfWeek;
  lookbackDays: number;
  safetyBufferPct: number;
  openHour: number;
  closeHour: number;
  startDate: string;
  endDate: string;
  activeDayCount: number;
  hours: number[];
  hourLabels: string[];
  peakHour: number | null;
  peakHourLabel: string;
  dailyBuildToTotal: number;
  items: BinItemRow[];
  series: BinChartSeriesPoint[];
};

export type TopWasteItem = {
  itemId: number;
  name: string;
  sku: string;
  wasteUnits: number;
  wasteCostCents: number;
};

export type FoodCostVariance = {
  period: BinVariancePeriod;
  label: string;
  startDate: string;
  endDate: string;
  posRevenueCents: number;
  theoreticalFoodCostCents: number;
  wasteUnits: number;
  wasteCostCents: number;
  actualFoodCostCents: number;
  theoreticalFoodCostPct: number;
  actualFoodCostPct: number;
  foodCostVariancePts: number;
  foodCostVarianceCents: number;
  preppedQty: number;
  recommendedParQty: number;
  overPrepQty: number;
  overPrepCostCents: number;
  grossProfitBeforeWasteCents: number;
  netProfitAfterWasteCents: number;
  topWasteItems: TopWasteItem[];
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function clampHour(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(23, Math.max(0, Math.round(value)));
}

export function clampSafetyBufferPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function parseBinLookbackDays(value: unknown, fallback: BinLookbackDays = 28): BinLookbackDays {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (parsed === 14 || parsed === 28 || parsed === 56) return parsed;
  return fallback;
}

export function parseBinDayOfWeek(value: unknown): BinDayOfWeek {
  if (value == null || value === "" || value === "all") return "all";
  const parsed = typeof value === "number" ? value : Number(value);
  if (parsed === 0 || parsed === 1 || parsed === 2 || parsed === 3 || parsed === 4 || parsed === 5 || parsed === 6) {
    return parsed;
  }
  return "all";
}

export function parseBinVariancePeriod(value: unknown): BinVariancePeriod {
  if (value === "7d" || value === "28d" || value === "today") return value;
  return "today";
}

export function normalizeBinSettings(input: Partial<BinChartSettings> | null | undefined): BinChartSettings {
  const openHour = clampHour(input?.openHour ?? DEFAULT_BIN_SETTINGS.openHour, DEFAULT_BIN_SETTINGS.openHour);
  let closeHour = clampHour(input?.closeHour ?? DEFAULT_BIN_SETTINGS.closeHour, DEFAULT_BIN_SETTINGS.closeHour);
  if (closeHour < openHour) closeHour = openHour;
  return {
    enabled: input?.enabled === true,
    lookbackDays: parseBinLookbackDays(input?.lookbackDays, DEFAULT_BIN_SETTINGS.lookbackDays),
    safetyBufferPct: clampSafetyBufferPct(input?.safetyBufferPct ?? DEFAULT_BIN_SETTINGS.safetyBufferPct),
    openHour,
    closeHour,
  };
}

export function hourLabel(hour: number): string {
  const safe = clampHour(hour, 0);
  const suffix = safe >= 12 ? "PM" : "AM";
  const hour12 = safe % 12 === 0 ? 12 : safe % 12;
  return `${hour12} ${suffix}`;
}

export function hoursInRange(openHour: number, closeHour: number): number[] {
  const start = clampHour(openHour, 5);
  const end = Math.max(start, clampHour(closeHour, 22));
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

export function recommendedBinPar(avgUnits: number, safetyBufferPct: number): number {
  const avg = Number.isFinite(avgUnits) ? Math.max(0, avgUnits) : 0;
  const buffer = clampSafetyBufferPct(safetyBufferPct);
  if (avg <= 0) return 0;
  return Math.ceil(avg * (1 + buffer / 100));
}

export function overPrepVariance(preppedQty: number, recommendedPar: number): number {
  const prepped = Number.isFinite(preppedQty) ? Math.round(preppedQty) : 0;
  const par = Number.isFinite(recommendedPar) ? Math.round(recommendedPar) : 0;
  return prepped - par;
}

export function foodCostPercent(costCents: number, revenueCents: number): number {
  if (revenueCents <= 0) return 0;
  return Math.round((costCents / revenueCents) * 1000) / 10;
}

export function wasteCostCents(wasteQty: number, unitCostCents: number): number {
  return Math.max(0, Math.round(wasteQty)) * Math.max(0, Math.round(unitCostCents));
}

export function parseSaleInstant(value: string | Date): Date {
  if (value instanceof Date) return value;
  const text = String(value ?? "").trim();
  if (!text) return new Date(NaN);
  if (/Z$/i.test(text) || /[+-]\d{2}:?\d{2}$/.test(text)) return new Date(text);
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)) {
    return new Date(`${text.replace(" ", "T")}Z`);
  }
  return new Date(text);
}

export function zonedDateTimeParts(
  createdAt: string | Date,
  timeZone = DEFAULT_BIN_TIMEZONE,
): { date: string; hour: number; dayOfWeek: number } {
  const instant = parseSaleInstant(createdAt);
  const zone = timeZone.trim() || DEFAULT_BIN_TIMEZONE;
  if (Number.isNaN(instant.getTime())) {
    return { date: "", hour: 0, dayOfWeek: 0 };
  }
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
  const hourText = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(instant);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
  }).format(instant);
  return {
    date,
    hour: clampHour(Number(hourText), 0),
    dayOfWeek: WEEKDAY_INDEX[weekday] ?? parseIsoDate(date).getUTCDay(),
  };
}

export function lookbackRange(today: string, lookbackDays: number): { startDate: string; endDate: string } {
  const days = parseBinLookbackDays(lookbackDays);
  return { startDate: addDays(today, -(days - 1)), endDate: today };
}

export function variancePeriodRange(
  period: BinVariancePeriod,
  today: string,
): { startDate: string; endDate: string; label: string } {
  if (period === "today") return { startDate: today, endDate: today, label: "Today" };
  const days = period === "7d" ? 7 : 28;
  return {
    startDate: addDays(today, -(days - 1)),
    endDate: today,
    label: period === "7d" ? "Last 7 days" : "Last 28 days",
  };
}

export function dayOfWeekFromIsoDate(iso: string): number {
  return parseIsoDate(iso).getUTCDay();
}

function inDateRange(date: string, startDate: string, endDate: string): boolean {
  return date >= startDate && date <= endDate;
}

export function zoneCompletedSales(lines: BinSaleLine[], timeZone: string): ZonedBinSale[] {
  const zoned: ZonedBinSale[] = [];
  for (const line of lines) {
    if (line.status !== "completed") continue;
    const parts = zonedDateTimeParts(line.createdAt, timeZone);
    if (!parts.date) continue;
    zoned.push({
      date: parts.date,
      dayOfWeek: parts.dayOfWeek,
      hour: parts.hour,
      itemId: line.itemId,
      itemName: line.itemName,
      sku: line.sku,
      qty: Math.max(0, Math.round(line.qty)),
      unitCostCents: Math.max(0, Math.round(line.unitCostCents)),
      lineCogsCents: Math.max(0, Math.round(line.lineCogsCents)),
      lineTotalCents: Math.round(line.lineTotalCents),
      saleId: line.saleId,
      revenueCents: Math.round(line.revenueCents),
    });
  }
  return zoned;
}

function matchesDay(dayOfWeek: BinDayOfWeek, value: number): boolean {
  return dayOfWeek === "all" || dayOfWeek === value;
}

export function activeSaleDays(
  sales: ZonedBinSale[],
  startDate: string,
  endDate: string,
  dayOfWeek: BinDayOfWeek,
): string[] {
  const days = new Set<string>();
  for (const sale of sales) {
    if (!inDateRange(sale.date, startDate, endDate)) continue;
    if (!matchesDay(dayOfWeek, sale.dayOfWeek)) continue;
    days.add(sale.date);
  }
  return [...days].sort();
}

export function buildHourlyBinChart(input: {
  items: BinCatalogItem[];
  sales: ZonedBinSale[];
  today: string;
  dayOfWeek?: BinDayOfWeek;
  lookbackDays?: number;
  safetyBufferPct?: number;
  openHour?: number;
  closeHour?: number;
}): HourlyBinChart {
  const settings = normalizeBinSettings({
    enabled: true,
    lookbackDays: parseBinLookbackDays(input.lookbackDays),
    safetyBufferPct: input.safetyBufferPct,
    openHour: input.openHour,
    closeHour: input.closeHour,
  });
  const dayOfWeek = input.dayOfWeek ?? "all";
  const range = lookbackRange(input.today, settings.lookbackDays);
  const hours = hoursInRange(settings.openHour, settings.closeHour);
  const activeDays = activeSaleDays(input.sales, range.startDate, range.endDate, dayOfWeek);
  const activeDayCount = activeDays.length;
  const activeDaySet = new Set(activeDays);

  const catalog = new Map<number, BinCatalogItem>();
  for (const item of input.items) catalog.set(item.id, item);

  const soldByItemHour = new Map<string, number>();
  for (const sale of input.sales) {
    if (!activeDaySet.has(sale.date)) continue;
    if (!matchesDay(dayOfWeek, sale.dayOfWeek)) continue;
    if (sale.hour < settings.openHour || sale.hour > settings.closeHour) continue;
    if (sale.itemId == null) continue;
    if (!catalog.has(sale.itemId)) {
      catalog.set(sale.itemId, {
        id: sale.itemId,
        name: sale.itemName,
        sku: sale.sku,
        costCents: sale.unitCostCents,
        active: true,
      });
    }
    const key = `${sale.itemId}:${sale.hour}`;
    soldByItemHour.set(key, (soldByItemHour.get(key) ?? 0) + sale.qty);
  }

  const items: BinItemRow[] = [...catalog.values()]
    .filter((item) => item.active || [...soldByItemHour.keys()].some((key) => key.startsWith(`${item.id}:`)))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((item) => {
      const hourCells: BinHourCell[] = hours.map((hour) => {
        const soldUnits = soldByItemHour.get(`${item.id}:${hour}`) ?? 0;
        const avgUnits = activeDayCount > 0 ? soldUnits / activeDayCount : 0;
        return {
          hour,
          label: hourLabel(hour),
          soldUnits,
          avgUnits: Math.round(avgUnits * 100) / 100,
          recommendedPar: recommendedBinPar(avgUnits, settings.safetyBufferPct),
          peak: false,
        };
      });
      const peakPar = Math.max(0, ...hourCells.map((cell) => cell.recommendedPar));
      const peakCell = peakPar > 0 ? hourCells.find((cell) => cell.recommendedPar === peakPar) ?? null : null;
      for (const cell of hourCells) cell.peak = peakCell != null && cell.hour === peakCell.hour;
      return {
        itemId: item.id,
        name: item.name,
        sku: item.sku,
        costCents: item.costCents,
        hours: hourCells,
        peakHour: peakCell?.hour ?? null,
        peakHourLabel: peakCell ? peakCell.label : "—",
        dailyBuildTo: hourCells.reduce((sum, cell) => sum + cell.recommendedPar, 0),
        totalSoldUnits: hourCells.reduce((sum, cell) => sum + cell.soldUnits, 0),
      };
    });

  const series: BinChartSeriesPoint[] = hours.map((hour) => {
    const cells = items.map((item) => item.hours.find((cell) => cell.hour === hour)).filter(Boolean) as BinHourCell[];
    return {
      hour,
      label: hourLabel(hour),
      avgUnits: Math.round(cells.reduce((sum, cell) => sum + cell.avgUnits, 0) * 100) / 100,
      recommendedPar: cells.reduce((sum, cell) => sum + cell.recommendedPar, 0),
      soldUnits: cells.reduce((sum, cell) => sum + cell.soldUnits, 0),
      peak: false,
    };
  });
  const peakSeriesPar = Math.max(0, ...series.map((point) => point.recommendedPar));
  const peakSeries = peakSeriesPar > 0 ? series.find((point) => point.recommendedPar === peakSeriesPar) ?? null : null;
  for (const point of series) point.peak = peakSeries != null && point.hour === peakSeries.hour;

  return {
    dayOfWeek,
    lookbackDays: settings.lookbackDays,
    safetyBufferPct: settings.safetyBufferPct,
    openHour: settings.openHour,
    closeHour: settings.closeHour,
    startDate: range.startDate,
    endDate: range.endDate,
    activeDayCount,
    hours,
    hourLabels: hours.map(hourLabel),
    peakHour: peakSeries?.hour ?? null,
    peakHourLabel: peakSeries ? peakSeries.label : "—",
    dailyBuildToTotal: items.reduce((sum, item) => sum + item.dailyBuildTo, 0),
    items,
    series,
  };
}

export function recommendedParForSlot(
  chart: HourlyBinChart,
  itemId: number,
  hour: number,
): number {
  const item = chart.items.find((row) => row.itemId === itemId);
  return item?.hours.find((cell) => cell.hour === hour)?.recommendedPar ?? 0;
}

export function buildWeekdayParLookup(input: {
  items: BinCatalogItem[];
  sales: ZonedBinSale[];
  today: string;
  lookbackDays?: number;
  safetyBufferPct?: number;
  openHour?: number;
  closeHour?: number;
}): Array<{ itemId: number; dayOfWeek: number; hour: number; recommendedPar: number }> {
  const rows: Array<{ itemId: number; dayOfWeek: number; hour: number; recommendedPar: number }> = [];
  for (const dayOfWeek of [0, 1, 2, 3, 4, 5, 6] as const) {
    const chart = buildHourlyBinChart({ ...input, dayOfWeek });
    for (const item of chart.items) {
      for (const cell of item.hours) {
        rows.push({
          itemId: item.itemId,
          dayOfWeek,
          hour: cell.hour,
          recommendedPar: cell.recommendedPar,
        });
      }
    }
  }
  return rows;
}

export function computeFoodCostVariance(input: {
  sales: ZonedBinSale[];
  logs: BinPrepLogInput[];
  items: BinCatalogItem[];
  period: BinVariancePeriod;
  today: string;
}): FoodCostVariance {
  const range = variancePeriodRange(input.period, input.today);
  const itemById = new Map(input.items.map((item) => [item.id, item]));
  const saleIds = new Set<number>();
  let posRevenueCents = 0;
  let theoreticalFoodCostCents = 0;

  for (const sale of input.sales) {
    if (!inDateRange(sale.date, range.startDate, range.endDate)) continue;
    theoreticalFoodCostCents += sale.lineCogsCents;
    if (!saleIds.has(sale.saleId)) {
      saleIds.add(sale.saleId);
      posRevenueCents += sale.revenueCents;
    }
  }

  let wasteUnits = 0;
  let wasteCost = 0;
  let preppedQty = 0;
  let recommendedParQty = 0;
  let overPrepQty = 0;
  let overPrepCostCents = 0;
  const wasteByItem = new Map<number, TopWasteItem>();

  for (const log of input.logs) {
    if (!inDateRange(log.logDate, range.startDate, range.endDate)) continue;
    const wasteQty = Math.max(0, Math.round(log.wasteQty));
    const prepped = Math.max(0, Math.round(log.preppedQty));
    const par = Math.max(0, Math.round(log.recommendedPar));
    const unitCost = Math.max(0, Math.round(log.unitCostCents));
    const over = overPrepVariance(prepped, par);
    wasteUnits += wasteQty;
    wasteCost += wasteCostCents(wasteQty, unitCost);
    preppedQty += prepped;
    recommendedParQty += par;
    overPrepQty += over;
    if (over > 0) overPrepCostCents += over * unitCost;
    const catalog = itemById.get(log.itemId);
    const current = wasteByItem.get(log.itemId) ?? {
      itemId: log.itemId,
      name: log.itemName || catalog?.name || `Item ${log.itemId}`,
      sku: log.sku || catalog?.sku || "",
      wasteUnits: 0,
      wasteCostCents: 0,
    };
    current.wasteUnits += wasteQty;
    current.wasteCostCents += wasteCostCents(wasteQty, unitCost);
    wasteByItem.set(log.itemId, current);
  }

  const actualFoodCostCents = theoreticalFoodCostCents + wasteCost;
  const theoreticalFoodCostPct = foodCostPercent(theoreticalFoodCostCents, posRevenueCents);
  const actualFoodCostPct = foodCostPercent(actualFoodCostCents, posRevenueCents);
  const topWasteItems = [...wasteByItem.values()]
    .filter((row) => row.wasteCostCents > 0 || row.wasteUnits > 0)
    .sort((a, b) => b.wasteCostCents - a.wasteCostCents || b.wasteUnits - a.wasteUnits || a.name.localeCompare(b.name));

  return {
    period: input.period,
    label: range.label,
    startDate: range.startDate,
    endDate: range.endDate,
    posRevenueCents,
    theoreticalFoodCostCents,
    wasteUnits,
    wasteCostCents: wasteCost,
    actualFoodCostCents,
    theoreticalFoodCostPct,
    actualFoodCostPct,
    foodCostVariancePts: Math.round((actualFoodCostPct - theoreticalFoodCostPct) * 10) / 10,
    foodCostVarianceCents: wasteCost,
    preppedQty,
    recommendedParQty,
    overPrepQty,
    overPrepCostCents,
    grossProfitBeforeWasteCents: posRevenueCents - theoreticalFoodCostCents,
    netProfitAfterWasteCents: posRevenueCents - actualFoodCostCents,
    topWasteItems,
  };
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function binChartCsv(chart: HourlyBinChart): string {
  const header = ["Item", "SKU", ...chart.hourLabels, "Daily Build-To", "Peak Hour"];
  const lines = chart.items.map((item) =>
    [
      csvCell(item.name),
      csvCell(item.sku),
      ...item.hours.map((cell) => cell.recommendedPar),
      item.dailyBuildTo,
      csvCell(item.peakHourLabel),
    ].join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

export function weekdayName(dayOfWeek: BinDayOfWeek): string {
  if (dayOfWeek === "all") return "All days";
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dayOfWeek] ?? "All days";
}
