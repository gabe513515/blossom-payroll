import { sql } from "@/lib/db";
import { businessToday, payPeriodFor } from "@/lib/dates";
import { sendMail } from "@/lib/mail";
import { claimNotification, releaseNotification } from "@/lib/notification-log";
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
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const alt = request.headers.get("x-cron-secret")?.trim() ?? "";
  return bearer === secret || alt === secret;
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}

async function handle(request: Request) {
  try {
    if (!hasCronSecret(request)) {
      const admin = await requireSuperAdmin(request);
      if (admin instanceof Response) return admin;
    }

    const url = new URL(request.url);
    const dryRun = url.searchParams.get("dryRun") === "1";

    const rawRows = await sql<{
      company_id: number;
      company_name: string;
      owner_email: string;
      pay_schedule: string | null;
      timezone: string | null;
      payday_offset_days: number | null;
    }>(
      `select c.id as company_id,
              c.name as company_name,
              a.email as owner_email,
              c.pay_schedule,
              c.timezone,
              c.payday_offset_days
       from companies c
       join company_admins a on a.company_id = c.id
       where a.email <> ''
         and c.deleted_at is null
         and (c.subscription_status in ('active', 'trialing') or c.billing_exempt = true)
       order by c.id asc, a.sub asc`,
    );

    // One row per company: use the first admin (by sub) that has an email.
    const seenCompany = new Set<number>();
    const rows: typeof rawRows = [];
    for (const row of rawRows) {
      if (seenCompany.has(row.company_id)) continue;
      seenCompany.add(row.company_id);
      rows.push(row);
    }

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

    const due = findUpcomingReminderCandidates(companies, today);
    const candidates: typeof due = [];
    for (const candidate of due) {
      const already = await sql<{ id: number }>(
        "select id from notification_send_log where company_id = $1 and kind = $2 and step_key = $3",
        [candidate.companyId, candidate.kind, candidate.targetDate],
      );
      if (already.length === 0) candidates.push(candidate);
    }
    let sent = 0;
    let skippedAlreadySent = due.length - candidates.length;

    if (!dryRun) {
      for (const candidate of candidates) {
        const claimed = await claimNotification(candidate.companyId, candidate.kind, candidate.targetDate, candidate.ownerEmail);
        if (!claimed) {
          skippedAlreadySent += 1;
          continue;
        }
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
        else await releaseNotification(candidate.companyId, candidate.kind, candidate.targetDate);
      }
    }

    return Response.json({
      ok: true,
      today,
      due: due.length,
      candidates: candidates.length,
      skippedAlreadySent,
      sent,
      dryRun,
    });
  } catch (error) {
    return jsonError(error);
  }
}
