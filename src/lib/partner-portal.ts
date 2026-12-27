import { writeAudit } from "./audit";
import { currentPayPeriod } from "./compliance";
import { sql } from "./db";
import { listSpecialistCompanies } from "./tenant";
import { HttpError, optionalString, requiredString } from "./validate";

export type PartnerClientSummary = {
  companyId: number;
  name: string;
  paySchedule: string;
  nextPayRunDate: string;
  activeEmployees: number;
  pendingTimesheetApprovals: number;
  complianceReadinessPercent: number;
  readinessItems: {
    hasEin: boolean;
    hasLegalAddress: boolean;
    hasEmployees: boolean;
    hasPaySchedule: boolean;
    hasRecentPayroll: boolean;
  };
};

export type PartnerReferralRecord = {
  id: number;
  clientName: string;
  contactEmail: string;
  employeeEstimate: number;
  currentProvider: string;
  stage: "invited" | "onboarding" | "parallel_run" | "live";
  notes: string;
  createdAt: string;
};

export async function loadPartnerPortalDashboard(firmSub: string, firmEmail: string): Promise<{
  clients: PartnerClientSummary[];
  totals: {
    totalClients: number;
    totalActiveEmployees: number;
    totalPendingTimesheets: number;
    averageCompliancePercent: number;
  };
  referrals: PartnerReferralRecord[];
}> {
  // Strictly tenant-isolated: ONLY companies explicitly assigned to this specialist.
  const assigned = await listSpecialistCompanies(firmSub, firmEmail);
  const clients: PartnerClientSummary[] = [];

  for (const company of assigned) {
    const [profileRows, empRows, pendingRows, runRows, period] = await Promise.all([
      sql<{ ein: string; legal_address: string; pay_schedule: string }>(
        "select coalesce(ein, '') as ein, coalesce(legal_address, '') as legal_address, coalesce(pay_schedule, 'biweekly') as pay_schedule from companies where id = $1",
        [company.id],
      ),
      sql<{ cnt: number }>(
        "select count(*) as cnt from employees where company_id = $1 and status = 'active'",
        [company.id],
      ),
      sql<{ cnt: number }>(
        "select count(*) as cnt from timesheets t join employees e on e.id = t.employee_id where e.company_id = $1 and t.status = 'pending'",
        [company.id],
      ),
      sql<{ cnt: number }>(
        "select count(*) as cnt from pay_runs where company_id = $1",
        [company.id],
      ),
      currentPayPeriod(company.id),
    ]);

    const profile = profileRows[0];
    const activeEmployees = Number(empRows[0]?.cnt ?? 0);
    const pendingTimesheetApprovals = Number(pendingRows[0]?.cnt ?? 0);
    const hasEin = Boolean(profile?.ein?.trim());
    const hasLegalAddress = Boolean(profile?.legal_address?.trim());
    const hasEmployees = activeEmployees > 0;
    const hasPaySchedule = Boolean(profile?.pay_schedule?.trim());
    const hasRecentPayroll = Number(runRows[0]?.cnt ?? 0) > 0;

    const checks = [hasEin, hasLegalAddress, hasEmployees, hasPaySchedule, hasRecentPayroll];
    const complianceReadinessPercent = Math.round(
      (checks.filter(Boolean).length / checks.length) * 100,
    );

    clients.push({
      companyId: company.id,
      name: company.name,
      paySchedule: profile?.pay_schedule || "biweekly",
      nextPayRunDate: period.end,
      activeEmployees,
      pendingTimesheetApprovals,
      complianceReadinessPercent,
      readinessItems: {
        hasEin,
        hasLegalAddress,
        hasEmployees,
        hasPaySchedule,
        hasRecentPayroll,
      },
    });
  }

  const refRows = await sql<{
    id: number;
    client_name: string;
    contact_email: string;
    employee_estimate: number;
    current_provider: string;
    stage: string;
    notes: string;
    created_at: string;
  }>(
    `select id, client_name, contact_email, employee_estimate, current_provider, stage, notes, created_at::text as created_at
     from partner_referrals
     where firm_sub = $1
     order by id desc
     limit 50`,
    [firmSub],
  );

  const referrals: PartnerReferralRecord[] = refRows.map((r) => ({
    id: Number(r.id),
    clientName: r.client_name,
    contactEmail: r.contact_email,
    employeeEstimate: Number(r.employee_estimate),
    currentProvider: r.current_provider,
    stage: (["invited", "onboarding", "parallel_run", "live"].includes(r.stage) ? r.stage : "invited") as PartnerReferralRecord["stage"],
    notes: r.notes,
    createdAt: r.created_at,
  }));

  const totalClients = clients.length;
  const totalActiveEmployees = clients.reduce((s, c) => s + c.activeEmployees, 0);
  const totalPendingTimesheets = clients.reduce((s, c) => s + c.pendingTimesheetApprovals, 0);
  const averageCompliancePercent =
    totalClients === 0
      ? 0
      : Math.round(clients.reduce((s, c) => s + c.complianceReadinessPercent, 0) / totalClients);

  return {
    clients,
    totals: {
      totalClients,
      totalActiveEmployees,
      totalPendingTimesheets,
      averageCompliancePercent,
    },
    referrals,
  };
}

export async function createPartnerReferral(
  firmSub: string,
  firmEmail: string,
  body: Record<string, unknown>,
) {
  const clientName = requiredString(body.clientName, "Client company name", 120);
  const contactEmail = optionalString(body.contactEmail, "Contact email", 160).toLowerCase();
  const employeeEstimateRaw = Number(body.employeeEstimate ?? 10);
  if (!Number.isFinite(employeeEstimateRaw) || employeeEstimateRaw < 1 || employeeEstimateRaw > 10000) {
    throw new HttpError(400, "Employee estimate must be between 1 and 10,000.");
  }
  const currentProvider = optionalString(body.currentProvider, "Current payroll setup", 80);
  const notes = optionalString(body.notes, "Notes", 400);

  const inserted = await sql<{ id: number }>(
    `insert into partner_referrals (firm_sub, client_name, contact_email, employee_estimate, current_provider, notes)
     values ($1, $2, $3, $4, $5, $6)
     returning id`,
    [firmSub, clientName, contactEmail, Math.round(employeeEstimateRaw), currentProvider, notes],
  );
  const id = Number(inserted[0].id);
  await writeAudit({
    companyId: null,
    actorSub: firmSub,
    actorEmail: firmEmail,
    action: "partner.referral_created",
    entityType: "partner_referral",
    entityId: id,
    newValues: { clientName, contactEmail, employeeEstimate: Math.round(employeeEstimateRaw) },
  });
  return id;
}

export async function updatePartnerReferralStage(
  firmSub: string,
  firmEmail: string,
  referralId: number,
  stage: "invited" | "onboarding" | "parallel_run" | "live",
) {
  const existing = await sql<{ id: number; stage: string }>(
    "select id, stage from partner_referrals where id = $1 and firm_sub = $2",
    [referralId, firmSub],
  );
  if (!existing[0]) throw new HttpError(404, "Referral was not found.");
  await sql("update partner_referrals set stage = $1 where id = $2 and firm_sub = $3", [
    stage,
    referralId,
    firmSub,
  ]);
  await writeAudit({
    companyId: null,
    actorSub: firmSub,
    actorEmail: firmEmail,
    action: "partner.referral_stage_updated",
    entityType: "partner_referral",
    entityId: referralId,
    oldValues: { stage: existing[0].stage },
    newValues: { stage },
  });
}
