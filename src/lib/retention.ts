import { sql } from "./db";

export type RetentionPurgeResult = {
  scanned: number;
  purged: number;
  companyIds: number[];
};

async function deleteCompanyRecords(companyId: number): Promise<void> {
  await sql("delete from employee_onboarding where company_id = $1", [companyId]);
  await sql("delete from hire_offers where company_id = $1", [companyId]);
  await sql(
    `delete from pay_stubs
     where pay_run_id in (select id from pay_runs where company_id = $1)
        or employee_id in (select id from employees where company_id = $1)`,
    [companyId],
  );
  await sql("delete from timesheets where employee_id in (select id from employees where company_id = $1)", [companyId]);
  await sql(
    `delete from shifts
     where employee_id in (select id from employees where company_id = $1)
        or department_id in (select id from departments where company_id = $1)`,
    [companyId],
  );
  await sql("delete from pto_requests where company_id = $1", [companyId]);
  await sql(
    "delete from employee_benefits where employee_id in (select id from employees where company_id = $1)",
    [companyId],
  );
  await sql(
    "delete from onboarding_tasks where employee_id in (select id from employees where company_id = $1)",
    [companyId],
  );
  await sql(
    "delete from candidates where opening_id in (select id from job_openings where company_id = $1)",
    [companyId],
  );
  await sql("update employees set role_id = null where company_id = $1", [companyId]);
  await sql("delete from employees where company_id = $1", [companyId]);
  await sql("delete from job_roles where company_id = $1", [companyId]);
  await sql("delete from job_openings where company_id = $1", [companyId]);
  await sql("delete from pay_runs where company_id = $1", [companyId]);
  await sql("delete from benefits where company_id = $1", [companyId]);
  await sql("delete from policies where company_id = $1", [companyId]);
  await sql("delete from departments where company_id = $1", [companyId]);
  await sql("delete from company_invites where company_id = $1", [companyId]);
  await sql("delete from company_specialists where company_id = $1", [companyId]);
  await sql("delete from firm_active_company where company_id = $1", [companyId]);
  await sql("delete from company_admins where company_id = $1", [companyId]);
  await sql("delete from companies where id = $1", [companyId]);
}

/**
 * Permanently deletes companies whose 90-day post-termination retention window has ended.
 * Live companies (deleted_at is null) are never touched. Pass confirm=true to run the purge.
 */
export async function purgeExpiredCompanies(options: { confirm: boolean; now?: Date } ): Promise<RetentionPurgeResult> {
  if (!options.confirm) {
    return { scanned: 0, purged: 0, companyIds: [] };
  }
  const cutoff = options.now ? options.now.toISOString() : null;
  const rows = cutoff
    ? await sql<{ id: number }>(
        `select id from companies
         where deleted_at is not null
           and retention_until is not null
           and retention_until < $1
         order by id`,
        [cutoff],
      )
    : await sql<{ id: number }>(
        `select id from companies
         where deleted_at is not null
           and retention_until is not null
           and retention_until < now()
         order by id`,
      );
  const companyIds: number[] = [];
  for (const row of rows) {
    await deleteCompanyRecords(row.id);
    companyIds.push(row.id);
  }
  return { scanned: rows.length, purged: companyIds.length, companyIds };
}
