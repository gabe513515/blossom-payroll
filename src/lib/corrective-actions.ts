import type { CompanyViewer } from "./access";
import { writeAudit } from "./audit";
import {
  calculateEscalation,
  disciplinaryLevelLabel,
  displayActionStatus,
  isOffenseTier,
  offenseByCode,
  replayStanding,
  type CorrectiveActionStatus,
  type DisciplinaryLevel,
  type OffenseTier,
  type ResultingLevel,
} from "./corrective-discipline";
import { addDays, businessToday } from "./dates";
import { sql } from "./db";
import { getCompanyProfile, getEmployee, listEmployees } from "./queries";
import { revokeSessionsForEmail } from "./session";
import { HttpError } from "./validate";

export type CorrectiveActionRecord = {
  id: number;
  employeeId: number;
  employeeName: string;
  offenseTier: OffenseTier;
  offenseCode: string;
  resultingLevel: ResultingLevel;
  incidentDate: string;
  expiresOn: string;
  reason: string;
  notes: string;
  issuedByName: string;
  acknowledgedAt: string | null;
  employeeStatement: string;
  declinedAt: string | null;
  declinedByName: string;
  declinedWitnessNote: string;
  createdAt: string;
  status: CorrectiveActionStatus;
};

type ActionRow = {
  id: number;
  employee_id: number;
  first_name: string;
  last_name: string;
  offense_tier: string;
  offense_code: string;
  resulting_level: string;
  incident_date: string;
  expires_on: string;
  reason: string;
  notes: string;
  issued_by_name: string;
  acknowledged_at: string | null;
  employee_statement: string;
  declined_at: string | null;
  declined_by_name: string;
  declined_witness_note: string;
  created_at: string;
};

function asTier(value: string): OffenseTier {
  if (!isOffenseTier(value)) throw new HttpError(500, "Stored offense tier is invalid.");
  return value;
}

function asResulting(value: string): ResultingLevel {
  if (value === "level_1" || value === "level_2" || value === "level_3" || value === "terminated") return value;
  throw new HttpError(500, "Stored resulting level is invalid.");
}

function dateText(value: string): string {
  return String(value).slice(0, 10);
}

function mapAction(row: ActionRow, today: string): CorrectiveActionRecord {
  const resultingLevel = asResulting(row.resulting_level);
  const expiresOn = dateText(row.expires_on);
  const acknowledgedAt = row.acknowledged_at ? String(row.acknowledged_at) : null;
  const declinedAt = row.declined_at ? String(row.declined_at) : null;
  return {
    id: Number(row.id),
    employeeId: Number(row.employee_id),
    employeeName: `${row.first_name} ${row.last_name}`.trim(),
    offenseTier: asTier(row.offense_tier),
    offenseCode: row.offense_code || "",
    resultingLevel,
    incidentDate: dateText(row.incident_date),
    expiresOn,
    reason: row.reason,
    notes: row.notes,
    issuedByName: row.issued_by_name,
    acknowledgedAt,
    employeeStatement: row.employee_statement || "",
    declinedAt,
    declinedByName: row.declined_by_name || "",
    declinedWitnessNote: row.declined_witness_note || "",
    createdAt: String(row.created_at),
    status: displayActionStatus({ resultingLevel, expiresOn, acknowledgedAt, declinedAt, today }),
  };
}

async function companyToday(companyId: number): Promise<string> {
  const company = await getCompanyProfile(companyId);
  return businessToday(company.timezone);
}

async function loadActionRows(companyId: number, employeeId?: number): Promise<ActionRow[]> {
  if (employeeId != null) {
    return sql<ActionRow>(
      `select a.id, a.employee_id, e.first_name, e.last_name, a.offense_tier, a.offense_code, a.resulting_level,
              a.incident_date::text as incident_date, a.expires_on::text as expires_on,
              a.reason, a.notes, a.issued_by_name, a.acknowledged_at::text as acknowledged_at,
              a.employee_statement, a.declined_at::text as declined_at, a.declined_by_name, a.declined_witness_note,
              a.created_at::text as created_at
       from corrective_actions a
       join employees e on e.id = a.employee_id
       where a.company_id = $1 and a.employee_id = $2
       order by a.incident_date desc, a.id desc`,
      [companyId, employeeId],
    );
  }
  return sql<ActionRow>(
    `select a.id, a.employee_id, e.first_name, e.last_name, a.offense_tier, a.offense_code, a.resulting_level,
            a.incident_date::text as incident_date, a.expires_on::text as expires_on,
            a.reason, a.notes, a.issued_by_name, a.acknowledged_at::text as acknowledged_at,
            a.employee_statement, a.declined_at::text as declined_at, a.declined_by_name, a.declined_witness_note,
            a.created_at::text as created_at
     from corrective_actions a
     join employees e on e.id = a.employee_id
     where a.company_id = $1
     order by a.incident_date desc, a.id desc`,
    [companyId],
  );
}

