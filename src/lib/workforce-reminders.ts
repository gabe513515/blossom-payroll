import { sql } from "./db";
import { addDays, businessToday, paidHours } from "./dates";
import { brandedEmailHtml, escapeHtml } from "./email-template";
import { mailConfigured, sendMail } from "./mail";
import { SITE_URL } from "./site";

export type WorkforceReminderKind =
  | "missed_clock_out"
  | "unapproved_timesheet"
  | "upcoming_shift"
  | "overtime_warning";

export type WorkforceReminderCandidate = {
  companyId: number;
  companyName: string;
  employeeId: number;
  employeeName: string;
  employeeEmail: string;
  kind: WorkforceReminderKind;
  reminderKey: string;
  subject: string;
  detail: string;
};

export type WorkforceReminderDispatchSummary = {
  now: string;
  dryRun: boolean;
  mailConfigured: boolean;
  detected: number;
  sent: number;
  skippedDuplicate: number;
  emailsSent: number;
  emailsSkipped: number;
  countsByKind: Record<WorkforceReminderKind, number>;
  items: WorkforceReminderCandidate[];
};

const OPEN_PUNCH_TYPES = new Set(["clock_in", "meal_start", "meal_end", "break_start", "break_end"]);

function startOfWorkweek(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0 = Sunday
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

function parseShiftTimestampMs(shiftDate: string, startTime: string): number | null {
  const datePart = shiftDate.slice(0, 10);
  const timePart = startTime.slice(0, 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart) || !/^\d{2}:\d{2}$/.test(timePart)) return null;
  const parsed = Date.parse(`${datePart}T${timePart}:00Z`);
  return Number.isNaN(parsed) ? null : parsed;
}

