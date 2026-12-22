"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, money } from "@/lib/api";
import {
  BIN_LOOKBACK_OPTIONS,
  BIN_SAFETY_BUFFER_OPTIONS,
  dayOfWeekFromIsoDate,
  hourLabel,
  hoursInRange,
  overPrepVariance,
  weekdayName,
  type BinDayOfWeek,
  type BinVariancePeriod,
  type FoodCostVariance,
  type HourlyBinChart,
} from "@/lib/pos-bin-charts";
import { Badge, Button, Field, inputClass } from "@/components/ui";

type BinSettings = {
  enabled: boolean;
  lookbackDays: 14 | 28 | 56;
  safetyBufferPct: number;
  openHour: number;
  closeHour: number;
};

type CatalogItem = {
  id: number;
  name: string;
  sku: string;
  costCents: number;
  active: boolean;
};

type PrepLog = {
  id: number;
  itemId: number;
  itemName: string;
  sku: string;
  logDate: string;
  hourOfDay: number;
  recommendedPar: number;
  preppedQty: number;
  wasteQty: number;
  unitCostCents: number;
  notes: string;
};

type BinChartsResponse = {
  settings: BinSettings;
  timezone: string;
  today: string;
  dayOfWeek: BinDayOfWeek;
  lookbackDays: number;
  safetyBufferPct: number;
  period: BinVariancePeriod;
  items: CatalogItem[];
  chart: HourlyBinChart | null;
  weekdayPars: Array<{ itemId: number; dayOfWeek: number; hour: number; recommendedPar: number }>;
  variance: FoodCostVariance | null;
  logs: PrepLog[];
};

function cents(value: number): string {
  return money(value / 100);
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const DAY_FILTERS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All days" },
  { value: "0", label: "Sun" },
  { value: "1", label: "Mon" },
  { value: "2", label: "Tue" },
  { value: "3", label: "Wed" },
  { value: "4", label: "Thu" },
  { value: "5", label: "Fri" },
  { value: "6", label: "Sat" },
];

