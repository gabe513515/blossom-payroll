"use client";

import type { BillingInterval } from "@/lib/billing-interval";

export function BillingIntervalToggle({
  value,
  onChange,
  id = "billing-interval",
}: {
  value: BillingInterval;
  onChange: (interval: BillingInterval) => void;
  id?: string;
}) {
  return (
    <div
      id={id}
      className="inline-flex max-w-full flex-wrap rounded-full border border-line bg-white p-1"
      role="group"
      aria-label="Billing interval"
    >
      <button
        type="button"
        className={`min-h-11 rounded-full px-4 text-sm font-medium ${
          value === "month" ? "bg-pine text-white" : "text-pine-deep"
        }`}
        aria-pressed={value === "month"}
        onClick={() => onChange("month")}
      >
        Monthly
      </button>
      <button
        type="button"
        className={`min-h-11 rounded-full px-4 text-sm font-medium ${
          value === "semimonthly" ? "bg-pine text-white" : "text-pine-deep"
        }`}
        aria-pressed={value === "semimonthly"}
        onClick={() => onChange("semimonthly")}
      >
        Semimonthly (every 2 weeks)
      </button>
      <button
        type="button"
        className={`min-h-11 rounded-full px-4 text-sm font-medium ${
          value === "year" ? "bg-pine text-white" : "text-pine-deep"
        }`}
        aria-pressed={value === "year"}
        onClick={() => onChange("year")}
      >
        Annual (Save 2 Months)
      </button>
    </div>
  );
}
