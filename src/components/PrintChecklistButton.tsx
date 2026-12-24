"use client";

import { Printer } from "lucide-react";

/** Prints the switching checklist (or saves it as a PDF) for a bookkeeper or CPA. */
export function PrintChecklistButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={
        "print-hidden inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-5 text-sm font-semibold text-pine-deep transition hover:border-pine " +
        className
      }
    >
      <Printer size={16} aria-hidden="true" />
      Print / Save Checklist PDF
    </button>
  );
}
