"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type {
  EmployerOnboardingChecklist as ChecklistData,
  FirstPayrollSetupChecklist,
} from "@/lib/employer-onboarding";

const DISMISS_KEY = "blossom-employer-onboarding-dismissed";
const COLLAPSE_KEY = "blossom-first-payroll-setup-collapsed";

type Step = { key: string; title: string; description: string; href: string; cta: string; done: boolean };

export function EmployerOnboardingChecklist({
  checklist,
  setup,
}: {
  checklist: ChecklistData | null | undefined;
  setup?: FirstPayrollSetupChecklist | null;
}) {
  const [dismissed, setDismissed] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(DISMISS_KEY) === "1") setDismissed(true);
      if (window.localStorage.getItem(COLLAPSE_KEY) === "1") setCollapsed(true);
    } catch {
      /* ignore */
    }
  }, []);

  const guided = Boolean(setup);
  const steps: Step[] = setup ? setup.steps : checklist?.steps ?? [];
  const completed = setup ? setup.completed : checklist?.completed ?? 0;
  const total = setup ? setup.total : checklist?.total ?? 0;
  const allComplete = setup ? setup.allComplete : Boolean(checklist?.allComplete);

  if (steps.length === 0 || dismissed) return null;
  if (!guided && allComplete) return null;

  const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
  const next = steps.find((step) => !step.done) ?? null;

  function toggleCollapsed() {
    setCollapsed((value) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !value;
    });
  }

  return (
    <section
      aria-label={guided ? "First payroll setup checklist" : "Employer onboarding checklist"}
      className="mb-5 rounded-3xl border border-blue-100 bg-white p-4 shadow-sm sm:rounded-[2rem] sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">First payroll setup</p>
          <h2 className="mt-1 font-display text-xl text-pine-deep sm:text-2xl">
            {allComplete ? "You're ready for payroll" : "Finish setting up payroll"}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {completed} of {total} steps complete ({pct}%).
            {next ? " Next: " + next.title.replace(/^\d+\.\s*/, "") + "." : " Every setup step is done."}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            aria-expanded={!collapsed}
            className="inline-flex min-h-10 items-center justify-center rounded-full border border-line px-4 text-xs font-medium text-pine-deep hover:bg-paper"
            onClick={toggleCollapsed}
          >
            {collapsed ? "Show steps" : "Collapse"}
          </button>
          <button
            type="button"
            className="inline-flex min-h-10 items-center justify-center rounded-full border border-line px-4 text-xs font-medium text-pine-deep hover:bg-paper"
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
      </div>

      <div
        className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#e8f0fe]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Setup completion"
      >
        <div className="h-full rounded-full bg-pine transition-all" style={{ width: pct + "%" }} />
      </div>

      {collapsed && next ? (
        <Link
          href={next.href}
          className="mt-3 inline-flex min-h-10 items-center justify-center rounded-full bg-pine px-4 text-xs font-semibold text-white"
        >
          Continue: {next.cta}
        </Link>
      ) : null}

      {!collapsed ? (
        <ol className="mt-4 grid gap-2.5">
          {steps.map((step, index) => (
            <li
              key={step.key}
              className="flex flex-col gap-2 rounded-2xl border border-line/80 bg-[#f8fbff] px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4"
            >
              <div className="flex min-w-0 items-start gap-3">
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
                  className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full bg-pine px-4 text-xs font-semibold text-white hover:opacity-95 sm:ml-3"
                >
                  {step.cta}
                </Link>
              ) : (
                <span className="shrink-0 text-xs font-semibold text-pine">Done</span>
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
