"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, inputClass } from "@/components/ui";

type OrderType = "counter" | "dine_in" | "takeout" | "drive_thru";

type KitchenTicket = {
  saleId: number;
  receiptNumber: string;
  orderType: OrderType;
  elapsedMinutes: number;
  urgency: "green" | "amber" | "red";
  notes: string;
  items: Array<{ name: string; qty: number }>;
};

type ZReport = {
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
  byOrderType: Array<{ orderType: OrderType; count: number; netSalesCents: number }>;
  labor: {
    timesheetCostCents: number;
    openClockCostCents: number;
    totalLaborCostCents: number;
    laborPercentOfNetSales: number | null;
    clockedInNow: number;
  };
};

function cents(value: number): string {
  return "$" + (value / 100).toFixed(2);
}

export function orderTypeLabel(orderType: OrderType): string {
  if (orderType === "dine_in") return "Dine-In";
  if (orderType === "takeout") return "Takeout";
  if (orderType === "drive_thru") return "Drive-Thru";
  return "Counter";
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** 80mm kitchen ticket (no prices) for thermal printers via the browser print dialog. */
export function printKitchenTicket(ticket: { receiptNumber: string; orderType: OrderType; items: Array<{ name: string; qty: number }>; notes?: string }, paperWidth = "80mm") {
  const popup = window.open("", "_blank", "width=420,height=640");
  if (!popup) return;
  const lines = ticket.items.map((item) => "<div class=\"line\">" + item.qty + " x " + escapeHtml(item.name) + "</div>").join("");
  popup.document.write(
    "<!doctype html><html><head><meta charset=\"utf-8\" /><title>Kitchen " + escapeHtml(ticket.receiptNumber) + "</title><style>" +
      "@page { size: " + (paperWidth === "58mm" ? "58mm" : "80mm") + " auto; margin: 0; }" +
      "body { font-family: 'Courier New', monospace; width: " + (paperWidth === "58mm" ? "52mm" : "72mm") + "; margin: 0 auto; padding: 4px; color: #000; }" +
      "h1 { font-size: 18px; text-align: center; margin: 4px 0; } .type { font-size: 20px; font-weight: 700; text-align: center; border: 2px solid #000; padding: 4px; margin: 6px 0; }" +
      ".line { font-size: 16px; font-weight: 700; margin: 4px 0; } hr { border: none; border-top: 1px dashed #000; }</style></head><body>" +
      "<h1>KITCHEN TICKET</h1><div class=\"type\">" + escapeHtml(orderTypeLabel(ticket.orderType)) + "</div>" +
      "<div>Order " + escapeHtml(ticket.receiptNumber) + "</div><hr />" + lines +
      (ticket.notes ? "<hr /><div>Note: " + escapeHtml(ticket.notes) + "</div>" : "") +
      "<script>window.onload=function(){window.print();}<\/script></body></html>",
  );
  popup.document.close();
}

const urgencyClass: Record<KitchenTicket["urgency"], string> = {
  green: "border-emerald-300 bg-emerald-50",
  amber: "border-amber-300 bg-amber-50",
  red: "border-red-400 bg-red-50",
};

export function KitchenDisplay({ paperWidth }: { paperWidth: string }) {
  const [tickets, setTickets] = useState<KitchenTicket[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await api<{ tickets: KitchenTicket[] }>("/api/pos/kitchen");
      setTickets(result.tickets);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the kitchen queue.");
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function bump(saleId: number) {
    setBusy(saleId);
    try {
      const result = await api<{ tickets: KitchenTicket[] }>("/api/pos/kitchen", {
        method: "POST",
        body: JSON.stringify({ saleId, action: "bump" }),
      });
      setTickets(result.tickets);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not bump that order.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-3xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl text-pine-deep">Kitchen Display</h2>
        <Button variant="secondary" onClick={() => void load()}>Refresh</Button>
      </div>
      <p className="mt-1 text-sm text-muted">
        Open paid orders from today, oldest first. Timers turn amber at 5 minutes and red at 10 minutes. Tap Bump / Ready when the order leaves the kitchen.
      </p>
      {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
      {tickets.length === 0 ? <p className="mt-4 text-sm text-muted">No open kitchen orders.</p> : null}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tickets.map((ticket) => (
          <article key={ticket.saleId} className={"rounded-2xl border p-3 " + urgencyClass[ticket.urgency]} data-urgency={ticket.urgency}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium text-ink">{ticket.receiptNumber}</p>
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium">{orderTypeLabel(ticket.orderType)}</span>
            </div>
            <p className="text-xs text-muted">{ticket.elapsedMinutes} min waiting</p>
            <ul className="mt-2 grid gap-1 text-sm">
              {ticket.items.map((item, index) => (
                <li key={index}>{item.qty} x {item.name}</li>
              ))}
            </ul>
            {ticket.notes ? <p className="mt-2 text-xs text-muted">Note: {ticket.notes}</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => void bump(ticket.saleId)} disabled={busy === ticket.saleId}>
                {busy === ticket.saleId ? "Bumping..." : "Bump / Ready"}
              </Button>
              <Button variant="secondary" onClick={() => printKitchenTicket(ticket, paperWidth)}>Print ticket</Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function ZReportPanel() {
  const [report, setReport] = useState<ZReport | null>(null);
  const [date, setDate] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async (day: string) => {
    try {
      const result = await api<{ report: ZReport }>("/api/pos/z-report" + (day ? "?date=" + day : ""));
      setReport(result.report);
      if (!day) setDate(result.report.date);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the Z-Report.");
    }
  }, []);

  useEffect(() => {
    void load("");
  }, [load]);

  const rows: Array<[string, string]> = report
    ? [
        ["Orders", String(report.orderCount)],
        ["Gross sales", cents(report.grossSalesCents)],
        ["Discounts", "-" + cents(report.discountCents)],
        ["Net sales", cents(report.netSalesCents)],
        ["Sales tax", cents(report.taxCents)],
        ["Tips", cents(report.tipsCents)],
        ["Total collected", cents(report.totalCollectedCents)],
        ["Cash (" + report.cashCount + ")", cents(report.cashSalesCents)],
        ["Card (" + report.cardCount + ")", cents(report.cardSalesCents)],
        ["Refunds (" + report.refundedCount + ")", cents(report.refundedCents)],
        ["Voided orders", String(report.voidedCount)],
        ["Labor cost (timesheets + still clocked in)", cents(report.labor.totalLaborCostCents)],
        ["Labor % of net sales", report.labor.laborPercentOfNetSales == null ? "n/a" : report.labor.laborPercentOfNetSales.toFixed(1) + "%"],
      ]
    : [];

  return (
    <section className="rounded-3xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl text-pine-deep">End-of-Day Z-Report</h2>
          <p className="mt-1 text-sm text-muted">Sales, tax, cash vs. card, tips, and live labor cost compared with net sales.</p>
        </div>
        <label className="text-sm">
          <span className="mr-2">Business day</span>
          <input
            type="date"
            className={inputClass}
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              if (event.target.value) void load(event.target.value);
            }}
          />
        </label>
      </div>
      {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
      {report ? (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-paper p-3"><p className="text-xs text-muted">Net sales</p><p className="font-display text-2xl text-pine-deep">{cents(report.netSalesCents)}</p></div>
            <div className="rounded-2xl bg-paper p-3"><p className="text-xs text-muted">Orders</p><p className="font-display text-2xl text-pine-deep">{report.orderCount}</p></div>
            <div className="rounded-2xl bg-paper p-3"><p className="text-xs text-muted">Labor cost %</p><p className="font-display text-2xl text-pine-deep">{report.labor.laborPercentOfNetSales == null ? "n/a" : report.labor.laborPercentOfNetSales.toFixed(1) + "%"}</p></div>
          </div>
          <dl className="mt-4 grid gap-1 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-line py-1"><dt>{label}</dt><dd className="font-medium">{value}</dd></div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted">
            By order type: {report.byOrderType.map((row) => orderTypeLabel(row.orderType) + " " + row.count).join(" · ")}. Labor cost uses hourly pay rates times recorded timesheet hours plus time for employees still clocked in. It is an estimate, not a payroll run.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void load(date)}>Refresh</Button>
            <a className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm" href={"/api/pos/z-report?format=html&paper=80mm&date=" + report.date} target="_blank" rel="noreferrer">Print 80mm Z-Report</a>
            <a className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm" href={"/api/pos/z-report?format=html&paper=letter&date=" + report.date} target="_blank" rel="noreferrer">Print letter Z-Report</a>
          </div>
        </>
      ) : null}
    </section>
  );
}

export function StaffPinClock({ canManage, employees }: { canManage: boolean; employees: Array<{ id: number; name: string }> }) {
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [newPin, setNewPin] = useState("");
  const [busy, setBusy] = useState(false);

  async function clock() {
    setBusy(true);
    try {
      const result = await api<{ name: string; punchType: string }>("/api/pos/clock", {
        method: "POST",
        body: JSON.stringify({ pin, action: "toggle" }),
      });
      setMessage(result.name + (result.punchType === "clock_in" ? " clocked in." : " clocked out."));
      setPin("");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not record that clock punch.");
    } finally {
      setBusy(false);
    }
  }

  async function savePin() {
    setBusy(true);
    try {
      await api("/api/pos/clock", { method: "PUT", body: JSON.stringify({ employeeId: Number(employeeId), pin: newPin }) });
      setMessage(newPin ? "Clock PIN saved." : "Clock PIN cleared.");
      setNewPin("");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save that PIN.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-line bg-white p-5">
      <h2 className="font-display text-2xl text-pine-deep">Staff PIN Clock</h2>
      <p className="mt-1 text-sm text-muted">Staff enter their 4 to 6 digit clock PIN at the register to clock in or out. Terminated employees are rejected.</p>
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void clock();
        }}
      >
        <input
          className={inputClass + " max-w-[180px]"}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
          placeholder="Clock PIN"
          aria-label="Staff clock PIN"
        />
        <Button type="submit" disabled={busy || pin.length < 4}>Clock In / Out</Button>
      </form>
      {canManage ? (
        <div className="mt-4 grid gap-2 rounded-2xl bg-paper p-3">
          <p className="text-sm font-medium text-pine-deep">Set a staff clock PIN</p>
          <div className="flex flex-wrap gap-2">
            <select className={inputClass + " max-w-[220px]"} value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} aria-label="Employee for clock PIN">
              <option value="">Choose employee</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>{employee.name}</option>
              ))}
            </select>
            <input
              className={inputClass + " max-w-[160px]"}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={newPin}
              onChange={(event) => setNewPin(event.target.value.replace(/\D/g, ""))}
              placeholder="New PIN (blank clears)"
              aria-label="New clock PIN"
            />
            <Button variant="secondary" disabled={busy || !employeeId} onClick={() => void savePin()}>Save PIN</Button>
          </div>
        </div>
      ) : null}
      {message ? <p className="mt-3 text-sm text-pine-deep" role="status">{message}</p> : null}
    </section>
  );
}
