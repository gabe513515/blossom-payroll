"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, ErrorBanner } from "@/components/ui";
import { api } from "@/lib/api";

type DeadlineItem = {
  key: string;
  category: "eftps" | "form_941" | "form_940" | "w2_1099" | "state_deposit";
  title: string;
  dueDate: string;
  daysUntil: number;
  authority: string;
  description: string;
  actionHint: string;
  reminderSent?: boolean;
};

type TaxCalendarResponse = {
  today: string;
  taxState: string;
  depositSchedule: string;
  resendConfigured: boolean;
  deadlines: DeadlineItem[];
};

const CATEGORY_LABELS: Record<string, string> = {
  all: "All Deadlines",
  eftps: "IRS EFTPS",
  form_941: "Form 941",
  form_940: "Form 940",
  w2_1099: "W-2 / 1099-NEC",
  state_deposit: "State Deposits",
};

export function TaxCalendarPanel() {
  const [data, setData] = useState<TaxCalendarResponse | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api<TaxCalendarResponse>("/api/payroll/tax-calendar");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tax deadline calendar.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendUpcomingReminders() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{
        resendConfigured: boolean;
        due: number;
        sent: number;
        skippedAlreadySent: number;
        skippedNotConfigured: number;
      }>("/api/payroll/tax-calendar", {
        method: "POST",
        body: JSON.stringify({ leadDays: 3 }),
      });
      if (!res.resendConfigured) {
        setMessage("Email reminders skipped quietly because Resend is not configured yet.");
      } else if (res.sent > 0) {
        setMessage(`Sent ${res.sent} upcoming tax deadline reminder email${res.sent === 1 ? "" : "s"} to the company owner.`);
      } else if (res.skippedAlreadySent > 0) {
        setMessage("All tax deadlines due within 3 days have already been emailed (no duplicates sent).");
      } else {
        setMessage("No tax deadlines are due within the next 3 days.");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reminders.");
    } finally {
      setBusy(false);
    }
  }

  const visible = (data?.deadlines ?? []).filter((d) => filter === "all" || d.category === filter).slice(0, 16);

  return (
    <section id="tax-calendar" className="rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-pine">Compliance Calendar</p>
          <h2 className="mt-0.5 font-display text-xl text-pine-deep sm:text-2xl">
            Tax Deadline Calendar &amp; Reminders
          </h2>
          <p className="mt-1 text-sm text-muted">
            Upcoming IRS EFTPS deposits, quarterly Form 941, annual Form 940, W-2/1099-NEC filings, and {data?.taxState || "state"} deposit reminders. Automatic owner emails trigger 3 days before each deadline.
          </p>
        </div>
        <Button onClick={() => void sendUpcomingReminders()} disabled={busy}>
          {busy ? "Checking..." : "Send upcoming reminders"}
        </Button>
      </div>

      <ErrorBanner message={error} />
      {message ? (
        <div className="mt-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          {message}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-1.5">
        {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              filter === key
                ? "bg-pine text-white"
                : "border border-line bg-paper text-pine-deep hover:bg-blue-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-2.5">
        {visible.length === 0 ? (
          <p className="rounded-2xl bg-paper p-4 text-sm text-muted">No upcoming deadlines in this category.</p>
        ) : (
          visible.map((item) => {
            const urgent = item.daysUntil >= 0 && item.daysUntil <= 3;
            const past = item.daysUntil < 0;
            return (
              <div
                key={item.key}
                className="flex flex-col gap-2 rounded-2xl border border-line/80 bg-paper p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-pine">
                      {item.authority}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        past
                          ? "bg-red-100 text-red-800"
                          : urgent
                            ? "bg-amber-100 text-amber-900"
                            : "bg-blue-100 text-blue-900"
                      }`}
                    >
                      {past
                        ? `${Math.abs(item.daysUntil)}d overdue`
                        : item.daysUntil === 0
                          ? "Due today"
                          : `Due in ${item.daysUntil} day${item.daysUntil === 1 ? "" : "s"}`}
                    </span>
                    {item.reminderSent ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        Reminder sent
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm font-semibold text-pine-deep">{item.title}</p>
                  <p className="text-xs text-muted">{item.description}</p>
                  <p className="mt-0.5 text-xs text-pine">{item.actionHint}</p>
                </div>
                <div className="shrink-0 text-left sm:text-right">
                  <p className="text-xs uppercase tracking-wide text-muted">Due Date</p>
                  <p className="font-mono text-sm font-semibold text-pine-deep">{item.dueDate}</p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
