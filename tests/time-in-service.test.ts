import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { SERVICE_START, timeInService, todayInChicago } from "../src/components/TimeInService";

const span = (year: number, month: number, day: number) => timeInService(SERVICE_START, { year, month, day });

describe("Building Blossom Payroll counter", () => {
  it("starts on December 24, 2025", () => {
    assert.deepEqual(SERVICE_START, { year: 2025, month: 12, day: 24 });
    assert.deepEqual(span(2025, 12, 24), { years: 0, months: 0, days: 0 });
  });

  it("shows 1 year, 0 months, 0 days on December 24, 2026", () => {
    assert.deepEqual(span(2026, 12, 24), { years: 1, months: 0, days: 0 });
  });

  it("advances by one day across a normal day boundary", () => {
    assert.deepEqual(span(2026, 12, 25), { years: 1, months: 0, days: 1 });
    assert.deepEqual(span(2026, 1, 24), { years: 0, months: 1, days: 0 });
    assert.deepEqual(span(2026, 1, 25), { years: 0, months: 1, days: 1 });
  });

  it("rolls over months at month ends, including February and leap years", () => {
    // Day before the monthly anniversary borrows the length of the previous month.
    assert.deepEqual(span(2026, 1, 23), { years: 0, months: 0, days: 30 });
    assert.deepEqual(span(2026, 3, 23), { years: 0, months: 2, days: 27 }); // Feb 2026 has 28 days
    assert.deepEqual(span(2028, 3, 23), { years: 2, months: 2, days: 28 }); // Feb 2028 has 29 days
    assert.deepEqual(span(2026, 3, 1), { years: 0, months: 2, days: 5 });
  });

  it("rolls over the year boundary", () => {
    assert.deepEqual(span(2026, 12, 23), { years: 0, months: 11, days: 29 });
    assert.deepEqual(span(2027, 1, 1), { years: 1, months: 0, days: 8 });
    assert.deepEqual(span(2027, 12, 24), { years: 2, months: 0, days: 0 });
  });

  it("never shows negative values before the start date", () => {
    assert.deepEqual(span(2025, 12, 1), { years: 0, months: 0, days: 0 });
  });

  it("uses the Central Time calendar day, including around midnight and DST", () => {
    // 05:30 UTC on Dec 25 is still 11:30 PM CST on Dec 24.
    assert.deepEqual(todayInChicago(new Date("2026-12-25T05:30:00Z")), { year: 2026, month: 12, day: 24 });
    // 06:00 UTC on Dec 25 is midnight CST on Dec 25.
    assert.deepEqual(todayInChicago(new Date("2026-12-25T06:00:00Z")), { year: 2026, month: 12, day: 25 });
    // During daylight saving time Central is UTC-5, so midnight is 05:00 UTC.
    assert.deepEqual(todayInChicago(new Date("2027-07-02T04:59:00Z")), { year: 2027, month: 7, day: 1 });
    assert.deepEqual(todayInChicago(new Date("2027-07-02T05:00:00Z")), { year: 2027, month: 7, day: 2 });
    // New Year in Central Time.
    assert.deepEqual(todayInChicago(new Date("2027-01-01T05:59:00Z")), { year: 2026, month: 12, day: 31 });
    assert.deepEqual(todayInChicago(new Date("2027-01-01T06:00:00Z")), { year: 2027, month: 1, day: 1 });
  });

  it("is rendered dynamically and refreshed in the browser, not frozen at build time", () => {
    const page = readFileSync("src/app/about/page.tsx", "utf8");
    assert.match(page, /export const dynamic = "force-dynamic"/);
    const component = readFileSync("src/components/TimeInService.tsx", "utf8");
    assert.match(component, /"use client"/);
    assert.match(component, /setToday\(todayInChicago\(\)\)/);
  });
});