export function PosBinCharts({
  onError,
  onNotice,
}: {
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [data, setData] = useState<BinChartsResponse | null>(null);
  const [dayOfWeek, setDayOfWeek] = useState("all");
  const [lookbackDays, setLookbackDays] = useState("28");
  const [safetyBufferPct, setSafetyBufferPct] = useState("0");
  const [period, setPeriod] = useState<BinVariancePeriod>("today");
  const [busy, setBusy] = useState("");
  const [itemId, setItemId] = useState("");
  const [logDate, setLogDate] = useState("");
  const [hourOfDay, setHourOfDay] = useState("5");
  const [preppedQty, setPreppedQty] = useState("");
  const [wasteQty, setWasteQty] = useState("");
  const [notes, setNotes] = useState("");
  const [openHour, setOpenHour] = useState("5");
  const [closeHour, setCloseHour] = useState("22");
  const hourReady = useRef(false);

  async function load(next?: {
    dayOfWeek?: string;
    lookbackDays?: string;
    safetyBufferPct?: string;
    period?: BinVariancePeriod;
  }) {
    const params = new URLSearchParams({
      dayOfWeek: next?.dayOfWeek ?? dayOfWeek,
      lookbackDays: next?.lookbackDays ?? lookbackDays,
      safetyBufferPct: next?.safetyBufferPct ?? safetyBufferPct,
      period: next?.period ?? period,
    });
    const result = await api<BinChartsResponse>(`/api/pos/bin-charts?${params.toString()}`);
    setData(result);
    setLookbackDays(String(result.lookbackDays));
    setSafetyBufferPct(String(result.safetyBufferPct));
    setOpenHour(String(result.settings.openHour));
    setCloseHour(String(result.settings.closeHour));
    if (!logDate) setLogDate(result.today);
    if (!itemId && result.items[0]) setItemId(String(result.items[0].id));
    if (!hourReady.current) {
      hourReady.current = true;
      const currentHour = Number(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: result.timezone || "America/Chicago",
          hour: "2-digit",
          hourCycle: "h23",
        }).format(new Date()),
      );
      if (currentHour >= result.settings.openHour && currentHour <= result.settings.closeHour) {
        setHourOfDay(String(currentHour));
      }
    }
    return result;
  }

  useEffect(() => {
    void load().catch((err: unknown) => onError(err instanceof Error ? err.message : "Could not load Bin Charts."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hourOptions = useMemo(() => {
    if (!data) return hoursInRange(5, 22);
    return hoursInRange(data.settings.openHour, data.settings.closeHour);
  }, [data]);

  const livePar = useMemo(() => {
    if (!data || !itemId || !logDate) return 0;
    const dow = dayOfWeekFromIsoDate(logDate);
    const hour = Number(hourOfDay);
    return (
      data.weekdayPars.find((row) => row.itemId === Number(itemId) && row.dayOfWeek === dow && row.hour === hour)
        ?.recommendedPar ?? 0
    );
  }, [data, itemId, logDate, hourOfDay]);

  const overBy = overPrepVariance(Number(preppedQty) || 0, livePar);
  const overTone = overBy > 2 ? "bad" : overBy > 0 ? "warn" : "good";

  async function enableCharts() {
    setBusy("enable");
    onError("");
    try {
      await api("/api/pos/bin-charts/settings", {
        method: "PUT",
        body: JSON.stringify({ binChartsEnabled: true }),
      });
      onNotice("Bin Charts & Food Waste Control is on for this company.");
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not enable Bin Charts.");
    } finally {
      setBusy("");
    }
  }

  async function saveSettings(enabled = true) {
    setBusy("settings");
    onError("");
    try {
      await api("/api/pos/bin-charts/settings", {
        method: "PUT",
        body: JSON.stringify({
          binChartsEnabled: enabled,
          lookbackDays: Number(lookbackDays),
          safetyBufferPct: Number(safetyBufferPct),
          openHour: Number(openHour),
          closeHour: Number(closeHour),
        }),
      });
      onNotice(enabled ? "Bin Chart settings saved." : "Bin Charts turned off. Register, P&L, and restock stay available.");
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not save Bin Chart settings.");
    } finally {
      setBusy("");
    }
  }

  async function applyFilters(next: {
    dayOfWeek?: string;
    lookbackDays?: string;
    safetyBufferPct?: string;
    period?: BinVariancePeriod;
  }) {
    if (next.dayOfWeek != null) setDayOfWeek(next.dayOfWeek);
    if (next.lookbackDays != null) setLookbackDays(next.lookbackDays);
    if (next.safetyBufferPct != null) setSafetyBufferPct(next.safetyBufferPct);
    if (next.period != null) setPeriod(next.period);
    try {
      await load(next);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not refresh Bin Charts.");
    }
  }

  async function submitLog() {
    setBusy("log");
    onError("");
    try {
      await api("/api/pos/bin-charts/logs", {
        method: "POST",
        body: JSON.stringify({
          itemId: Number(itemId),
          logDate,
          hourOfDay: Number(hourOfDay),
          preppedQty: Number(preppedQty) || 0,
          wasteQty: Number(wasteQty) || 0,
          notes,
        }),
      });
      setNotes("");
      setPreppedQty("");
      setWasteQty("");
      await load();
      onNotice("Prep and waste logged. Variance totals updated.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not save the prep log.");
    } finally {
      setBusy("");
    }
  }

  async function removeLog(id: number) {
    try {
      await api(`/api/pos/bin-charts/logs/${id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not delete that log.");
    }
  }

  if (!data) return <p className="text-sm text-muted">Loading Bin Charts…</p>;

  if (!data.settings.enabled) {
    return (
      <article className="rounded-3xl border border-line bg-white p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Optional for food shops</p>
        <h2 className="mt-2 font-display text-3xl text-pine-deep">Bin Charts & Food Waste Control</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">
          Bin Charts use completed POS sales to recommend an hourly build-to count, then track prep, waste, and profit after waste.
        </p>
        <ul className="mt-4 grid gap-2 text-sm leading-6 text-ink">
          <li>Hourly bin / par counts from real item sales in this company timezone.</li>
          <li>Prep and waste logs that snapshot recommended par and item cost.</li>
          <li>Food cost variance versus profit for today, 7 days, and 28 days.</li>
        </ul>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => void enableCharts()} disabled={busy !== ""}>
            {busy === "enable" ? "Enabling…" : "Enable Bin Charts"}
          </Button>
          <Link
            href="/templates/bin-chart"
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep"
          >
            Print blank bin chart
          </Link>
        </div>
      </article>
    );
  }

  const variance = data.variance;
  const chart = data.chart;
  const topWaste = variance?.topWasteItems[0];

  return (
    <div className="grid min-w-0 gap-4">
      <section className="print-hidden min-w-0 rounded-3xl border border-line bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words font-display text-2xl text-pine-deep">Bin Charts & Food Waste Control</h2>
            <p className="mt-1 text-sm text-muted">
              Hourly build-to counts from completed sales in {data.timezone}. Times follow the company clock.
            </p>
          </div>
          <Button variant="secondary" onClick={() => void saveSettings(false)} disabled={busy !== ""}>
            Turn off Bin Charts
          </Button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Lookback window">
            <select
              className={inputClass}
              value={lookbackDays}
              onChange={(event) => void applyFilters({ lookbackDays: event.target.value })}
            >
              {BIN_LOOKBACK_OPTIONS.map((days) => (
                <option key={days} value={days}>
                  {days} days
                </option>
              ))}
            </select>
          </Field>
          <Field label="Safety buffer %">
            <select
              className={inputClass}
              value={safetyBufferPct}
              onChange={(event) => void applyFilters({ safetyBufferPct: event.target.value })}
            >
              {BIN_SAFETY_BUFFER_OPTIONS.map((pct) => (
                <option key={pct} value={pct}>
                  {pct}%
                </option>
              ))}
            </select>
          </Field>
          <Field label="Open hour">
            <select className={inputClass} value={openHour} onChange={(event) => setOpenHour(event.target.value)}>
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>
                  {hourLabel(hour)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Close hour">
            <select className={inputClass} value={closeHour} onChange={(event) => setCloseHour(event.target.value)}>
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>
                  {hourLabel(hour)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="mt-3">
          <Button variant="secondary" onClick={() => void saveSettings(true)} disabled={busy !== ""}>
            {busy === "settings" ? "Saving…" : "Save hours and defaults"}
          </Button>
        </div>
      </section>

      {variance ? (
        <div className="print-hidden grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Waste Cost" value={cents(variance.wasteCostCents)} />
          <Kpi
            label="Food Cost Variance"
            value={`${variance.foodCostVariancePts} pts · ${cents(variance.foodCostVarianceCents)}`}
          />
          <Kpi label="Net Profit After Waste" value={cents(variance.netProfitAfterWasteCents)} />
          <Kpi label="Top Waste Item" value={topWaste ? `${topWaste.name}` : "None logged"} hint={topWaste ? cents(topWaste.wasteCostCents) : undefined} />
        </div>
      ) : null}

      <div className="print-hidden flex flex-wrap gap-2">
        {([
          ["today", "Today"],
          ["7d", "7 Days"],
          ["28d", "28 Days"],
        ] as const).map(([value, label]) => (
          <Button key={value} variant={period === value ? "primary" : "secondary"} onClick={() => void applyFilters({ period: value })}>
            {label}
          </Button>
        ))}
      </div>

      {variance ? (
        <section className="print-hidden min-w-0 rounded-3xl border border-line bg-white p-4">
          <h3 className="font-medium">Food cost variance vs profit · {variance.label}</h3>
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
            <p>POS revenue {cents(variance.posRevenueCents)}</p>
            <p>Food cost incl. waste {cents(variance.actualFoodCostCents)} · {variance.actualFoodCostPct}%</p>
            <p className="text-muted sm:col-span-2 xl:col-span-3">Food cost incl. waste is the ingredient cost of items sold plus logged waste.</p>
            <p>Theoretical food cost {cents(variance.theoreticalFoodCostCents)} · {variance.theoreticalFoodCostPct}%</p>
            <p>Waste units {variance.wasteUnits}</p>
            <p>Actual food cost {cents(variance.actualFoodCostCents)} · {variance.actualFoodCostPct}%</p>
            <p>Over-prep variance {variance.overPrepQty} units · {cents(variance.overPrepCostCents)}</p>
            <p>Gross profit before waste {cents(variance.grossProfitBeforeWasteCents)}</p>
          </div>
          {variance.topWasteItems.length > 0 ? (
            <ul className="mt-3 grid gap-1 text-sm">
              {variance.topWasteItems.slice(0, 5).map((item) => (
                <li key={item.itemId}>
                  {item.name} · {item.wasteUnits} wasted · {cents(item.wasteCostCents)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">No waste logged in this period.</p>
          )}
        </section>
      ) : null}

      <section className="print-hidden min-w-0 overflow-hidden rounded-3xl border border-line bg-white p-4">
        <div className="mb-3 flex flex-wrap gap-2">
          {DAY_FILTERS.map((day) => (
            <Button
              key={day.value}
              variant={dayOfWeek === day.value ? "primary" : "secondary"}
              onClick={() => void applyFilters({ dayOfWeek: day.value })}
            >
              {day.label}
            </Button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => window.print()}>
            Print Kitchen Sheet
          </Button>
          <Link
            href="/templates/bin-chart"
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep"
          >
            Blank printable bin chart
          </Link>
          <Button
            variant="secondary"
            onClick={() => {
              const params = new URLSearchParams({
                dayOfWeek,
                lookbackDays,
                safetyBufferPct,
                period,
                export: "csv",
              });
              void fetch(`/api/pos/bin-charts?${params.toString()}`)
                .then((response) => response.text())
                .then((csv) => downloadCsv("blossom-bin-charts.csv", csv));
            }}
          >
            Export CSV
          </Button>
        </div>
        {chart ? (
          <>
            <p className="mb-3 text-sm text-muted">
              {weekdayName(chart.dayOfWeek)} · {chart.activeDayCount} active days · peak {chart.peakHourLabel} · daily
              build-to {chart.dailyBuildToTotal}
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart.series}>
                  <CartesianGrid stroke="#d5e4f6" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" angle={-35} textAnchor="end" height={60} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="recommendedPar" name="Recommended bin / par" fill="#1a6fe0" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">No chart yet. Ring completed sales to build hourly pars.</p>
        )}
      </section>

      {chart ? (
        <section id="bin-kitchen-sheet" className="min-w-0 overflow-hidden rounded-3xl border border-line bg-white p-4">
          <h3 className="font-display text-2xl text-pine-deep">Kitchen Prep Bin Table</h3>
          <p className="mt-1 text-sm text-muted">
            Recommended build-to by item and hour. Peak hours are highlighted.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full border-collapse text-left text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 bg-white px-2 py-2">Item</th>
                  {chart.hours.map((hour) => (
                    <th
                      key={hour}
                      className={`px-2 py-2 text-center ${chart.peakHour === hour ? "bg-[#e7f1ff] text-pine-deep" : ""}`}
                    >
                      {hourLabel(hour)}
                    </th>
                  ))}
                  <th className="px-2 py-2 text-center">Daily</th>
                </tr>
              </thead>
              <tbody>
                {chart.items.map((item) => (
                  <tr key={item.itemId} className="border-t border-line">
                    <td className="sticky left-0 bg-white px-2 py-2 font-medium">{item.name}</td>
                    {item.hours.map((cell) => (
                      <td
                        key={cell.hour}
                        className={`px-2 py-2 text-center ${cell.peak || chart.peakHour === cell.hour ? "bg-[#e7f1ff] font-semibold text-pine-deep" : ""}`}
                      >
                        {cell.recommendedPar}
                      </td>
                    ))}
                    <td className="px-2 py-2 text-center font-medium">{item.dailyBuildTo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="print-hidden min-w-0 rounded-3xl border border-line bg-white p-4">
        <h3 className="font-display text-2xl text-pine-deep">Log Prep & Waste</h3>
        <p className="mt-1 text-sm text-muted">
          Record what the kitchen actually built and what was thrown away. Recommended par is calculated from sales.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Field label="Item">
            <select className={inputClass} value={itemId} onChange={(event) => setItemId(event.target.value)}>
              {data.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date">
            <input className={inputClass} type="date" value={logDate} onChange={(event) => setLogDate(event.target.value)} />
          </Field>
          <Field label="Hour">
            <select className={inputClass} value={hourOfDay} onChange={(event) => setHourOfDay(event.target.value)}>
              {hourOptions.map((hour) => (
                <option key={hour} value={hour}>
                  {hourLabel(hour)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Prepped qty">
            <input className={inputClass} inputMode="numeric" value={preppedQty} onChange={(event) => setPreppedQty(event.target.value)} placeholder="0" />
            <p className="text-xs text-muted">Recommended {hourLabel(Number(hourOfDay))} par: {livePar}</p>
          </Field>
          <Field label="Waste qty">
            <input className={inputClass} inputMode="numeric" value={wasteQty} onChange={(event) => setWasteQty(event.target.value)} placeholder="0" />
          </Field>
          <Field label="Notes">
            <input className={inputClass} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional" />
          </Field>
        </div>
        <div className="mt-3">
          {overBy > 0 ? (
            <Badge tone={overTone}>
              Recommended {hourLabel(Number(hourOfDay))} par: {livePar} · +{overBy} over par
            </Badge>
          ) : (
            <Badge tone="good">Recommended {hourLabel(Number(hourOfDay))} par: {livePar}</Badge>
          )}
        </div>
        <div className="mt-4">
          <Button onClick={() => void submitLog()} disabled={busy !== "" || !itemId || data.items.length === 0}>
            {busy === "log" ? "Saving…" : "Save prep & waste"}
          </Button>
        </div>
        <ul className="mt-4 grid gap-2">
          {data.logs.map((log) => {
            const delta = overPrepVariance(log.preppedQty, log.recommendedPar);
            return (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm">
                <span>
                  {log.logDate} · {hourLabel(log.hourOfDay)} · {log.itemName} · prepped {log.preppedQty} · waste {log.wasteQty} ·
                  par {log.recommendedPar}
                  {delta > 0 ? ` · +${delta} over par` : ""}
                </span>
                <Button variant="ghost" onClick={() => void removeLog(log.id)}>
                  Delete
                </Button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-pine-deep">{value}</p>
      {hint ? <p className="mt-1 text-sm text-muted">{hint}</p> : null}
    </section>
  );
}
