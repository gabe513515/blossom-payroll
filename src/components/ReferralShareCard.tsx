"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccess } from "@/components/AccessProvider";
import { api } from "@/lib/api";
import type { ReferralSummary } from "@/lib/referrals";
import { SITE_URL } from "@/lib/site";

const DISMISS_KEY = "blossom-referral-share-dismissed";

export function ReferralShareCard() {
  const access = useAccess();
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState(SITE_URL);
  const [earnedMonths, setEarnedMonths] = useState(0);

  useEffect(() => {
    if (access.role !== "admin" && !access.firm) return;
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      /* sessionStorage can be blocked */
    }
    setVisible(true);
    api<ReferralSummary>("/api/referrals")
      .then((res) => {
        if (res.code?.url) setShareUrl(res.code.url);
        setEarnedMonths(res.totals?.earnedFreeMonths ?? 0);
      })
      .catch(() => undefined);
  }, [access.role, access.firm]);

  if ((access.role !== "admin" && !access.firm) || !visible) return null;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* ignore */
    }
  }

  return (
    <section
      aria-label="Share Blossom Payroll with a local business"
      className="mt-5 rounded-3xl border border-[#bfdbfe] bg-[#eff6ff] p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1e40af]">
            Share with a Local Business · {earnedMonths} Free Months Earned
          </p>
          <p className="mt-1 font-medium text-pine-deep">
            Share your unique referral link with local business owners or CPA clients—or have them call 432-994-5563.
          </p>
          <p className="mt-0.5 break-all font-mono text-xs text-muted">{shareUrl}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex min-h-10 items-center rounded-full bg-[#1e40af] px-4 text-xs font-semibold text-white hover:opacity-90"
          >
            {copied ? "Copied!" : "Copy link"}
          </button>
          <Link
            href="/referrals"
            className="inline-flex min-h-10 items-center rounded-full border border-[#bfdbfe] bg-white px-4 text-xs font-semibold text-[#1e40af] hover:bg-[#f8fbff]"
          >
            View referrals
          </Link>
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
            className="inline-flex min-h-10 items-center rounded-full px-3 text-xs text-muted hover:text-pine-deep"
          >
            Dismiss
          </button>
        </div>
      </div>
    </section>
  );
}
