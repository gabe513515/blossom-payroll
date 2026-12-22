"use client";

import type { PayFrequency } from "@/lib/types";
import { Field, inputClass } from "@/components/ui";

export function PayScheduleSelect({
  value,
  onChange,
  required = true,
}: {
  value: PayFrequency;
  onChange: (value: PayFrequency) => void;
  required?: boolean;
}) {
  return (
    <Field label="Payroll schedule">
      <select
        className={inputClass}
        value={value}
        required={required}
        onChange={(event) => onChange(event.target.value === "weekly" ? "weekly" : "biweekly")}
      >
        <option value="weekly">Weekly</option>
        <option value="biweekly">Biweekly</option>
      </select>
      <span className="text-xs leading-5 text-muted">
        {value === "weekly"
          ? "Pay periods run Monday through Sunday. Payday is the following Friday."
          : "Pay periods cover two weeks, Monday through Sunday. Payday is the Friday after the period closes."}
      </span>
    </Field>
  );
}
