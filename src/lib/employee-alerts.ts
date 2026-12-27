import { sql } from "./db";
import { HttpError } from "./validate";

export type EmployeeAlert = {
  id: number;
  employeeId: number;
  fromName: string;
  subject: string;
  alertType: string;
  detail: string;
  read: boolean;
  createdAt: string;
};

type AlertRow = {
  id: number;
  employee_id: number;
  from_name: string;
  subject: string;
  alert_type: string;
  detail: string;
  read_at: string | null;
  created_at: string;
};

function mapAlert(row: AlertRow): EmployeeAlert {
  return {
    id: Number(row.id),
    employeeId: Number(row.employee_id),
    fromName: row.from_name,
    subject: row.subject,
    alertType: row.alert_type,
    detail: row.detail,
    read: Boolean(row.read_at),
    createdAt: String(row.created_at),
  };
}

export async function createScheduleChangeAlert(input: {
  companyId: number;
  employeeId: number;
  fromName: string;
  detail: string;
}) {
  const rows = await sql<{ id: number; created_at: string }>(
    `insert into employee_alerts (company_id, employee_id, from_name, subject, alert_type, detail)
     values ($1, $2, $3, 'Employee Schedule Change', 'Alert', $4)
     returning id, created_at::text as created_at`,
    [input.companyId, input.employeeId, input.fromName || "System", input.detail],
  );
  return {
    id: Number(rows[0]?.id ?? 0),
    createdAt: String(rows[0]?.created_at ?? new Date().toISOString()),
  };
}

export function scheduleChangeDetail(input: {
  action: "added" | "updated" | "removed" | "reassigned";
  date: string;
  startTime: string;
  endTime: string;
  previousDate?: string;
  previousStart?: string;
  previousEnd?: string;
}) {
  const when = `${input.date} ${input.startTime}–${input.endTime}`;
  if (input.action === "added") return `Shift added on ${when}.`;
  if (input.action === "removed") return `Shift removed on ${when}.`;
  if (input.action === "reassigned") return `Shift reassigned for ${when}.`;
  const previous = `${input.previousDate ?? input.date} ${input.previousStart ?? input.startTime}–${input.previousEnd ?? input.endTime}`;
  return `Shift changed from ${previous} to ${when}.`;
}

export async function listCompanyScheduleAlerts(companyId: number) {
  const rows = await sql<AlertRow & { employee_name: string }>(
    `select a.id, a.employee_id, a.from_name, a.subject, a.alert_type, a.detail,
            a.read_at::text as read_at, a.created_at::text as created_at,
            e.first_name || ' ' || e.last_name as employee_name
     from employee_alerts a
     join employees e on e.id = a.employee_id
     where a.company_id = $1 and a.dismissed_at is null and a.subject = 'Employee Schedule Change'
     order by a.created_at desc, a.id desc
     limit 50`,
    [companyId],
  );
  const alerts = rows.map((row) => ({ ...mapAlert(row), employeeName: row.employee_name }));
  return {
    unreadCount: alerts.filter((alert) => !alert.read).length,
    alerts,
  };
}

export async function listEmployeeAlerts(companyId: number, employeeId: number) {
  const rows = await sql<AlertRow>(
    `select id, employee_id, from_name, subject, alert_type, detail,
            read_at::text as read_at, created_at::text as created_at
     from employee_alerts
     where company_id = $1 and employee_id = $2 and dismissed_at is null
     order by created_at desc, id desc`,
    [companyId, employeeId],
  );
  const alerts = rows.map(mapAlert);
  return {
    unreadCount: alerts.filter((alert) => !alert.read).length,
    alerts,
  };
}

export async function setEmployeeAlertRead(companyId: number, employeeId: number, alertId: number, read: boolean) {
  const rows = await sql<{ id: number }>(
    `select id from employee_alerts
     where id = $1 and company_id = $2 and employee_id = $3 and dismissed_at is null`,
    [alertId, companyId, employeeId],
  );
  if (!rows[0]) throw new HttpError(404, "Alert was not found.");
  await sql(
    `update employee_alerts set read_at = $1 where id = $2 and company_id = $3 and employee_id = $4`,
    [read ? new Date().toISOString() : null, alertId, companyId, employeeId],
  );
  return listEmployeeAlerts(companyId, employeeId);
}

export async function dismissEmployeeAlert(companyId: number, employeeId: number, alertId: number) {
  const rows = await sql<{ id: number }>(
    `select id from employee_alerts
     where id = $1 and company_id = $2 and employee_id = $3 and dismissed_at is null`,
    [alertId, companyId, employeeId],
  );
  if (!rows[0]) throw new HttpError(404, "Alert was not found.");
  await sql(
    `update employee_alerts set dismissed_at = now(), read_at = coalesce(read_at, now())
     where id = $1 and company_id = $2 and employee_id = $3`,
    [alertId, companyId, employeeId],
  );
  return listEmployeeAlerts(companyId, employeeId);
}
