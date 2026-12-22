"use client";

import { useMemo, useState } from "react";
import { formatPlanPrice } from "@/lib/plans";
import { parseBillInput, planPosTotals } from "@/lib/pos-public";

export function PosBillCalculator() {
  const [posBill, setPosBill] = useState("");
  const [payrollBill, setPayrollBill] = useState("");
  const currentPos = parseBillInput(posBill);
  const currentPayroll = parseBillInput(payrollBill);
  const currentTotal =
    currentPos != null && currentPayroll != null ? currentPos + currentPayroll : null;
  const totals = useMemo(() => planPosTotals(), []);

  return (
    <div className="mt-4 grid gap-3 rounded-3xl border border-line bg-white p-5">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm" htmlFor="current-pos-bill">
          Current monthly POS bill
          <input
            id="current-pos-bill"
            name="current-pos-bill"
            inputMode="decimal"
            autoComplete="off"
            className="mt-1 min-h-11 w-full rounded-2xl border border-line px-3"
            value={posBill}
            onChange={(event) => setPosBill(event.target.value)}
          />
        </label>
        <label className="text-sm" htmlFor="current-payroll-bill">
          Current monthly payroll bill
          <input
            id="current-payroll-bill"
            name="current-payroll-bill"
            inputMode="decimal"
            autoComplete="off"
            className="mt-1 min-h-11 w-full rounded-2xl border border-line px-3"
            value={payrollBill}
            onChange={(event) => setPayrollBill(event.target.value)}
          />
        </label>
      </div>
      <p className="text-sm leading-6 text-muted">
        Enter the monthly amounts you pay today. Blossom totals below use the published payroll plan prices plus the $100 POS add-on.
      </p>
      {currentTotal != null ? (
        <p className="text-sm">
          Combined amount you entered: {formatPlanPrice(currentTotal)} / month
          {currentPos != null && currentPayroll != null
            ? ` (${formatPlanPrice(currentPayroll)} payroll + ${formatPlanPrice(currentPos)} POS)`
            : ""}
          .
        </p>
      ) : (
        <p className="text-sm text-muted">Enter both bills to compare them with each Blossom payroll plan plus POS.</p>
      )}
      <ul className="grid gap-2">
        {totals.map((row) => {
          const difference = currentTotal != null ? currentTotal - row.total : null;
          return (
            <li key={row.tier} className="rounded-2xl bg-paper px-4 py-3 text-sm">
              <p className="font-medium text-pine-deep">
                {row.name} {row.payrollLabel} + POS $100 = {row.totalLabel} / month
              </p>
              {difference != null ? (
                <p className="mt-1 text-muted">
                  Difference versus the amounts you entered: {formatPlanPrice(Math.abs(difference))}{" "}
                  {difference > 0 ? "lower" : difference < 0 ? "higher" : "the same"} with this Blossom combination.
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