export async function detectWorkforceReminders(input?: {
  now?: Date;
  companyId?: number;
}): Promise<WorkforceReminderCandidate[]> {
  const now = input?.now ?? new Date();
  const nowMs = now.getTime();
  const today = input?.now ? now.toISOString().slice(0, 10) : businessToday();
  const tomorrow = addDays(today, 1);
  const dayAfter = addDays(today, 2);
  const weekStart = startOfWorkweek(today);
  const weekEnd = addDays(weekStart, 6);

  const companies = input?.companyId
    ? await sql<{ id: number; name: string }>("select id, name from companies where id = $1", [input.companyId])
    : await sql<{ id: number; name: string }>("select id, name from companies order by id asc");

  const candidates: WorkforceReminderCandidate[] = [];

  for (const company of companies) {
    const companyId = Number(company.id);
    const companyName = company.name;

    // 1. Missed clock-outs: employees whose latest punch is NOT clock_out and has been open > 12h.
    const punches = await sql<{
      employee_id: number;
      employee_name: string;
      employee_email: string;
      punch_type: string;
      punched_at: string;
      work_date: string;
    }>(
      `select tp.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
              tp.punch_type, tp.punched_at::text as punched_at, tp.work_date::text as work_date
       from time_punches tp
       join employees e on e.id = tp.employee_id
       where tp.company_id = $1 and e.status = 'active'
       order by tp.employee_id asc, tp.punched_at desc, tp.id desc`,
      [companyId],
    );

    const latestByEmployee = new Map<number, (typeof punches)[number]>();
    for (const row of punches) {
      const empId = Number(row.employee_id);
      if (!latestByEmployee.has(empId)) latestByEmployee.set(empId, row);
    }

    for (const [empId, row] of latestByEmployee) {
      if (!OPEN_PUNCH_TYPES.has(row.punch_type)) continue;
      const punchedMs = Date.parse(row.punched_at);
      if (Number.isNaN(punchedMs)) continue;
      const hoursOpen = (nowMs - punchedMs) / (60 * 60 * 1000);
      if (hoursOpen > 12) {
        const rounded = Math.round(hoursOpen * 10) / 10;
        const workDate = row.work_date.slice(0, 10);
        candidates.push({
          companyId,
          companyName,
          employeeId: empId,
          employeeName: row.employee_name,
          employeeEmail: row.employee_email,
          kind: "missed_clock_out",
          reminderKey: `missed_clock_out:${empId}:${workDate}`,
          subject: "Missed Clock-Out Reminder",
          detail: `You have been clocked in since ${workDate} (${rounded} hours open). Please clock out or contact your manager to fix your punch.`,
        });
      }
    }

    // 2. Unapproved or denied timesheets (status pending/flagged or authorization_status pending/rejected).
    const unapproved = await sql<{
      id: number;
      employee_id: number;
      employee_name: string;
      employee_email: string;
      work_date: string;
      status: string;
      authorization_status: string;
    }>(
      `select t.id, t.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
              t.work_date::text as work_date, t.status, coalesce(t.authorization_status, 'pending') as authorization_status
       from timesheets t
       join employees e on e.id = t.employee_id
       where e.company_id = $1 and e.status = 'active'
         and (t.status in ('pending', 'flagged') or coalesce(t.authorization_status, 'pending') in ('pending', 'rejected'))
       order by t.work_date desc, t.id desc
       limit 200`,
      [companyId],
    );

    for (const row of unapproved) {
      const empId = Number(row.employee_id);
      const workDate = row.work_date.slice(0, 10);
      const denied = row.status === "flagged" || row.authorization_status === "rejected";
      candidates.push({
        companyId,
        companyName,
        employeeId: empId,
        employeeName: row.employee_name,
        employeeEmail: row.employee_email,
        kind: "unapproved_timesheet",
        reminderKey: `unapproved_timesheet:${row.id}:${denied ? "denied" : "pending"}`,
        subject: denied ? "Timesheet Denied — Action Needed" : "Unapproved Timesheet Reminder",
        detail: denied
          ? `Your timesheet for ${workDate} was marked denied/flagged. Review your hours with your manager before payroll runs.`
          : `Your timesheet for ${workDate} is still pending approval before payroll runs.`,
      });
    }

    // 3. Shifts starting within the next 24 hours.
    const shifts = await sql<{
      id: number;
      employee_id: number;
      employee_name: string;
      employee_email: string;
      shift_date: string;
      start_time: string;
      end_time: string;
    }>(
      `select s.id, s.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
              s.shift_date::text as shift_date, s.start_time::text as start_time, s.end_time::text as end_time
       from shifts s
       join employees e on e.id = s.employee_id
       where e.company_id = $1 and e.status = 'active'
         and s.shift_date >= $2 and s.shift_date <= $3
       order by s.shift_date asc, s.start_time asc`,
      [companyId, today, dayAfter],
    );

    for (const row of shifts) {
      const shiftStartMs = parseShiftTimestampMs(row.shift_date, row.start_time);
      if (shiftStartMs == null) continue;
      const diffHours = (shiftStartMs - nowMs) / (60 * 60 * 1000);
      if (diffHours >= 0 && diffHours <= 24) {
        const empId = Number(row.employee_id);
        const shiftDate = row.shift_date.slice(0, 10);
        const startShort = row.start_time.slice(0, 5);
        const endShort = row.end_time.slice(0, 5);
        candidates.push({
          companyId,
          companyName,
          employeeId: empId,
          employeeName: row.employee_name,
          employeeEmail: row.employee_email,
          kind: "upcoming_shift",
          reminderKey: `upcoming_shift:${row.id}:${shiftDate}`,
          subject: `Upcoming Shift Reminder (${shiftDate})`,
          detail: `You are scheduled to work ${shiftDate} from ${startShort} to ${endShort} at ${companyName}.`,
        });
      }
    }

    // 4. Overtime warning: employees at >= 36 hours in the current workweek.
    const weekSheets = await sql<{
      employee_id: number;
      employee_name: string;
      employee_email: string;
      clock_in: string;
      clock_out: string;
      break_minutes: number;
    }>(
      `select t.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
              t.clock_in::text as clock_in, t.clock_out::text as clock_out, t.break_minutes
       from timesheets t
       join employees e on e.id = t.employee_id
       where e.company_id = $1 and e.status = 'active'
         and t.work_date >= $2 and t.work_date <= $3`,
      [companyId, weekStart, weekEnd],
    );

    const hoursByEmployee = new Map<
      number,
      { name: string; email: string; hours: number }
    >();
    for (const row of weekSheets) {
      const empId = Number(row.employee_id);
      const hrs = paidHours(row.clock_in.slice(0, 5), row.clock_out.slice(0, 5), Number(row.break_minutes ?? 0));
      const existing = hoursByEmployee.get(empId) ?? {
        name: row.employee_name,
        email: row.employee_email,
        hours: 0,
      };
      existing.hours += hrs;
      hoursByEmployee.set(empId, existing);
    }

    for (const [empId, info] of hoursByEmployee) {
      if (info.hours >= 36) {
        const rounded = Math.round(info.hours * 100) / 100;
        candidates.push({
          companyId,
          companyName,
          employeeId: empId,
          employeeName: info.name,
          employeeEmail: info.email,
          kind: "overtime_warning",
          reminderKey: `overtime_warning:${empId}:${weekStart}`,
          subject: "Overtime Threshold Warning (36+ hrs)",
          detail: `${info.name} has logged ${rounded} hours for the workweek starting ${weekStart} (approaching or past 40-hour overtime).`,
        });
      }
    }
    void tomorrow;
  }

  return candidates;
}

