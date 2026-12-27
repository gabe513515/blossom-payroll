import { createScheduleChangeAlert, scheduleChangeDetail } from "./employee-alerts";
import { sql } from "./db";
import { getShift } from "./queries";
import { HttpError } from "./validate";

export const DROP_RESPONSIBILITY =
  "You are still held responsible to work this shift unless another team member picks it up.";

export type ShiftSwapSettings = {
  enabled: boolean;
  requiresManager: boolean;
};

export type ShiftRequest = {
  id: number;
  shiftId: number;
  kind: "swap" | "drop";
  fromEmployeeId: number;
  fromEmployeeName: string;
  toEmployeeId: number | null;
  toEmployeeName: string;
  targetShiftId: number | null;
  status: string;
  note: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
};

function asBool(value: boolean | number | null | undefined): boolean {
  return value === true || value === 1;
}

export async function getShiftSwapSettings(companyId: number): Promise<ShiftSwapSettings> {
  const rows = await sql<{ shift_swap_enabled: boolean | number; shift_swap_requires_manager: boolean | number }>(
    "select shift_swap_enabled, shift_swap_requires_manager from companies where id = $1",
    [companyId],
  );
  return {
    enabled: asBool(rows[0]?.shift_swap_enabled),
    requiresManager: rows[0]?.shift_swap_requires_manager == null ? true : asBool(rows[0].shift_swap_requires_manager),
  };
}

export async function saveShiftSwapSettings(companyId: number, settings: ShiftSwapSettings): Promise<ShiftSwapSettings> {
  await sql(
    "update companies set shift_swap_enabled = $1, shift_swap_requires_manager = $2 where id = $3",
    [settings.enabled, settings.requiresManager, companyId],
  );
  return getShiftSwapSettings(companyId);
}

async function requireEnabled(companyId: number) {
  const settings = await getShiftSwapSettings(companyId);
  if (!settings.enabled) throw new HttpError(403, "Shift swap and shift drop are turned off for this company.");
  return settings;
}

async function mapRequests(companyId: number): Promise<ShiftRequest[]> {
  const rows = await sql<{
    id: number;
    shift_id: number;
    kind: string;
    from_employee_id: number;
    from_name: string;
    to_employee_id: number | null;
    to_name: string | null;
    target_shift_id: number | null;
    status: string;
    note: string;
    shift_date: string;
    start_time: string;
    end_time: string;
  }>(
    `select r.id, r.shift_id, r.kind, r.from_employee_id,
            f.first_name || ' ' || f.last_name as from_name,
            r.to_employee_id,
            case when t.id is null then '' else t.first_name || ' ' || t.last_name end as to_name,
            r.target_shift_id, r.status, r.note,
            s.shift_date::text as shift_date, s.start_time::text as start_time, s.end_time::text as end_time
     from shift_requests r
     join shifts s on s.id = r.shift_id
     join employees f on f.id = r.from_employee_id
     left join employees t on t.id = r.to_employee_id
     where r.company_id = $1
     order by r.id desc`,
    [companyId],
  );
  return rows.map((row) => ({
    id: row.id,
    shiftId: row.shift_id,
    kind: row.kind === "swap" ? "swap" : "drop",
    fromEmployeeId: row.from_employee_id,
    fromEmployeeName: row.from_name,
    toEmployeeId: row.to_employee_id,
    toEmployeeName: row.to_name ?? "",
    targetShiftId: row.target_shift_id,
    status: row.status,
    note: row.note,
    shiftDate: String(row.shift_date).slice(0, 10),
    startTime: String(row.start_time).slice(0, 5),
    endTime: String(row.end_time).slice(0, 5),
  }));
}

export async function listShiftBoard(companyId: number) {
  const settings = await getShiftSwapSettings(companyId);
  const requests = settings.enabled ? await mapRequests(companyId) : [];
  return {
    settings,
    requests,
    openDrops: requests.filter((row) => row.kind === "drop" && (row.status === "open" || row.status === "pending")),
    pendingSwaps: requests.filter((row) => row.kind === "swap" && (row.status === "pending" || row.status === "accepted")),
    responsibilityNotice: DROP_RESPONSIBILITY,
  };
}

