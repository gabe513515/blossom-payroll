"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { latestChangelogEntry } from "@/lib/changelog";

const STORAGE_KEY = "blossom_whats_new_seen";

/** Small dismissible notice shown when the newest What's new entry hasn't been dismissed yet. */
export function WhatsNewNotice() {
  const latest = latestChangelogEntry();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!latest) return;
    try {
      setVisible(window.localStorage.getItem(STORAGE_KEY) !== latest.id);
    } catch {
      setVisible(false);
    }
  }, [latest]);

  if (!latest || !visible) return null;

  function dismiss() {
    try {
      window.localStorage.setItem(STORAGE_KEY, latest!.id);
    } catch {
      // Storage blocked; just hide for this page view.
    }
    setVisible(false);
  }

  return (
    <div role="status" className="mb-2 flex items-center gap-2 rounded-2xl border border-line bg-[#e7f1ff] px-3 py-1 text-xs text-pine-deep md:mb-4 md:gap-3 md:px-4 md:py-2 md:text-sm">
      <p className="min-w-0 flex-1 truncate md:whitespace-normal">
        <span className="font-medium">New:</span> {latest.title} —{" "}
        <Link href="/whats-new" onClick={dismiss} className="font-medium underline">
          see what&apos;s new
        </Link>
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss what's new notice"
        className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full hover:bg-white/60"
      >
        <X size={16} />
      </button>
    </div>
  );
}
