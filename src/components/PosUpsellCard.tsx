"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAccess } from "@/components/AccessProvider";
import { isPosUpsellIndustry } from "@/lib/pos-upsell";

const DISMISS_KEY = "blossom-pos-upsell-dismissed";

type BillingSnapshot = {
  companyIndustry?: string;
  posAddon?: { active?: boolean };
};

export function PosUpsellCard() {
  const access = useAccess();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (access.role !== "admin") return;
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      /* sessionStorage can be blocked; still show the card. */
    }
    api<BillingSnapshot>("/api/billing")
      .then((result) => {
        if (!result.posAddon?.active && isPosUpsellIndustry(result.companyIndustry)) {
          setVisible(true);
        }
      })
      .catch(() => undefined);
  }, [access.role]);

  if (access.role !== "admin" || !visible) return null;

  return (
    <section className="mb-5 rounded-3xl border border-pine bg-white p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">POS add-on · $100/mo</p>
          <h2 className="mt-1 font-display text-2xl text-pine-deep">Add Blossom POS to your payroll workspace</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Built for restaurants, cafes, retail shops, salons, and storefronts: ring up sales, track tips, watch live
            P&amp;L, and manage inventory in the same workspace as your payroll for a flat $100/mo.
          </p>
        </div>
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line px-4 text-sm text-pine-deep"
          onClick={() => {
            try {
              window.sessionStorage.setItem(DISMISS_KEY, "1");
            } catch {
              /* ignore */
            }
            setVisible(false);
          }}
        >
          Dismiss
        </button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <Link
          href="/billing?bundle=pos"
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-pine px-4 text-sm font-medium text-white"
        >
          Add Blossom POS ($100/mo)
        </Link>
        <Link
          href="/pos"
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-4 text-sm font-medium text-pine-deep"
        >
          Explore POS features
        </Link>
      </div>
    </section>
  );
}