export async function requestDrop(companyId: number, employeeId: number, shiftId: number, note: string) {
  await requireEnabled(companyId);
  const shift = await getShift(companyId, shiftId);
  if (!shift) throw new HttpError(404, "Shift was not found.");
  if (shift.employeeId !== employeeId) throw new HttpError(403, "You can drop only your own shift.");
  const existing = await sql<{ id: number }>(
    "select id from shift_requests where shift_id = $1 and kind = 'drop' and status in ('open', 'pending') limit 1",
    [shiftId],
  );
  if (existing[0]) throw new HttpError(409, "This shift is already on the open-shift board.");
  await sql(
    `insert into shift_requests (company_id, shift_id, kind, from_employee_id, status, note)
     values ($1, $2, 'drop', $3, 'open', $4)`,
    [companyId, shiftId, employeeId, note],
  );
  const stillAssigned = await getShift(companyId, shiftId);
  if (!stillAssigned || stillAssigned.employeeId !== employeeId) {
    throw new HttpError(500, "The dropped shift must stay assigned until a teammate picks it up.");
  }
  return listShiftBoard(companyId);
}

export async function pickupDrop(companyId: number, employeeId: number, requestId: number) {
  await requireEnabled(companyId);
  const request = (
    await sql<{ id: number; shift_id: number; from_employee_id: number; status: string }>(
      "select id, shift_id, from_employee_id, status from shift_requests where id = $1 and company_id = $2 and kind = 'drop'",
      [requestId, companyId],
    )
  )[0];
  if (!request || (request.status !== "open" && request.status !== "pending")) {
    throw new HttpError(404, "That open shift is no longer available.");
  }
  if (request.from_employee_id === employeeId) throw new HttpError(400, "You already own this shift.");
  const employee = await sql<{ id: number; status: string }>(
    "select id, status from employees where id = $1 and company_id = $2",
    [employeeId, companyId],
  );
  if (!employee[0] || employee[0].status !== "active") throw new HttpError(400, "Only active employees can pick up a shift.");
  const picked = await getShift(companyId, request.shift_id);
  if (picked) {
    const { checkScheduleCompliance } = await import("./schedule-compliance");
    const violations = await checkScheduleCompliance({
      companyId,
      employeeId,
      date: picked.date,
      startTime: picked.startTime,
      endTime: picked.endTime,
      ignoreShiftId: picked.id,
    });
    if (violations.length > 0) {
      await sql(
        `insert into shift_claim_reviews (company_id, request_id, employee_id, kind, status, violations)
         values ($1, $2, $3, 'pickup', 'pending', $4)`,
        [companyId, requestId, employeeId, JSON.stringify(violations.map((item) => item.message))],
      );
      await sql("update shift_requests set status = 'pending', to_employee_id = $1, updated_at = now() where id = $2", [
        employeeId,
        requestId,
      ]);
      return listShiftBoard(companyId);
    }
  }
  await sql("update shifts set employee_id = $1, updated_at = now() where id = $2", [employeeId, request.shift_id]);
  await sql(
    "update shift_requests set status = 'picked_up', to_employee_id = $1, updated_at = now() where id = $2",
    [employeeId, requestId],
  );
  if (picked) {
    await createScheduleChangeAlert({
      companyId,
      employeeId: request.from_employee_id,
      fromName: "System",
      detail: scheduleChangeDetail({
        action: "removed",
        date: picked.date,
        startTime: picked.startTime,
        endTime: picked.endTime,
      }),
    });
    await createScheduleChangeAlert({
      companyId,
      employeeId,
      fromName: "System",
      detail: scheduleChangeDetail({
        action: "added",
        date: picked.date,
        startTime: picked.startTime,
        endTime: picked.endTime,
      }),
    });
  }
  return listShiftBoard(companyId);
}

