import type { CompanyViewer } from "./access";
import { writeAudit } from "./audit";
import { ATTESTATION_STATEMENT } from "./compliance-copy";
import { businessToday, payPeriodFor } from "./dates";
import { sql } from "./db";
import { asPayFrequency } from "./pay-schedule";
import { getCompanyProfile } from "./queries";
import { HttpError, optionalString, requiredString } from "./validate";

export { ATTESTATION_STATEMENT, EMPLOYER_RESPONSIBILITY_NOTICE, PAYROLL_CERTIFICATION_TEXT } from "./compliance-copy";

export type PunchEditAction = "add" | "edit" | "delete" | "absent";

export function requireEditReason(value: unknown): string {
  return requiredString(value, "Edit Reason", 300);
}

export function proxyAttribution(viewer: CompanyViewer): { proxyActorSub: string; proxyActorName: string } {
  if (!viewer.proxy) return { proxyActorSub: "", proxyActorName: "" };
  return {
    proxyActorSub: viewer.sub,
    proxyActorName: viewer.proxy.actorName || viewer.name,
  };
}

export async function appendPunchEditAudit(input: {
  viewer: CompanyViewer;
  employeeId: number | null;
  timesheetId: number | null;
  action: PunchEditAction;
  originalValue: unknown;
  newValue: unknown;
  editReason: string;
}): Promise<void> {
  const proxy = proxyAttribution(input.viewer);
  await sql(
    `insert into punch_edit_audit (
       company_id, employee_id, timesheet_id, action, original_value, new_value,
       actor_sub, actor_name, actor_email, proxy_actor_sub, proxy_actor_name, edit_reason
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      input.viewer.companyId,
      input.employeeId,
      input.timesheetId,
      input.action,
      JSON.stringify(input.originalValue ?? {}),
      JSON.stringify(input.newValue ?? {}),
      input.viewer.sub,
      input.viewer.name,
      input.viewer.email,
      proxy.proxyActorSub,
      proxy.proxyActorName,
      input.editReason,
    ],
  );
  await writeAudit({
    companyId: input.viewer.companyId,
    actorSub: input.viewer.sub,
    actorEmail: input.viewer.email,
    action: `punch_${input.action}`,
    entityType: "timesheet",
    entityId: input.timesheetId ?? input.employeeId ?? "",
    oldValues: input.originalValue,
    newValues: {
      ...(typeof input.newValue === "object" && input.newValue ? input.newValue : { value: input.newValue }),
      editReason: input.editReason,
      actorName: input.viewer.name,
      ...(input.viewer.proxy
        ? {
            viaProxy: true,
            actingAs: input.viewer.proxy.targetName,
            actingAsEmployeeId: input.viewer.proxy.targetEmployeeId,
            proxyActorName: proxy.proxyActorName,
          }
        : {}),
    },
  });
}

export async function listPunchEditAudit(companyId: number, start?: string, end?: string) {
  const rows = await sql<{
    id: number;
    employee_id: number | null;
    timesheet_id: number | null;
    action: string;
    original_value: string;
    new_value: string;
    actor_sub: string;
    actor_name: string;
    actor_email: string;
    proxy_actor_sub: string;
    proxy_actor_name: string;
    edit_reason: string;
    created_at: string;
  }>(
    `select id, employee_id, timesheet_id, action, original_value, new_value, actor_sub, actor_name, actor_email,
            proxy_actor_sub, proxy_actor_name, edit_reason, created_at::text as created_at
     from punch_edit_audit
     where company_id = $1
     order by id desc
     limit 500`,
    [companyId],
  );
  return rows
    .filter((row) => {
      if (!start && !end) return true;
      const day = String(row.created_at).slice(0, 10);
      if (start && day < start) return false;
      if (end && day > end) return false;
      return true;
    })
    .map((row) => ({
      id: Number(row.id),
      employeeId: row.employee_id == null ? null : Number(row.employee_id),
      timesheetId: row.timesheet_id == null ? null : Number(row.timesheet_id),
      action: row.action,
      originalValue: row.original_value,
      newValue: row.new_value,
      actorSub: row.actor_sub,
      actorName: row.actor_name,
      actorEmail: row.actor_email,
      proxyActorSub: row.proxy_actor_sub,
      proxyActorName: row.proxy_actor_name,
      editReason: row.edit_reason,
      createdAt: row.created_at,
    }));
}

export async function currentPayPeriod(companyId: number) {
  const company = await getCompanyProfile(companyId);
  const today = businessToday(company.timezone);
  return payPeriodFor(today, asPayFrequency(company.pay_schedule));
}

export async function loadAttestation(companyId: number, employeeId: number, start: string, end: string) {
  const rows = await sql<{
    id: number;
    status: string;
    note: string;
    attested_at: string;
  }>(
    `select id, status, note, attested_at::text as attested_at
     from timesheet_attestations
     where company_id = $1 and employee_id = $2 and period_start = $3 and period_end = $4`,
    [companyId, employeeId, start, end],
  );
  const row = rows[0];
  return row
    ? {
        id: Number(row.id),
        status: row.status,
        note: row.note,
        attestedAt: row.attested_at,
      }
    : null;
}

export async function submitAttestation(input: {
  viewer: CompanyViewer;
  discrepancy: boolean;
  note: unknown;
}) {
  if (input.viewer.employeeId == null) {
    throw new HttpError(400, "Link your staff record to attest your timesheet.");
  }
  const period = await currentPayPeriod(input.viewer.companyId);
  const note = optionalString(input.note, "Discrepancy note", 1000);
  if (input.discrepancy && !note) {
    throw new HttpError(400, "Describe the discrepancy before submitting.");
  }
  const status = input.discrepancy ? "Discrepancy Reported" : "Attested";
  const existing = await loadAttestation(input.viewer.companyId, input.viewer.employeeId, period.start, period.end);
  if (existing) {
    await sql(
      `update timesheet_attestations
       set status = $1, note = $2, attested_at = now()
       where id = $3 and company_id = $4`,
      [status, note, existing.id, input.viewer.companyId],
    );
  } else {
    await sql(
      `insert into timesheet_attestations (company_id, employee_id, period_start, period_end, status, note)
       values ($1, $2, $3, $4, $5, $6)`,
      [input.viewer.companyId, input.viewer.employeeId, period.start, period.end, status, note],
    );
  }
  await writeAudit({
    companyId: input.viewer.companyId,
    actorSub: input.viewer.sub,
    actorEmail: input.viewer.email,
    action: "timesheet_attestation",
    entityType: "employee",
    entityId: input.viewer.employeeId,
    newValues: { periodStart: period.start, periodEnd: period.end, status, note },
  });
  return {
    period,
    statement: ATTESTATION_STATEMENT,
    attestation: await loadAttestation(input.viewer.companyId, input.viewer.employeeId, period.start, period.end),
  };
}

export async function attestationMap(companyId: number, start: string, end: string) {
  const rows = await sql<{ employee_id: number; status: string; attested_at: string }>(
    `select employee_id, status, attested_at::text as attested_at
     from timesheet_attestations
     where company_id = $1 and period_start = $2 and period_end = $3`,
    [companyId, start, end],
  );
  return new Map(rows.map((row) => [Number(row.employee_id), { status: row.status, attestedAt: row.attested_at }]));
}

export async function recordPayrollApproval(input: {
  viewer: CompanyViewer;
  payRunId: number;
  start: string;
  end: string;
  signOffName: string;
  grossTotal: number;
  netTotal: number;
}) {
  await sql(
    `insert into payroll_approvals (
       company_id, pay_run_id, period_start, period_end, actor_sub, actor_name, actor_email,
       sign_off_name, gross_total, net_total
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      input.viewer.companyId,
      input.payRunId,
      input.start,
      input.end,
      input.viewer.sub,
      input.viewer.name,
      input.viewer.email,
      input.signOffName,
      input.grossTotal,
      input.netTotal,
    ],
  );
  await writeAudit({
    companyId: input.viewer.companyId,
    actorSub: input.viewer.sub,
    actorEmail: input.viewer.email,
    action: "payroll_employer_approval",
    entityType: "payroll",
    entityId: input.payRunId,
    newValues: {
      periodStart: input.start,
      periodEnd: input.end,
      actorName: input.viewer.name,
      signOffName: input.signOffName,
      grossTotal: input.grossTotal,
      netTotal: input.netTotal,
    },
  });
}

export function requirePayrollCertification(body: Record<string, unknown>, viewerName: string): string {
  if (body.certified !== true && body.certified !== "true") {
    throw new HttpError(400, "Check Employer Payroll Certification & Approval before finalizing payroll.");
  }
  const signOffName = requiredString(body.signOffName, "Sign-off name", 80);
  if (signOffName.toLowerCase() !== viewerName.trim().toLowerCase()) {
    throw new HttpError(400, "Type your name exactly as it appears on your account to sign off.");
  }
  return signOffName;
}
