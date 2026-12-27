"use client";

import { money } from "@/lib/api";

export function MaskedMoney({ value, visible, suffix = "" }: { value: number; visible: boolean; suffix?: string }) {
  if (!visible) {
    return (
      <span aria-label="Pay amount hidden" className="font-medium tracking-wide">
        ****
      </span>
    );
  }
  return (
    <span>
      {money(value)}
      {suffix}
    </span>
  );
}

export function PayRevealToggle({ visible, onToggle }: { visible: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="min-h-11 rounded-full border border-line bg-white px-3 text-sm text-pine-deep"
      onClick={onToggle}
    >
      {visible ? "Hide pay" : "Show pay"}
    </button>
  );
}
