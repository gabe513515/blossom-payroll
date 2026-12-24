import { sql } from "@/lib/db";
import { reportProductionError } from "@/lib/error-alert";
import { sendMail } from "@/lib/mail";
import { claimNotification, markNotifications, releaseNotification } from "@/lib/notification-log";
import {
  buildAbandonedSignupEmail,
  buildMultiStepFailedPaymentEmail,
  buildWinBackEmail,
  findRecoveryCandidates,
  type AbandonedSignupStep,
  type FailedPaymentStep,
  type RecoveryCompanyRow,
} from "@/lib/recovery-mail";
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

function isoOrNull(value: string | Date | null | undefined): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  // SQLite stores "YYYY-MM-DD HH:MM:SS" in UTC.
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(text)) return text.replace(" ", "T") + "Z";
  return text;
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
      subscription_status: string | null;
      created_at: string | null;
      current_period_end: string | null;
      past_due_at: string | null;
      canceled_at: string | null;
      billing_exempt: boolean | number | null;
    }>(
      `select c.id as company_id,
              c.name as company_name,
              a.email as owner_email,
              c.subscription_status,
              c.created_at::text as created_at,
              c.current_period_end::text as current_period_end,
              c.past_due_at::text as past_due_at,
              c.canceled_at::text as canceled_at,
              c.billing_exempt
       from companies c
       join company_admins a on a.company_id = c.id
       where a.email <> ''
         and c.deleted_at is null
         and c.subscription_status in ('past_due', 'unpaid', 'pending_payment', 'canceled')
       order by c.id asc`,
    );

    const seenCompany = new Set<number>();
    const companies: RecoveryCompanyRow[] = [];
    for (const row of rawRows) {
      if (seenCompany.has(row.company_id)) continue;
      seenCompany.add(row.company_id);
      companies.push({
        companyId: row.company_id,
        companyName: row.company_name,
        ownerEmail: row.owner_email,
        subscriptionStatus: row.subscription_status,
        createdAt: isoOrNull(row.created_at),
        updatedAt: null,
        currentPeriodEnd: isoOrNull(row.current_period_end),
        pastDueAt: isoOrNull(row.past_due_at),
        canceledAt: isoOrNull(row.canceled_at),
        billingExempt: Boolean(row.billing_exempt),
      });
    }

    const due = findRecoveryCandidates(companies);
    const candidates: typeof due = [];
    for (const candidate of due) {
      const already = await sql<{ id: number }>(
        "select id from notification_send_log where company_id = $1 and kind = $2 and step_key = $3",
        [candidate.companyId, candidate.kind, candidate.stepKey],
      );
      if (already.length === 0) candidates.push(candidate);
    }

    let sent = 0;
    let skippedAlreadySent = due.length - candidates.length;
    const byKind = { failed_payment: 0, abandoned_signup: 0, win_back: 0 };

    for (const candidate of candidates) {
      byKind[candidate.kind] += 1;
      if (dryRun) continue;
      const claimed = await claimNotification(candidate.companyId, candidate.kind, candidate.stepKey, candidate.ownerEmail);
      if (!claimed) {
        skippedAlreadySent += 1;
        byKind[candidate.kind] -= 1;
        continue;
      }
      const email =
        candidate.kind === "failed_payment"
          ? buildMultiStepFailedPaymentEmail({
              companyName: candidate.companyName,
              step: Number(candidate.step) as FailedPaymentStep,
            })
          : candidate.kind === "abandoned_signup"
            ? buildAbandonedSignupEmail({
                companyName: candidate.companyName,
                step: candidate.step as AbandonedSignupStep,
              })
            : buildWinBackEmail({ companyName: candidate.companyName });

      const result = await sendMail({
        to: candidate.ownerEmail,
        subject: email.subject,
        text: email.text,
        html: email.html,
      }).catch(() => ({ status: "failed" as const }));
      if (result.status === "sent") {
        sent += 1;
        await markNotifications(candidate.companyId, candidate.kind, candidate.supersededStepKeys, candidate.ownerEmail);
      } else {
        await releaseNotification(candidate.companyId, candidate.kind, candidate.stepKey);
      }
    }

    return Response.json({
      ok: true,
      due: due.length,
      candidates: candidates.length,
      skippedAlreadySent,
      byKind,
      sent,
      dryRun,
    });
  } catch (error) {
    await reportProductionError({
      route: "/api/reminders/recovery",
      method: request.method,
      status: 500,
      message: error instanceof Error ? error.message : String(error),
    });
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  return handle(request);
}

export async function GET(request: Request) {
  return handle(request);
}
