import { isIsoDate, isTime, minutesFromTime } from "./dates";
import type { AccessLevel, EmployeeStatus, PayFrequency, TerminationType, TimesheetStatus, WorkerType } from "./types";

export class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "Expected a JSON object.");
  }
  return value as Record<string, unknown>;
}

export function requiredString(value: unknown, label: string, max = 200): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new HttpError(400, `${label} is required.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) throw new HttpError(400, `${label} is too long.`);
  return trimmed;
}

export function optionalString(value: unknown, label: string, max = 2000): string {
  if (value == null) return "";
  if (typeof value !== "string") throw new HttpError(400, `${label} must be text.`);
  if (value.length > max) throw new HttpError(400, `${label} is too long.`);
  return value.trim();
}

export function requiredNumber(value: unknown, label: string): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(parsed)) throw new HttpError(400, `${label} must be a number.`);
  return parsed;
}

export function requiredId(value: unknown, label: string): number {
  const parsed = requiredNumber(value, label);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new HttpError(400, `${label} is invalid.`);
  return parsed;
}

export function requiredDate(value: unknown, label: string): string {
  const text = requiredString(value, label, 10);
  if (!isIsoDate(text)) throw new HttpError(400, `${label} must be a date.`);
  return text;
}

export function requiredTime(value: unknown, label: string): string {
  const text = requiredString(value, label, 5).slice(0, 5);
  if (!isTime(text)) throw new HttpError(400, `${label} must be a time.`);
  return text;
}

export function assertTimeOrder(start: string, end: string) {
  if (minutesFromTime(end) === minutesFromTime(start)) {
    throw new HttpError(400, "End time must be different from start time.");
  }
}

export function isOvernightShift(start: string, end: string): boolean {
  return minutesFromTime(end) < minutesFromTime(start);
}

export function accessLevel(value: unknown): AccessLevel {
  if (value === "manager" || value === "staff") return value;
  throw new HttpError(400, "Access level must be manager or staff.");
}

export function payFrequency(value: unknown): PayFrequency {
  if (value === "weekly" || value === "biweekly" || value === "semimonthly" || value === "monthly") return value;
  throw new HttpError(400, "Pay frequency must be weekly, biweekly, semimonthly, or monthly.");
}

export function employeeStatus(value: unknown): EmployeeStatus {
  if (value === "active" || value === "on_leave" || value === "inactive" || value === "terminated") return value;
  throw new HttpError(400, "Status must be active, on leave, inactive, or terminated.");
}

export function workerType(value: unknown): WorkerType {
  if (value == null || value === "") return "w2";
  if (value === "w2" || value === "1099") return value;
  throw new HttpError(400, "Worker type must be w2 or 1099.");
}

export function optionalTaxYear(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 2020 || parsed > 2100) {
    throw new HttpError(400, "Prior YTD tax year must be a valid four-digit year.");
  }
  return parsed;
}

export function optionalNonNegativeMoney(value: unknown, label: string): number {
  if (value == null || value === "") return 0;
  const parsed = requiredNumber(value, label);
  if (parsed < 0 || parsed > 10_000_000) {
    throw new HttpError(400, `${label} must be between 0 and 10,000,000.`);
  }
  return Math.round(parsed * 100) / 100;
}

export function terminationType(value: unknown): TerminationType {
  if (value === "voluntary" || value === "involuntary" || value === "other") return value;
  throw new HttpError(400, "Termination type must be voluntary, involuntary, or other.");
}

export function timesheetStatus(value: unknown): TimesheetStatus {
  if (value === "pending" || value === "approved" || value === "flagged") return value;
  throw new HttpError(400, "Timesheet status is invalid.");
}

export function openingStatus(value: unknown): "open" | "closed" {
  if (value === "open" || value === "closed") return value;
  throw new HttpError(400, "Status must be open or closed.");
}

export function openingPay(payMinValue: unknown, payMaxValue: unknown): { payMin: number; payMax: number } {
  const payMin = requiredNumber(payMinValue, "Pay min");
  const payMax = requiredNumber(payMaxValue, "Pay max");
  if (payMin < 0 || payMax < 0) throw new HttpError(400, "Pay range cannot be negative.");
  if (payMax < payMin) throw new HttpError(400, "Pay max must be at least pay min.");
  if (payMin > 999999.99 || payMax > 999999.99) throw new HttpError(400, "Pay range is too high.");
  return {
    payMin: Math.round(payMin * 100) / 100,
    payMax: Math.round(payMax * 100) / 100,
  };
}

export function emailAddress(value: unknown): string {
  const email = requiredString(value, "Email", 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Email is invalid.");
  return email;
}

export function isUniqueViolation(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") return true;
  const message = error instanceof Error ? error.message : String(error);
  return /unique constraint failed/i.test(message);
}

export function jsonError(error: unknown): Response {
  if (error instanceof HttpError) {
    return Response.json(
      { error: error.message, ...(error.code ? { code: error.code } : {}) },
      { status: error.status },
    );
  }
  console.error(error);
  return Response.json({ error: "Something went wrong." }, { status: 500 });
}
