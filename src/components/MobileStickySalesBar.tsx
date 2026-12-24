"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const DISMISS_KEY = "blossom-mobile-sales-bar-dismissed";

/** Mobile-only sticky sales bar for public marketing pages. Dismissible for the browser session. */
export function MobileStickySalesBar() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "1") setVisible(false);
    } catch {
      /* storage unavailable */
    }
  }, []);
  if (!visible) return null;
  return (
    <div
      data-mobile-sales-bar
      role="region"
      aria-label="Get started with Blossom Payroll"
      className="print-hidden fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_24px_rgba(16,35,63,0.08)] backdrop-blur sm:hidden"
    >
      <div className="flex items-center gap-2">
        <a
          href="tel:4329945563"
          className="inline-flex min-h-12 flex-1 items-center justify-center whitespace-nowrap rounded-full border border-pine px-3 text-sm font-semibold text-pine-deep"
        >
          Call 432-994-5563
        </a>
        <Link
          href="/signup"
          className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full bg-pine px-3 text-sm font-semibold text-white"
        >
          Start
        </Link>
        <button
          type="button"
          aria-label="Hide the call and start bar"
          onClick={() => {
            setVisible(false);
            try {
              window.sessionStorage.setItem(DISMISS_KEY, "1");
            } catch {
              /* storage unavailable */
            }
          }}
          className="inline-flex h-12 w-11 shrink-0 items-center justify-center rounded-full text-xl text-muted hover:bg-paper"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}
