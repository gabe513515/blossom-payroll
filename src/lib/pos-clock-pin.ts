import { hashPassword, verifyPassword } from "./password";
import { sql } from "./db";
import { currentPunchState, recordPunch } from "./punches";
import { HttpError } from "./validate";

export function normalizeClockPin(value: unknown): string {
  const pin = typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
  if (!/^\d{4,6}$/.test(pin)) throw new HttpError(400, "Clock PIN must be 4 to 6 digits.");
  return pin;
}

async function employeesWithPins(companyId: number) {
  return sql<{ id: number; first_name: string; last_name: string; status: string; clock_pin_hash: string }>(
    "select id, first_name, last_name, status, clock_pin_hash from employees where company_id = $1 and clock_pin_hash <> ''",
    [companyId],
  );
}

export async function setEmployeeClockPin(companyId: number, employeeId: number, pinValue: unknown): Promise<{ hasPin: boolean }> {
  const employee = await sql<{ id: number }>("select id from employees where id = $1 and company_id = $2", [employeeId, companyId]);
  if (!employee[0]) throw new HttpError(404, "Employee was not found.");
  if (pinValue === null || pinValue === "") {
    await sql("update employees set clock_pin_hash = '', clock_pin_lookup = '', updated_at = now() where id = $1 and company_id = $2", [employeeId, companyId]);
    return { hasPin: false };
  }
  const pin = normalizeClockPin(pinValue);
  for (const row of await employeesWithPins(companyId)) {
    if (Number(row.id) !== employeeId && (await verifyPassword(pin, row.clock_pin_hash))) {
      throw new HttpError(409, "That clock PIN is already used by another employee. Choose a different PIN.");
    }
  }
  await sql("update employees set clock_pin_hash = $1, updated_at = now() where id = $2 and company_id = $3", [
    await hashPassword(pin),
    employeeId,
    companyId,
  ]);
  return { hasPin: true };
}

export async function clockWithPin(input: {
  companyId: number;
  pin: unknown;
  action: "toggle" | "clock_in" | "clock_out";
  actorSub: string;
  actorEmail: string;
}) {
  const pin = normalizeClockPin(input.pin);
  let match: { id: number; first_name: string; last_name: string; status: string } | null = null;
  for (const row of await employeesWithPins(input.companyId)) {
    if (await verifyPassword(pin, row.clock_pin_hash)) {
      match = row;
      break;
    }
  }
  if (!match) throw new HttpError(403, "That clock PIN was not recognized.");
  if (match.status === "terminated" || match.status === "inactive") {
    throw new HttpError(403, "This employee has been terminated or is inactive and cannot clock in or out.");
  }
  const state = await currentPunchState(input.companyId, Number(match.id));
  const punchType = input.action === "toggle" ? (state.clockedIn || state.onMeal || state.onBreak ? "clock_out" : "clock_in") : input.action;
  if (punchType === "clock_out" && (state.onMeal || state.onBreak)) {
    throw new HttpError(400, "End the meal or break on the Time Clock before clocking out.");
  }
  await recordPunch({
    companyId: input.companyId,
    employeeId: Number(match.id),
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    punchType,
    registerClock: true,
  });
  const after = await currentPunchState(input.companyId, Number(match.id));
  return {
    employeeId: Number(match.id),
    name: (match.first_name + " " + match.last_name).trim(),
    punchType,
    clockedIn: after.clockedIn,
  };
}
