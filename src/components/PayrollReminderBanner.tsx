"use client";

import Link from "next/link";
import { formatDayLabel } from "@/lib/dates";
import type { ReminderBannerData } from "@/lib/payroll-reminders";

export function PayrollReminderBanner({
  reminders,
}: {
  reminders: ReminderBannerData | null | undefined;
}) {
  if (!reminders) return null;

  const paydayText =
    reminders.daysUntilPayday === 0
      ? "Payday is today"
      : reminders.daysUntilPayday === 1
      ? "Payday is tomorrow"
      : `Payday in ${reminders.daysUntilPayday} days`;

  const eftpsText =
    reminders.daysUntilEftps === 0
      ? "Monthly EFTPS reminder date is today"
      : reminders.daysUntilEftps === 1
      ? "Monthly EFTPS reminder date is tomorrow"
      : `Next monthly EFTPS reminder in ${reminders.daysUntilEftps} days`;

  return (
    <section
      aria-label="Payday and EFTPS reminders"
      className={
        reminders.paydayUrgent || reminders.eftpsUrgent
          ? "mb-5 rounded-3xl border border-copper/50 bg-[#fff7fb] p-4 sm:p-5"
          : "mb-5 rounded-3xl border border-line bg-white p-4 sm:p-5"
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">
            Payday &amp; EFTPS reminders ({reminders.payFrequencyLabel})
          </p>
          <div className="mt-1.5 flex flex-col gap-1 text-sm text-pine-deep sm:flex-row sm:flex-wrap sm:gap-x-6">
            <span>
              <strong>{paydayText}</strong> ({formatDayLabel(reminders.payday)})
            </span>
            <span>
              <strong>{eftpsText}</strong> ({formatDayLabel(reminders.eftpsDueDate)})
            </span>
          </div>
          <p className="mt-2 text-xs leading-5 text-muted">{reminders.disclaimer}</p>
        </div>
        <Link
          href="/payroll"
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-pine px-4 text-sm font-medium text-white"
        >
          Open Payroll
        </Link>
      </div>
    </section>
  );
}
