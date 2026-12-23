import { csvCell } from "./csv";
import { businessToday } from "./dates";
import { sql } from "./db";
import { listEmployees } from "./queries";

export type W2ChecklistRow = {
  employeeId: number;
  employeeName: string;
  missingAddress: boolean;
  missingSsn: boolean;
  missingW4: boolean;
  missingDirectDeposit: boolean;
};

export async function w2ReadinessChecklist(companyId: number, year = businessToday().slice(0, 4)): Promise<W2ChecklistRow[]> {
  const [employees, rows, paidRows] = await Promise.all([
    listEmployees(companyId),
    sql<{
      employee_id: number;
      address_line1: string;
      city: string;
      state: string;
      postal_code: string;
      i9_ssn_last4: string;
      w4_filing_status: string;
      bank_account_last4: string;
    }>(
      `select e.id as employee_id, o.address_line1, o.city, o.state, o.postal_code, o.i9_ssn_last4, o.w4_filing_status,
              coalesce(nullif(o.bank_account_last4, ''), e.bank_last4) as bank_account_last4
       from employees e
       left join employee_onboarding o on o.employee_id = e.id
       where e.company_id = $1`,
      [companyId],
    ),
    sql<{ employee_id: number }>(
      `select distinct s.employee_id
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       where r.company_id = $1 and r.period_end >= $2 and r.period_end < $3`,
      [companyId, `${year}-01-01`, `${Number(year) + 1}-01-01`],
    ),
  ]);
  const byId = new Map(rows.map((row) => [row.employee_id, row]));
  const paidIds = new Set(paidRows.map((row) => row.employee_id));
  return employees
    .filter((employee) => (employee.status !== "inactive" && employee.status !== "terminated") || paidIds.has(employee.id))
    .map((employee) => {
      const row = byId.get(employee.id);
      return {
        employeeId: employee.id,
        employeeName: `${employee.firstName} ${employee.lastName}`,
        missingAddress: !row?.address_line1 || !row.city || !row.state || !row.postal_code,
        missingSsn: !row?.i9_ssn_last4,
        missingW4: !row?.w4_filing_status,
        missingDirectDeposit: !row?.bank_account_last4 && !employee.bankAccountLast4,
      };
    });
}

export async function yearEndSummaryCsv(companyId: number, year: string): Promise<string> {
  const rows = await sql<{
    employee_name: string;
    wages: string | number;
    federal: string | number;
    state: string | number;
    social_security: string | number;
    medicare: string | number;
    net_pay: string | number;
  }>(
    `select e.first_name || ' ' || e.last_name as employee_name,
            coalesce(sum(case when r.id is not null then s.gross_pay else 0 end), 0) as wages,
            coalesce(sum(case when r.id is not null then s.federal_withholding else 0 end), 0) as federal,
            coalesce(sum(case when r.id is not null then s.state_withholding else 0 end), 0) as state,
            coalesce(sum(case when r.id is not null then s.social_security else 0 end), 0) as social_security,
            coalesce(sum(case when r.id is not null then s.medicare else 0 end), 0) as medicare,
            coalesce(sum(case when r.id is not null then s.net_pay else 0 end), 0) as net_pay
     from employees e
     left join pay_stubs s on s.employee_id = e.id
     left join pay_runs r on r.id = s.pay_run_id and r.company_id = $1 and r.period_end >= $2 and r.period_end < $3
     where e.company_id = $1
     group by e.id, e.first_name, e.last_name
     order by e.last_name, e.first_name`,
    [companyId, `${year}-01-01`, `${Number(year) + 1}-01-01`],
  );
  const header = ["Employee", "Year", "Wages", "Federal", "State", "Social Security", "Medicare", "Net pay"];
  return [
    "Year-end wage and tax summary your CPA can use for W-2s. This is not an official IRS Form W-2.",
    header.join(","),
    ...rows.map((row) =>
      [
        row.employee_name,
        year,
        Number(row.wages).toFixed(2),
        Number(row.federal).toFixed(2),
        Number(row.state).toFixed(2),
        Number(row.social_security).toFixed(2),
        Number(row.medicare).toFixed(2),
        Number(row.net_pay).toFixed(2),
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}
