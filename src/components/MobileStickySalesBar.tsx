"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MessageCircleHeart } from "lucide-react";
import { OPEN_FEEDBACK_EVENT } from "@/components/FeedbackBox";

const DISMISS_KEY = "blossom-mobile-sales-bar-dismissed";
export const SALES_BAR_EVENT = "blossom:sales-bar-changed";

/** Mobile-only sticky sales bar for public marketing pages. Appears after scrolling past the hero. Dismissible for the browser session. */
export function MobileStickySalesBar() {
  const [visible, setVisible] = useState(true);
  // Keep the first screen clear: the bar slides in only after the visitor scrolls past the hero,
  // so it never covers the hero buttons on a phone.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "1") setVisible(false);
    } catch {
      /* storage unavailable */
    }
    const onScroll = () => setScrolled(window.scrollY > 420);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const shown = visible && scrolled;
  useEffect(() => {
    window.dispatchEvent(new Event(SALES_BAR_EVENT));
  }, [shown]);
  if (!shown) return null;
  return (
    <div
      data-mobile-sales-bar
      role="region"
      aria-label="Get started with Blossom Payroll"
      className="print-hidden fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-2.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-8px_24px_rgba(16,35,63,0.08)] backdrop-blur sm:hidden"
    >
      <div className="flex items-center gap-1.5">
        <a
          href="tel:4329945563"
          className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full border border-pine px-2 text-sm font-semibold text-pine-deep"
        >
          Call 432-994-5563
        </a>
        <Link
          href="/signup"
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-pine px-3 text-sm font-semibold text-white"
        >
          Start
        </Link>
        <button
          type="button"
          aria-label="Open the review and suggestion box"
          onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT))}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-pine-deep hover:bg-paper"
        >
          <MessageCircleHeart size={18} aria-hidden="true" />
        </button>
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
            window.dispatchEvent(new Event(SALES_BAR_EVENT));
          }}
          className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-xl text-muted hover:bg-paper"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}
