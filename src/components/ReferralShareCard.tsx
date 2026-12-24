"use client";

import { useEffect, useState } from "react";
import { useAccess } from "@/components/AccessProvider";
import { SITE_URL } from "@/lib/site";

const DISMISS_KEY = "blossom-referral-share-dismissed";

export function ReferralShareCard() {
  const access = useAccess();
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (access.role !== "admin") return;
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      /* sessionStorage can be blocked */
    }
    setVisible(true);
  }, [access.role]);

  if (access.role !== "admin" || !visible) return null;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(SITE_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      try {
        const input = document.createElement("input");
        input.value = SITE_URL;
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      } catch {
        /* ignore */
      }
    }
  }

  return (
    <section
      aria-label="Share Blossom Payroll with a local business"
      className="mt-5 rounded-3xl border border-line bg-white p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Word of mouth</p>
          <h2 className="mt-1 font-display text-2xl text-pine-deep">Share with a Local Business</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">
            Know another shop, restaurant, or crew tired of per-employee payroll fees? Send them{" "}
            <span className="font-medium text-pine-deep">blossompayroll.com</span> or have them call Gabriel directly at{" "}
            <a href="tel:4329945563" className="font-semibold text-pine-deep underline">
              432-994-5563
            </a>{" "}
            for a quick walkthrough.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            try {
              window.sessionStorage.setItem(DISMISS_KEY, "1");
            } catch {
              /* ignore */
            }
            setVisible(false);
          }}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line px-4 text-sm text-pine-deep"
        >
          Dismiss
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void copyLink()}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-pine px-5 text-sm font-semibold text-white"
        >
          {copied ? "Copied link!" : "Copy blossompayroll.com"}
        </button>
        <a
          href="tel:4329945563"
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-paper px-4 text-sm font-medium text-pine-deep"
        >
          Call 432-994-5563
        </a>
      </div>
    </section>
  );
}
