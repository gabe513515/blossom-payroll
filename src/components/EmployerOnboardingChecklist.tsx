"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { EmployerOnboardingChecklist as ChecklistData } from "@/lib/employer-onboarding";

const DISMISS_KEY = "blossom-employer-onboarding-dismissed";

export function EmployerOnboardingChecklist({
  checklist,
}: {
  checklist: ChecklistData | null | undefined;
}) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(DISMISS_KEY) === "1") setDismissed(true);
    } catch {
      /* ignore */
    }
  }, []);

  if (!checklist || checklist.allComplete || dismissed) return null;

  const pct = Math.round((checklist.completed / checklist.total) * 100);

  return (
    <section
      aria-label="Employer onboarding checklist"
      className="mb-5 rounded-[2rem] border border-line bg-white p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">First payroll checklist</p>
          <h2 className="mt-1 font-display text-2xl text-pine-deep">Finish setting up payroll</h2>
          <p className="mt-1 text-sm text-muted">
            {checklist.completed} of {checklist.total} complete. Finish these steps before your first payroll run.
          </p>
        </div>
        <button
          type="button"
          className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full border border-line px-4 text-xs font-medium text-pine-deep hover:bg-paper"
          onClick={() => {
            try {
              window.localStorage.setItem(DISMISS_KEY, "1");
            } catch {
              /* ignore */
            }
            setDismissed(true);
          }}
        >
          Dismiss
        </button>
      </div>

      <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-paper" aria-hidden="true">
        <div
          className="h-full rounded-full bg-pine transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>

      <ol className="mt-4 grid gap-2.5">
        {checklist.steps.map((step, index) => (
          <li
            key={step.key}
            className="flex flex-col gap-2 rounded-2xl border border-line/80 bg-paper/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <span
                className={
                  step.done
                    ? "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-pine text-xs font-bold text-white"
                    : "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-white text-xs font-semibold text-pine-deep"
                }
                aria-hidden="true"
              >
                {step.done ? "✓" : index + 1}
              </span>
              <div className="min-w-0">
                <p className={step.done ? "text-sm font-medium text-muted line-through" : "text-sm font-semibold text-pine-deep"}>
                  {step.title}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-muted">{step.description}</p>
              </div>
            </div>
            {!step.done ? (
              <Link
                href={step.href}
                className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full bg-pine px-4 text-xs font-semibold text-white hover:opacity-95"
              >
                {step.cta}
              </Link>
            ) : (
              <span className="shrink-0 text-xs font-semibold text-pine">Done</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
