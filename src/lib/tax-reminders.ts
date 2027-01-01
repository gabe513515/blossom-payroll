import { sql } from "./db";
import { determineDepositSchedule } from "./eftps-schedule";
import { brandedEmailHtml, escapeHtml } from "./email-template";
import { sendMail } from "./mail";
import { resolveCompanyOwnerEmail } from "./owner-payroll-reports-email";
import { buildTaxDeadlineCalendar, findDeadlinesDueForReminder, type TaxDeadlineItem } from "./tax-calendar";

export const TAX_REMINDER_KIND = "tax_deadline_reminder";

export type TaxReminderDispatchResult = {
  ok: true;
  today: string;
  resendConfigured: boolean;
  companiesChecked: number;
  due: number;
  sent: number;
  skippedAlreadySent: number;
  skippedNotConfigured: number;
  skippedNoOwnerEmail: number;
  sentDeadlines: Array<{ companyId: number; key: string; dueDate: string; recipient: string }>;
};

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

async function claimTaxReminder(companyId: number, stepKey: string, recipient: string): Promise<boolean> {
  const rows = await sql<{ id: number }>(
    `insert into notification_send_log (company_id, kind, step_key, recipient)
     values ($1, $2, $3, $4)
     on conflict (company_id, kind, step_key) do nothing
     returning id`,
    [companyId, TAX_REMINDER_KIND, stepKey, recipient],
  );
  return rows.length > 0;
}

async function releaseTaxReminder(companyId: number, stepKey: string): Promise<void> {
  await sql(
    "delete from notification_send_log where company_id = $1 and kind = $2 and step_key = $3",
    [companyId, TAX_REMINDER_KIND, stepKey],
  );
}

export function buildTaxDeadlineReminderEmail(input: {
  companyName: string;
  deadline: TaxDeadlineItem;
}): { subject: string; text: string; html: string } {
  const d = input.deadline;
  const urgency =
    d.daysUntil === 0
      ? "due today"
      : d.daysUntil === 1
        ? "due tomorrow"
        : `due in ${d.daysUntil} days`;
  const subject = `Tax Deadline Reminder (${urgency}): ${d.title} — ${d.dueDate}`;
  const text = [
    `Hello ${input.companyName},`,
    "",
    `This is an automated Blossom Payroll reminder that your ${d.title} (${d.authority}) is ${urgency} on ${d.dueDate}.`,
    "",
    d.description,
    `Next step: ${d.actionHint}`,
    "",
    "Open Payroll -> Tax Deadline Calendar in Blossom Payroll to view your full schedule and export tax reports.",
  ].join("\n");

  const html = brandedEmailHtml({
    title: `Tax Deadline Reminder: ${d.title}`,
    bodyHtml: `<p style="margin:0 0 12px">Your upcoming <strong>${escapeHtml(d.authority)}</strong> payroll tax deadline for <strong>${escapeHtml(input.companyName)}</strong> is <strong>${escapeHtml(urgency)}</strong> (<strong>${escapeHtml(d.dueDate)}</strong>).</p>
<p style="margin:0 0 12px">${escapeHtml(d.description)}</p>
<p style="margin:0;padding:12px 14px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;color:#1e3a8a"><strong>Next step:</strong> ${escapeHtml(d.actionHint)}</p>`,
  });
  return { subject, text, html };
}