export async function requestSwap(
  companyId: number,
  employeeId: number,
  shiftId: number,
  toEmployeeId: number,
  targetShiftId: number | null,
  note: string,
) {
  await requireEnabled(companyId);
  const shift = await getShift(companyId, shiftId);
  if (!shift) throw new HttpError(404, "Shift was not found.");
  if (shift.employeeId !== employeeId) throw new HttpError(403, "You can swap only your own shift.");
  if (toEmployeeId === employeeId) throw new HttpError(400, "Choose a teammate to swap with.");
  const teammate = await sql<{ id: number }>(
    "select id from employees where id = $1 and company_id = $2 and status = 'active'",
    [toEmployeeId, companyId],
  );
  if (!teammate[0]) throw new HttpError(400, "That teammate was not found.");
  if (targetShiftId) {
    const target = await getShift(companyId, targetShiftId);
    if (!target || target.employeeId !== toEmployeeId) throw new HttpError(400, "The teammate shift was not found.");
  }
  await sql(
    `insert into shift_requests (company_id, shift_id, kind, from_employee_id, to_employee_id, target_shift_id, status, note)
     values ($1, $2, 'swap', $3, $4, $5, 'pending', $6)`,
    [companyId, shiftId, employeeId, toEmployeeId, targetShiftId, note],
  );
  return listShiftBoard(companyId);
}

export async function respondToSwap(companyId: number, employeeId: number, requestId: number, accept: boolean) {
  const settings = await requireEnabled(companyId);
  const request = (
    await sql<{
      id: number;
      shift_id: number;
      from_employee_id: number;
      to_employee_id: number | null;
      target_shift_id: number | null;
      status: string;
    }>(
      "select id, shift_id, from_employee_id, to_employee_id, target_shift_id, status from shift_requests where id = $1 and company_id = $2 and kind = 'swap'",
      [requestId, companyId],
    )
  )[0];
  if (!request || request.status !== "pending") throw new HttpError(404, "That swap request was not found.");
  if (request.to_employee_id !== employeeId) throw new HttpError(403, "Only the invited teammate can respond to this swap.");
  if (!accept) {
    await sql("update shift_requests set status = 'declined', updated_at = now() where id = $1", [requestId]);
    return listShiftBoard(companyId);
  }
  if (settings.requiresManager) {
    await sql("update shift_requests set status = 'accepted', updated_at = now() where id = $1", [requestId]);
    return listShiftBoard(companyId);
  }
  await applySwap(companyId, request);
  return listShiftBoard(companyId);
}

async function applySwap(
  companyId: number,
  request: { id: number; shift_id: number; from_employee_id: number; to_employee_id: number | null; target_shift_id: number | null },
) {
  if (request.to_employee_id == null) throw new HttpError(400, "Swap is missing a teammate.");
  const original = await getShift(companyId, request.shift_id);
  await sql("update shifts set employee_id = $1, updated_at = now() where id = $2", [request.to_employee_id, request.shift_id]);
  if (original) {
    await createScheduleChangeAlert({
      companyId,
      employeeId: request.from_employee_id,
      fromName: "System",
      detail: scheduleChangeDetail({
        action: "reassigned",
        date: original.date,
        startTime: original.startTime,
        endTime: original.endTime,
      }),
    });
    await createScheduleChangeAlert({
      companyId,
      employeeId: request.to_employee_id,
      fromName: "System",
      detail: scheduleChangeDetail({
        action: "added",
        date: original.date,
        startTime: original.startTime,
        endTime: original.endTime,
      }),
    });
  }
  if (request.target_shift_id) {
    await sql("update shifts set employee_id = $1, updated_at = now() where id = $2", [
      request.from_employee_id,
      request.target_shift_id,
    ]);
  }
  await sql("update shift_requests set status = 'approved', updated_at = now() where id = $1", [request.id]);
  void companyId;
}

export async function decideSwap(companyId: number, requestId: number, approve: boolean) {
  await requireEnabled(companyId);
  const request = (
    await sql<{
      id: number;
      shift_id: number;
      from_employee_id: number;
      to_employee_id: number | null;
      target_shift_id: number | null;
      status: string;
    }>(
      "select id, shift_id, from_employee_id, to_employee_id, target_shift_id, status from shift_requests where id = $1 and company_id = $2 and kind = 'swap'",
      [requestId, companyId],
    )
  )[0];
  if (!request || (request.status !== "pending" && request.status !== "accepted")) {
    throw new HttpError(404, "That swap request was not found.");
  }
  if (!approve) {
    await sql("update shift_requests set status = 'declined', updated_at = now() where id = $1", [requestId]);
    return listShiftBoard(companyId);
  }
  await applySwap(companyId, request);
  return listShiftBoard(companyId);
}
