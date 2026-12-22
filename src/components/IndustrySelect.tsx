"use client";

import { INDUSTRIES, type IndustryId } from "@/lib/industries";
import { Field, FieldError, controlClass } from "@/components/ui";

export function IndustrySelect({
  value,
  onChange,
  required = true,
  invalid = false,
  error,
}: {
  value: IndustryId | "";
  onChange: (value: IndustryId | "") => void;
  required?: boolean;
  invalid?: boolean;
  error?: string;
}) {
  const selected = INDUSTRIES.find((industry) => industry.id === value);
  return (
    <Field label="Industry">
      <select
        className={controlClass(invalid)}
        value={value}
        required={required}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value as IndustryId | "")}
      >
        <option value="">Choose the type of company</option>
        {INDUSTRIES.map((industry) => (
          <option key={industry.id} value={industry.id}>
            {industry.label}
          </option>
        ))}
      </select>
      {selected ? <span className="text-xs leading-5 text-muted">{selected.summary}</span> : null}
      <FieldError message={error} />
    </Field>
  );
}