export async function standingForEmployee(
  companyId: number,
  employeeId: number,
  today: string,
  employmentStatus?: string,
): Promise<DisciplinaryLevel> {
  if (employmentStatus === "terminated") return "terminated";
  const rows = await loadActionRows(companyId, employeeId);
  return replayStanding(
    rows.map((row) => ({
      id: Number(row.id),
      offenseTier: asTier(row.offense_tier),
      incidentDate: dateText(row.incident_date),
      expiresOn: dateText(row.expires_on),
    })),
    today,
  );
}

export async function loadOwnCorrectiveRecord(viewer: CompanyViewer) {
  if (viewer.employeeId == null) throw new HttpError(400, "Link your staff record to view corrective actions.");
  const today = await companyToday(viewer.companyId);
  const employee = await getEmployee(viewer.companyId, viewer.employeeId);
  if (!employee) throw new HttpError(404, "Employee was not found.");
  const actions = (await loadActionRows(viewer.companyId, viewer.employeeId)).map((row) => mapAction(row, today));
  const standing = await standingForEmployee(viewer.companyId, viewer.employeeId, today, employee.status);
  return {
    today,
    canIssue: false,
    standing,
    standingLabel: disciplinaryLevelLabel(standing),
    actions,
    employees: [] as Array<never>,
  };
}

export async function loadCorrectiveDesk(viewer: CompanyViewer, employeeId?: number) {
  const today = await companyToday(viewer.companyId);
  const canIssue = viewer.role === "admin" || viewer.role === "specialist" || viewer.role === "manager";

  if (!canIssue) return loadOwnCorrectiveRecord(viewer);

  const employees = await listEmployees(viewer.companyId);
  const allActions = (await loadActionRows(viewer.companyId)).map((row) => mapAction(row, today));
  const actions = employeeId != null ? allActions.filter((action) => action.employeeId === employeeId) : allActions;
  const standings = await Promise.all(
    employees.map(async (employee) => {
      const standing = await standingForEmployee(viewer.companyId, employee.id, today, employee.status);
      const activeCount = allActions.filter(
        (action) =>
          action.employeeId === employee.id &&
          (action.status === "active" || action.status === "acknowledged" || action.status === "declined"),
      ).length;
      return {
        id: employee.id,
        firstName: employee.firstName,
        lastName: employee.lastName,
        role: employee.role,
        departmentName: employee.departmentName,
        status: employee.status,
        standing,
        standingLabel: disciplinaryLevelLabel(standing),
        activeCount,
      };
    }),
  );

  const focus = employeeId != null ? employees.find((employee) => employee.id === employeeId) : null;
  const standing = focus
    ? await standingForEmployee(viewer.companyId, focus.id, today, focus.status)
    : "level_0";

  return {
    today,
    canIssue: true,
    standing,
    standingLabel: disciplinaryLevelLabel(standing),
    actions,
    employees: standings.sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName)),
  };
}

export async function previewCorrectiveAction(viewer: CompanyViewer, employeeId: number, offenseTier: OffenseTier) {
  const employee = await getEmployee(viewer.companyId, employeeId);
  if (!employee) throw new HttpError(404, "Employee was not found.");
  if (employee.status === "terminated") {
    throw new HttpError(400, "This employee is already terminated.");
  }
  const today = await companyToday(viewer.companyId);
  const currentLevel = await standingForEmployee(viewer.companyId, employeeId, today, employee.status);
  const outcome = calculateEscalation(currentLevel, offenseTier);
  return {
    employeeId,
    employeeName: `${employee.firstName} ${employee.lastName}`,
    currentLevel,
    currentLevelLabel: disciplinaryLevelLabel(currentLevel),
    offenseTier,
    resultingLevel: outcome.resultingLevel,
    resultingLevelLabel: disciplinaryLevelLabel(outcome.resultingLevel),
    willTerminate: outcome.willTerminate,
  };
}

