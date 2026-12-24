"use client";

import { useEffect, useState } from "react";

// Start of the build: Gabriel has said he has been working on Blossom Payroll for about a year,
// and asked for the counter to start on December 24, 2025. The label says "in the works",
// not "serving customers", because the website itself first went live on December 21, 2026.
export const SERVICE_START = { year: 2025, month: 12, day: 24 };
export const SERVICE_START_LABEL = "December 2025";

type YMD = { year: number; month: number; day: number };

export function todayInChicago(now: Date = new Date()): YMD {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Calendar years, months, and days between the start date and today (inclusive of partial months). */
export function timeInService(start: YMD, today: YMD): { years: number; months: number; days: number } {
  let years = today.year - start.year;
  let months = today.month - start.month;
  let days = today.day - start.day;
  if (days < 0) {
    months -= 1;
    const prevMonth = today.month === 1 ? 12 : today.month - 1;
    const prevYear = today.month === 1 ? today.year - 1 : today.year;
    days += daysInMonth(prevYear, prevMonth);
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return { years: 0, months: 0, days: 0 };
  return { years, months, days };
}

export function TimeInService({ initialToday }: { initialToday: YMD }) {
  const [today, setToday] = useState<YMD>(initialToday);

  useEffect(() => {
    const update = () => setToday(todayInChicago());
    update();
    // Re-check every minute and whenever the tab becomes visible again, so a page left open
    // rolls over to the new day right after midnight Central Time (and on phones that pause timers).
    const timer = window.setInterval(update, 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") update();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", update);
    window.addEventListener("pageshow", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", update);
      window.removeEventListener("pageshow", update);
    };
  }, []);

  const span = timeInService(SERVICE_START, today);
  const items = [
    { label: span.years === 1 ? "Year" : "Years", value: span.years },
    { label: span.months === 1 ? "Month" : "Months", value: span.months },
    { label: span.days === 1 ? "Day" : "Days", value: span.days },
  ];

  return (
    <section id="time-in-service" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby="time-in-service-title">
      <div className="rounded-3xl border border-line bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-copper">Time in service</p>
            <h2 id="time-in-service-title" className="mt-1 font-display text-3xl text-pine-deep">
              Building Blossom Payroll
            </h2>
          </div>
          <p className="text-sm font-medium text-pine-deep">In the works since {SERVICE_START_LABEL} in Midland, Texas</p>
        </div>
        <dl className="mt-5 grid grid-cols-3 gap-3 sm:gap-4">
          {items.map((item) => (
            <div key={item.label} className="rounded-2xl bg-paper px-3 py-4 text-center sm:py-6">
              <dd className="font-display text-4xl text-pine-deep sm:text-5xl" suppressHydrationWarning>
                {item.value}
              </dd>
              <dt className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted sm:text-sm">{item.label}</dt>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs leading-5 text-muted">
          Counted from December 24, 2025, when work on Blossom Payroll began. The website went live on December 21, 2026. The count updates on its own and uses Central Time.
        </p>
      </div>
    </section>
  );
}
