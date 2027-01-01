import type { TaxReminderDispatchResult } from "./tax-reminders";
import type { WorkforceReminderDispatchSummary } from "./workforce-reminders";
import { withReminderDispatchLock } from "./reminder-dispatch-lock";

export const REMINDER_TIME_ZONE = "America/Chicago";
export const REMINDER_CHECK_INTERVAL_MS = 60 * 1000;
export const WORKFORCE_REMINDER_INTERVAL_MS = 15 * 60 * 1000;
const TAX_RETRY_INTERVAL_MS = 15 * 60 * 1000;

type SchedulerEnv = { [key: string]: string | undefined };

export type ReminderSchedulerOptions = {
  env?: SchedulerEnv;
  now?: () => Date;
  tax?: (input: { today: string; leadDays: number }) => Promise<TaxReminderDispatchResult>;
  workforce?: (input: { now: Date }) => Promise<WorkforceReminderDispatchSummary>;
};

type State = {
  timer: ReturnType<typeof setInterval>;
  running: boolean;
  active: boolean;
  nextWorkforceAt: number | null;
  taxCompletedDate: string | null;
  taxRetryAt: number | null;
  now: () => Date;
  tax: NonNullable<ReminderSchedulerOptions["tax"]>;
  workforce: NonNullable<ReminderSchedulerOptions["workforce"]>;
};

const cache = globalThis as typeof globalThis & { __blossomReminderScheduler?: State };

const chicagoFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: REMINDER_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

export function chicagoTime(now: Date): { date: string; hour: number } {
  const parts = chicagoFormatter.formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
  };
}

export function reminderSchedulerEnabled(env: SchedulerEnv = process.env): boolean {
  if (env.NODE_ENV !== "production") return false;
  if (env.NEXT_RUNTIME && env.NEXT_RUNTIME !== "nodejs") return false;
  if (
    env.NEXT_PHASE === "phase-production-build" ||
    env.NEXT_PHASE === "phase-export" ||
    env.npm_lifecycle_event === "build" ||
    env.npm_lifecycle_event === "test" ||
    env.npm_lifecycle_event?.startsWith("test:") ||
    env.NODE_TEST_CONTEXT ||
    env.VITEST
  ) {
    return false;
  }
  return true;
}

async function tick(state: State): Promise<void> {
  if (!state.active || state.running) return;
  state.running = true;
  try {
    const now = state.now();
    const ms = now.getTime();
    const local = chicagoTime(now);

    if (
      state.active &&
      (state.nextWorkforceAt === null ||
        ms >= state.nextWorkforceAt ||
        state.nextWorkforceAt - ms > WORKFORCE_REMINDER_INTERVAL_MS)
    ) {
      // Keep the original minute alignment even if a timer fires slightly late.
      if (
        state.nextWorkforceAt === null ||
        state.nextWorkforceAt - ms > WORKFORCE_REMINDER_INTERVAL_MS
      ) {
        state.nextWorkforceAt = ms + WORKFORCE_REMINDER_INTERVAL_MS;
      } else {
        const periods = Math.floor((ms - state.nextWorkforceAt) / WORKFORCE_REMINDER_INTERVAL_MS) + 1;
        state.nextWorkforceAt += periods * WORKFORCE_REMINDER_INTERVAL_MS;
      }
      try {
        const result = await state.workforce({ now });
        console.info("[reminder-scheduler] employee reminders completed", {
          detected: result.detected,
          sent: result.sent,
          skippedDuplicate: result.skippedDuplicate,
          emailsSent: result.emailsSent,
          emailsSkipped: result.emailsSkipped,
        });
      } catch (error) {
        console.error("[reminder-scheduler] employee reminders failed", error instanceof Error ? error.message : "Unknown error");
      }
    }

    if (!state.active) return;
    // If the server missed 8 AM (for example, after a restart), catch up later that day.
    const retryWaiting =
      state.taxRetryAt !== null && ms < state.taxRetryAt && state.taxRetryAt - ms <= TAX_RETRY_INTERVAL_MS;
    if (local.hour >= 8 && state.taxCompletedDate !== local.date && !retryWaiting) {
      try {
        const result = await state.tax({ today: local.date, leadDays: 3 });
        const failed =
          result.due -
          result.sent -
          result.skippedAlreadySent -
          result.skippedNotConfigured -
          result.skippedNoOwnerEmail;
        console.info("[reminder-scheduler] tax reminders completed", {
          today: result.today,
          companiesChecked: result.companiesChecked,
          due: result.due,
          sent: result.sent,
          skippedAlreadySent: result.skippedAlreadySent,
          skippedNotConfigured: result.skippedNotConfigured,
          skippedNoOwnerEmail: result.skippedNoOwnerEmail,
          failed: Math.max(0, failed),
        });
        if (failed > 0) {
          state.taxRetryAt = ms + TAX_RETRY_INTERVAL_MS;
        } else {
          state.taxCompletedDate = local.date;
          state.taxRetryAt = null;
        }
      } catch (error) {
        state.taxRetryAt = ms + TAX_RETRY_INTERVAL_MS;
        console.error("[reminder-scheduler] tax reminders failed", error instanceof Error ? error.message : "Unknown error");
      }
    }
  } finally {
    state.running = false;
    if (!state.active && cache.__blossomReminderScheduler === state) {
      delete cache.__blossomReminderScheduler;
    }
  }
}

export function startReminderScheduler(options: ReminderSchedulerOptions = {}): boolean {
  const env = options.env ?? process.env;
  if (!reminderSchedulerEnabled(env)) return false;
  if (cache.__blossomReminderScheduler) return false;

  const state: State = {
    timer: undefined as unknown as ReturnType<typeof setInterval>,
    running: false,
    active: true,
    nextWorkforceAt: null,
    taxCompletedDate: null,
    taxRetryAt: null,
    now: options.now ?? (() => new Date()),
    tax:
      options.tax ??
      ((input) =>
        withReminderDispatchLock("tax", async () => {
          const { dispatchTaxReminders } = await import("./tax-reminders");
          return dispatchTaxReminders(input);
        })),
    workforce:
      options.workforce ??
      ((input) =>
        withReminderDispatchLock("workforce", async () => {
          const { dispatchWorkforceReminders } = await import("./workforce-reminders");
          return dispatchWorkforceReminders(input);
        })),
  };
  state.timer = setInterval(() => {
    void tick(state);
  }, REMINDER_CHECK_INTERVAL_MS);
  state.timer.unref?.();
  cache.__blossomReminderScheduler = state;
  console.info("[reminder-scheduler] started; employee reminders every 15 minutes, tax reminders daily at 8 AM America/Chicago");
  return true;
}

export async function runReminderSchedulerTick(): Promise<void> {
  const state = cache.__blossomReminderScheduler;
  if (state) await tick(state);
}

export function stopReminderScheduler(): void {
  const state = cache.__blossomReminderScheduler;
  if (!state) return;
  clearInterval(state.timer);
  state.active = false;
  if (!state.running) delete cache.__blossomReminderScheduler;
}