export async function dispatchWorkforceReminders(input?: {
  now?: Date;
  companyId?: number;
  dryRun?: boolean;
}): Promise<WorkforceReminderDispatchSummary> {
  const now = input?.now ?? new Date();
  const dryRun = Boolean(input?.dryRun);
  const candidates = await detectWorkforceReminders({ now, companyId: input?.companyId });
  const canEmail = mailConfigured();

  const countsByKind: Record<WorkforceReminderKind, number> = {
    missed_clock_out: 0,
    unapproved_timesheet: 0,
    upcoming_shift: 0,
    overtime_warning: 0,
  };
  for (const c of candidates) countsByKind[c.kind] += 1;

  let sent = 0;
  let skippedDuplicate = 0;
  let emailsSent = 0;
  let emailsSkipped = 0;

  const portalUrl = `${SITE_URL.replace(/\/+$/, "")}/notifications`;

  for (const item of candidates) {
    const existing = await sql<{ id: number }>(
      "select id from workforce_reminder_log where company_id = $1 and reminder_key = $2",
      [item.companyId, item.reminderKey],
    );
    if (existing.length > 0) {
      skippedDuplicate += 1;
      continue;
    }

    if (dryRun) {
      sent += 1;
      if (!canEmail) emailsSkipped += 1;
      continue;
    }

    // 1. In-app notification inbox (employee_alerts)
    await sql(
      `insert into employee_alerts (company_id, employee_id, from_name, subject, alert_type, detail)
       values ($1, $2, $3, $4, $5, $6)`,
      [item.companyId, item.employeeId, "Blossom Payroll", item.subject, "Reminder", item.detail],
    );

    // 2. Optional Resend email (skip quietly when Resend is not configured)
    let emailStatus = "skipped";
    if (canEmail && item.employeeEmail) {
      try {
        const html = brandedEmailHtml({
          title: item.subject,
          bodyHtml: [
            `<p style="margin:0 0 12px;">Hi ${escapeHtml(item.employeeName)},</p>`,
            `<p style="margin:0 0 16px;">${escapeHtml(item.detail)}</p>`,
            `<p style="margin:0;"><a href="${escapeHtml(portalUrl)}" style="display:inline-block;background:#1e40af;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:999px;">View in Blossom Payroll</a></p>`,
          ].join(""),
        });
        const res = await sendMail({
          to: item.employeeEmail,
          subject: `[${item.companyName}] ${item.subject}`,
          text: `Hi ${item.employeeName},\n\n${item.detail}\n\nOpen Blossom Payroll: ${portalUrl}\n`,
          html,
        });
        if (res.status === "sent") {
          emailStatus = "sent";
          emailsSent += 1;
        } else {
          emailStatus = res.status;
          emailsSkipped += 1;
        }
      } catch {
        emailStatus = "failed";
        emailsSkipped += 1;
      }
    } else {
      emailsSkipped += 1;
    }

    // 3. Record dedup log
    await sql(
      `insert into workforce_reminder_log
         (company_id, employee_id, reminder_type, reminder_key, channel, subject, detail, email_status)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        item.companyId,
        item.employeeId,
        item.kind,
        item.reminderKey,
        emailStatus === "sent" ? "in_app+email" : "in_app",
        item.subject,
        item.detail,
        emailStatus,
      ],
    );
    sent += 1;
  }

  return {
    now: now.toISOString(),
    dryRun,
    mailConfigured: canEmail,
    detected: candidates.length,
    sent,
    skippedDuplicate,
    emailsSent,
    emailsSkipped,
    countsByKind,
    items: candidates,
  };
}

export async function listRecentWorkforceReminders(companyId: number, limit = 50) {
  return sql<{
    id: number;
    employee_id: number | null;
    reminder_type: string;
    reminder_key: string;
    channel: string;
    subject: string;
    detail: string;
    email_status: string;
    created_at: string;
  }>(
    `select id, employee_id, reminder_type, reminder_key, channel, subject, detail, email_status,
            created_at::text as created_at
     from workforce_reminder_log
     where company_id = $1
     order by id desc
     limit $2`,
    [companyId, limit],
  );
}
