"use client";

import type { PayFrequency } from "@/lib/types";
import { asPayFrequency } from "@/lib/pay-schedule";
import { Field, inputClass } from "@/components/ui";

const HELP: Record<PayFrequency, string> = {
  weekly: "Pay periods run Monday through Sunday. Payday is the following Friday.",
  biweekly: "Pay periods cover two weeks, Monday through Sunday. Payday is the Friday after the period closes.",
  semimonthly: "Two pay periods a month: the 1st through the 15th, and the 16th through the last day of the month.",
  monthly: "One pay period a month, from the 1st through the last day of the month.",
};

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
        onChange={(event) => onChange(asPayFrequency(event.target.value))}
      >
        <option value="weekly">Weekly</option>
        <option value="biweekly">Biweekly (every two weeks)</option>
        <option value="semimonthly">Semimonthly (1st-15th and 16th-end of month)</option>
        <option value="monthly">Monthly</option>
      </select>
      <span className="text-xs leading-5 text-muted">{HELP[value] ?? HELP.biweekly}</span>
    </Field>
  );
}
