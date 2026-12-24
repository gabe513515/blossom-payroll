"use client";

import { OPEN_FEEDBACK_EVENT } from "@/components/FeedbackBox";

export function FeedbackLink({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT))}
      className={className || "inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep"}
    >
      Feedback &amp; suggestions
    </button>
  );
}