export async function getCompanyTaxCalendarData(companyId: number, today: string, lookaheadDays = 180) {
  const company = (
    await sql<{ id: number; name: string; tax_state: string }>(
      "select id, name, tax_state from companies where id = $1",
      [companyId],
    )
  )[0];
  if (!company) return null;

  const recentRuns = await sql<{ pay_date: string; tax_liability: string | number }>(
    `select coalesce(r.pay_date::text, r.period_end::text) as pay_date,
            coalesce(sum(s.federal_withholding + (s.social_security * 2) + (s.medicare * 2) + coalesce(s.additional_medicare, 0)), 0) as tax_liability
     from pay_runs r
     left join pay_stubs s on s.pay_run_id = r.id
     where r.company_id = $1 and r.status <> 'voided'
     group by r.id, r.pay_date, r.period_end
     order by coalesce(r.pay_date::text, r.period_end::text) desc
     limit 12`,
    [companyId],
  );

  const annualLiability = recentRuns.reduce((sum, r) => sum + Number(r.tax_liability ?? 0), 0);
  const depositSchedule = determineDepositSchedule(annualLiability);

  const deadlines = buildTaxDeadlineCalendar({
    today,
    taxState: company.tax_state || "TX",
    depositSchedule,
    recentPayDates: recentRuns.map((r) => ({
      payDate: String(r.pay_date).slice(0, 10),
      depositAmount: Number(r.tax_liability ?? 0),
    })),
    lookaheadDays,
  });

  const sentRows = await sql<{ step_key: string; sent_at: string; recipient: string }>(
    `select step_key, sent_at::text as sent_at, recipient
     from notification_send_log
     where company_id = $1 and kind = $2
     order by sent_at desc
     limit 50`,
    [companyId, TAX_REMINDER_KIND],
  );

  return {
    company,
    depositSchedule,
    deadlines,
    sentKeys: new Set(sentRows.map((r) => r.step_key)),
    recentSent: sentRows,
  };
}

export async function dispatchTaxReminders(input: {
  today: string;
  companyId?: number;
  leadDays?: number;
  dryRun?: boolean;
}): Promise<TaxReminderDispatchResult> {
  const leadDays = Math.max(0, Math.min(30, input.leadDays ?? 3));
  const dryRun = Boolean(input.dryRun);
  const resendConfigured = isResendConfigured();

  const companies = input.companyId
    ? await sql<{ id: number; name: string }>(
        "select id, name from companies where id = $1",
        [input.companyId],
      )
    : await sql<{ id: number; name: string }>(
        "select id, name from companies where subscription_status in ('active', 'trialing') or billing_exempt = true",
      );

  let due = 0;
  let sent = 0;
  let skippedAlreadySent = 0;
  let skippedNotConfigured = 0;
  let skippedNoOwnerEmail = 0;
  const sentDeadlines: Array<{ companyId: number; key: string; dueDate: string; recipient: string }> = [];

  for (const company of companies) {
    const cal = await getCompanyTaxCalendarData(company.id, input.today, Math.max(leadDays + 7, 30));
    if (!cal) continue;
    const dueDeadlines = findDeadlinesDueForReminder(cal.deadlines, leadDays);
    due += dueDeadlines.length;
    if (dueDeadlines.length === 0) continue;

    if (!resendConfigured) {
      skippedNotConfigured += dueDeadlines.length;
      continue;
    }

    const owner = await resolveCompanyOwnerEmail(company.id);
    if (!owner.email) {
      skippedNoOwnerEmail += dueDeadlines.length;
      continue;
    }

    for (const deadline of dueDeadlines) {
      if (cal.sentKeys.has(deadline.key)) {
        skippedAlreadySent += 1;
        continue;
      }
      if (dryRun) {
        continue;
      }
      const claimed = await claimTaxReminder(company.id, deadline.key, owner.email);
      if (!claimed) {
        skippedAlreadySent += 1;
        continue;
      }
      const email = buildTaxDeadlineReminderEmail({ companyName: company.name, deadline });
      const result = await sendMail({
        to: owner.email,
        subject: email.subject,
        text: email.text,
        html: email.html,
      }).catch(() => ({ status: "failed" as const }));

      if (result.status === "sent") {
        sent += 1;
        sentDeadlines.push({
          companyId: company.id,
          key: deadline.key,
          dueDate: deadline.dueDate,
          recipient: owner.email,
        });
      } else {
        await releaseTaxReminder(company.id, deadline.key);
        if (result.status === "preview") {
          skippedNotConfigured += 1;
        }
      }
    }
  }

  return {
    ok: true,
    today: input.today,
    resendConfigured,
    companiesChecked: companies.length,
    due,
    sent,
    skippedAlreadySent,
    skippedNotConfigured,
    skippedNoOwnerEmail,
    sentDeadlines,
  };
}
