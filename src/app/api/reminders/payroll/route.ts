import { sql } from "@/lib/db";
import { businessToday, payPeriodFor } from "@/lib/dates";
import { sendMail } from "@/lib/mail";
import { asPayFrequency } from "@/lib/pay-schedule";
import { paydayFor } from "@/lib/payroll";
import {
  buildEftpsReminderEmail,
  buildPrePaydayReminderEmail,
  findUpcomingReminderCandidates,
  type ReminderCompanyInput,
} from "@/lib/payroll-reminders";
import { requireSuperAdmin } from "@/lib/super-admin";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function hasCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") ?? "";
  return auth === `Bearer ${secret}`;
}

export async function POST(request: Request) {
  try {
    if (!hasCronSecret(request)) {
      const admin = await requireSuperAdmin(request);
      if (admin instanceof Response) return admin;
    }

    const url = new URL(request.url);
    const dryRun = url.searchParams.get("dryRun") === "1";

    const rows = await sql<{
      company_id: number;
      company_name: string;
      owner_email: string;
      pay_schedule: string | null;
      timezone: string | null;
      payday_offset_days: number | null;
    }>(
      `select distinct on (c.id)
              c.id as company_id,
              c.name as company_name,
              a.email as owner_email,
              c.pay_schedule,
              c.timezone,
              c.payday_offset_days
       from companies c
       join company_memberships m on m.company_id = c.id and m.role = 'admin'
       join accounts a on a.id = m.account_id
       where c.subscription_status in ('active', 'trialing') or c.billing_exempt = true
       order by c.id, m.id asc`,
    );

    const today = businessToday("America/Chicago");
    const companies: ReminderCompanyInput[] = rows.map((row) => {
      const freq = asPayFrequency(row.pay_schedule ?? "biweekly");
      const tz = row.timezone || "America/Chicago";
      const localToday = businessToday(tz);
      const period = payPeriodFor(localToday, freq);
      const payday = paydayFor(period.end, freq, Number(row.payday_offset_days ?? 5));
      return {
        companyId: row.company_id,
        companyName: row.company_name,
        ownerEmail: row.owner_email,
        paySchedule: freq,
        payday,
      };
    });

    const candidates = findUpcomingReminderCandidates(companies, today);
    let sent = 0;

    if (!dryRun) {
      for (const candidate of candidates) {
        const email =
          candidate.kind === "pre_payday"
            ? buildPrePaydayReminderEmail({ companyName: candidate.companyName, payday: candidate.targetDate })
            : buildEftpsReminderEmail({ companyName: candidate.companyName, dueDate: candidate.targetDate });
        const result = await sendMail({
          to: candidate.ownerEmail,
          subject: email.subject,
          text: email.text,
          html: email.html,
        }).catch(() => ({ status: "failed" as const }));
        if (result.status === "sent") sent += 1;
      }
    }

    return Response.json({ ok: true, today, candidates: candidates.length, sent, dryRun });
  } catch (error) {
    return jsonError(error);
  }
}