export async function issueCorrectiveAction(
  viewer: CompanyViewer,
  input: {
    employeeId: number;
    offenseTier: OffenseTier;
    offenseCode: string;
    incidentDate: string;
    expiresOn?: string;
    notes: string;
    confirmTermination?: boolean;
  },
) {
  const offense = offenseByCode(input.offenseCode);
  if (!offense) throw new HttpError(400, "Choose a specific offense from the catalog.");
  if (offense.tier !== input.offenseTier) {
    throw new HttpError(400, "That offense does not belong to the selected severity tier.");
  }
  if (offense.requiresNote && input.notes.trim() === "") {
    throw new HttpError(400, "A custom note is required for this offense.");
  }
  if (viewer.employeeId != null && viewer.employeeId === input.employeeId) {
    throw new HttpError(400, "You cannot issue a corrective action to your own employee record.");
  }
  const employee = await getEmployee(viewer.companyId, input.employeeId);
  if (!employee) throw new HttpError(404, "Employee was not found.");
  if (employee.status === "terminated" || employee.status === "inactive") {
    throw new HttpError(400, "Corrective actions can only be issued to active employees.");
  }

  const today = await companyToday(viewer.companyId);
  const expiresOn = input.expiresOn && input.expiresOn !== "" ? input.expiresOn : addDays(input.incidentDate, 365);
  if (expiresOn < input.incidentDate) {
    throw new HttpError(400, "The expiration date cannot be before the incident date.");
  }

  const currentLevel = await standingForEmployee(viewer.companyId, employee.id, today, employee.status);
  const outcome = calculateEscalation(currentLevel, input.offenseTier);
  if (outcome.willTerminate && input.confirmTermination !== true) {
    throw new HttpError(400, "Confirm that this write-up will terminate employment before submitting.");
  }

  const inserted = await sql<{ id: number }>(
    `insert into corrective_actions (
       company_id, employee_id, offense_tier, offense_code, resulting_level, incident_date, expires_on,
       reason, notes, issued_by_name, issued_by_sub
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     returning id`,
    [
      viewer.companyId,
      employee.id,
      input.offenseTier,
      offense.code,
      outcome.resultingLevel,
      input.incidentDate,
      expiresOn,
      offense.label,
      input.notes,
      viewer.name,
      viewer.sub,
    ],
  );
  const id = Number(inserted[0]?.id);
  if (!id) throw new HttpError(500, "Could not save the corrective action.");

  if (outcome.willTerminate) {
    await sql(
      `update employees
       set status = 'terminated',
           terminated_at = $1,
           termination_type = 'involuntary',
           termination_reason = $2,
           include_in_final_pay = true,
           updated_at = now()
       where id = $3 and company_id = $4`,
      [today, offense.label, employee.id, viewer.companyId],
    );
    await sql("delete from shifts where employee_id = $1 and shift_date > $2", [employee.id, today]);
    await revokeSessionsForEmail(employee.email);
  }

  await writeAudit({
    companyId: viewer.companyId,
    actorSub: viewer.sub,
    actorEmail: viewer.email,
    action: outcome.willTerminate ? "corrective_action_terminate" : "corrective_action_issue",
    entityType: "corrective_action",
    entityId: id,
    oldValues: { standing: currentLevel, employeeStatus: employee.status },
    newValues: {
      employeeId: employee.id,
      offenseTier: input.offenseTier,
      offenseCode: offense.code,
      resultingLevel: outcome.resultingLevel,
      incidentDate: input.incidentDate,
      expiresOn,
      reason: offense.label,
    },
  });

  const desk = await loadCorrectiveDesk(viewer, employee.id);
  return {
    id,
    preview: {
      currentLevel,
      resultingLevel: outcome.resultingLevel,
      willTerminate: outcome.willTerminate,
    },
    desk,
  };
}

export async function acknowledgeCorrectiveAction(viewer: CompanyViewer, actionId: number, statement = "") {
  if (viewer.employeeId == null) throw new HttpError(400, "Link your staff record to acknowledge a corrective action.");
  const rows = await sql<{ id: number; employee_id: number; acknowledged_at: string | null }>(
    `select id, employee_id, acknowledged_at::text as acknowledged_at
     from corrective_actions
     where id = $1 and company_id = $2`,
    [actionId, viewer.companyId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, "Corrective action was not found.");
  if (Number(row.employee_id) !== viewer.employeeId) {
    throw new HttpError(403, "You can only acknowledge your own corrective actions.");
  }
  if (!row.acknowledged_at) {
    await sql(
      `update corrective_actions
       set acknowledged_at = now(), employee_statement = $3
       where id = $1 and company_id = $2`,
      [actionId, viewer.companyId, statement],
    );
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "corrective_acknowledge",
      entityType: "corrective_action",
      entityId: actionId,
      newValues: { statement },
    });
  }
  return loadCorrectiveDesk(viewer);
}

export async function declineCorrectiveAction(viewer: CompanyViewer, actionId: number, witnessNote: string) {
  if (viewer.role !== "admin" && viewer.role !== "specialist" && viewer.role !== "manager") {
    throw new HttpError(403, "Managers and company admins record a declined signature.");
  }
  if (!witnessNote.trim()) throw new HttpError(400, "Enter a witness name or note when the employee declines to sign.");
  const rows = await sql<{ id: number; acknowledged_at: string | null; declined_at: string | null }>(
    `select id, acknowledged_at::text as acknowledged_at, declined_at::text as declined_at
     from corrective_actions
     where id = $1 and company_id = $2`,
    [actionId, viewer.companyId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, "Corrective action was not found.");
  if (row.acknowledged_at) throw new HttpError(400, "This write-up is already acknowledged.");
  if (!row.declined_at) {
    await sql(
      `update corrective_actions
       set declined_at = now(), declined_by_name = $3, declined_witness_note = $4
       where id = $1 and company_id = $2`,
      [actionId, viewer.companyId, viewer.name, witnessNote.trim()],
    );
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "corrective_declined",
      entityType: "corrective_action",
      entityId: actionId,
      newValues: { witnessNote: witnessNote.trim(), declinedByName: viewer.name },
    });
  }
  return loadCorrectiveDesk(viewer);
}
