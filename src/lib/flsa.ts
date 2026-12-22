import { HttpError } from "./validate";

export const FLSA_WEEKLY_OVERTIME_HOURS = 40;
export const FLSA_OVERTIME_MULTIPLIER = 1.5;
export const ALLOWED_ROUNDING_MODES = ["nearest", "up"] as const;

export function assertFlsaTimekeeping(input: {
  overtimeWeeklyHours: number;
  overtimeMultiplier: number;
  roundingMode: string;
}): void {
  if (input.overtimeWeeklyHours > FLSA_WEEKLY_OVERTIME_HOURS) {
    throw new HttpError(400, "Weekly overtime must start at 40 hours or sooner under the FLSA.");
  }
  if (input.overtimeWeeklyHours <= 0) {
    throw new HttpError(400, "Weekly overtime hours must be greater than 0.");
  }
  if (input.overtimeMultiplier < FLSA_OVERTIME_MULTIPLIER) {
    throw new HttpError(400, "Overtime must be paid at 1.5 times the regular rate or higher.");
  }
  if (input.roundingMode === "down") {
    throw new HttpError(400, "Rounding down is not allowed because it can shave employee time.");
  }
  if (!ALLOWED_ROUNDING_MODES.includes(input.roundingMode as (typeof ALLOWED_ROUNDING_MODES)[number])) {
    throw new HttpError(400, "Rounding mode must be nearest or up.");
  }
}
