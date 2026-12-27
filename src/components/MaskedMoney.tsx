"use client";

import { money } from "@/lib/api";

export function MaskedMoney({ value, visible, suffix = "" }: { value: number; visible: boolean; suffix?: string }) {
  if (!visible) {
    return (
      <span aria-label="Pay amount hidden" className="font-medium tracking-wide">
        $***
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
