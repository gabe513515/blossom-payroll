import { addDays } from "./dates";
import { sql } from "./db";
import { csvCell } from "./csv";
import { isCheckConfigured } from "./check-payroll";

export async function enqueueNewHireReport(input: {
  companyId: number;
  employeeId: number;
  hireDate: string;
  state: string;
}): Promise<void> {
  const due = addDays(input.hireDate, 20);
  await sql(
    `insert into new_hire_reports (company_id, employee_id, hire_date, due_date, status, state)
     values ($1, $2, $3, $4, 'pending', $5)`,
    [input.companyId, input.employeeId, input.hireDate, due, input.state.trim().toUpperCase()],
  );
}

export async function listNewHireQueue(companyId: number) {
  return sql<{
    id: number;
    employee_id: number;
    employee_name: string;
    hire_date: string;
    due_date: string;
    status: string;
    state: string;
  }>(
    `select r.id, r.employee_id, e.first_name || ' ' || e.last_name as employee_name,
            r.hire_date, r.due_date, r.status, r.state
     from new_hire_reports r
     join employees e on e.id = r.employee_id
     where r.company_id = $1
     order by r.due_date, r.id`,
    [companyId],
  );
}

export async function exportNewHireReport(companyId: number, state: string): Promise<string> {
  const rows = await listNewHireQueue(companyId);
  const header = ["State", "Employee", "Hire date", "Due date", "Status"].map(csvCell).join(",");
  const body = rows
    .filter((row) => !state || row.state === state.toUpperCase())
    .map((row) => [row.state, row.employee_name, row.hire_date, row.due_date, row.status].map(csvCell).join(","));
  if (isCheckConfigured()) {
    await sql("update new_hire_reports set check_synced_at = now() where company_id = $1 and status = 'pending'", [companyId]);
  }
  await sql("update new_hire_reports set status = 'exported', exported_at = now() where company_id = $1 and status = 'pending'", [companyId]);
  return [header, ...body].join("\n");
}

export async function workersCompExport(companyId: number, year: number): Promise<string> {
  const rows = await sql<{ class_code: string; wages: string | number; employee_name: string }>(
    `select coalesce(nullif(e.workers_comp_class, ''), '8810') as class_code,
            coalesce(sum(s.gross_pay), 0) as wages,
            e.first_name || ' ' || e.last_name as employee_name
     from employees e
     left join pay_stubs s on s.employee_id = e.id
     left join pay_runs r on r.id = s.pay_run_id and r.period_end >= $2 and r.period_end < $3
     where e.company_id = $1
     group by e.id, e.workers_comp_class, e.first_name, e.last_name
     order by class_code, employee_name`,
    [companyId, `${year}-01-01`, `${year + 1}-01-01`],
  );
  const header = ["Class code", "Employee", "Payroll"].map(csvCell).join(",");
  return [header, ...rows.map((row) => [row.class_code, row.employee_name, Number(row.wages).toFixed(2)].map(csvCell).join(","))].join("\n");
}
