"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccess } from "@/components/AccessProvider";
import { api } from "@/lib/api";
import { evaluatePlanCapacity, type PlanCapacityResult } from "@/lib/plan-capacity";

const DISMISS_KEY = "blossom-plan-capacity-dismissed";

type BillingCapacitySnapshot = {
  employeeCount?: number;
  subscription?: {
    planTier?: string | null;
  };
};

export function PlanCapacityBanner() {
  const access = useAccess();
  const [capacity, setCapacity] = useState<PlanCapacityResult | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (access.role !== "admin") return;
    let isDismissed = false;
    try {
      isDismissed = window.sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      isDismissed = false;
    }
    setDismissed(isDismissed);

    api<BillingCapacitySnapshot>("/api/billing")
      .then((result) => {
        const evaluated = evaluatePlanCapacity(result.subscription?.planTier, result.employeeCount ?? 0);
        if (evaluated.shouldPrompt) {
          setCapacity(evaluated);
        }
      })
      .catch(() => undefined);
  }, [access.role]);

  if (access.role !== "admin" || !capacity) return null;
  if (dismissed && capacity.status !== "at_limit") return null;

  const isAtLimit = capacity.status === "at_limit";

  return (
    <section
      aria-label="Plan capacity notice"
      className={`mb-5 rounded-3xl border p-4 sm:p-5 ${
        isAtLimit
          ? "border-copper bg-[#fff7fb]"
          : "border-pine/40 bg-[#f4f8ff]"
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">
            {isAtLimit ? "Plan limit reached" : "Growing team"}
          </p>
          <h2 className="mt-1 font-display text-2xl text-pine-deep">{capacity.headline}</h2>
          <p className="mt-1 text-sm leading-6 text-muted">{capacity.detail}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link
            href={capacity.nextPlan ? `/billing?plan=${capacity.nextPlan.tier}` : "/billing"}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-pine px-5 text-sm font-semibold text-white"
          >
            {capacity.nextPlan ? `Upgrade to ${capacity.nextPlan.name}` : "Manage plan"}
          </Link>
          {!isAtLimit ? (
            <button
              type="button"
              onClick={() => {
                try {
                  window.sessionStorage.setItem(DISMISS_KEY, "1");
                } catch {
                  /* ignore */
                }
                setDismissed(true);
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep"
            >
              Dismiss
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
