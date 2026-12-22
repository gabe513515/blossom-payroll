"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAccess } from "@/components/AccessProvider";

const DISMISS_KEY = "blossom-pos-upsell-dismissed";

type BillingSnapshot = {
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
        if (!result.posAddon?.active) setVisible(true);
      })
      .catch(() => undefined);
  }, [access.role]);

  if (access.role !== "admin" || !visible) return null;

  return (
    <section className="mb-5 rounded-3xl border border-pine bg-white p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Profit add-on</p>
          <h2 className="mt-1 font-display text-2xl text-pine-deep">Stop throwing profit in the trash</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Unlock Blossom POS, Live P&amp;L, and Food Waste Bin Charts (+$100/mo). Instant P&amp;L, Daily Restock, and
            bin charts pay for themselves by cutting over-prepping.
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
      <div className="mt-4">
        <Link
          href="/billing?bundle=pos"
          className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-pine px-4 text-sm font-medium text-white sm:w-auto"
        >
          Add Blossom POS
        </Link>
      </div>
    </section>
  );
}
