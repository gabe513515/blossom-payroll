import { sql } from "@/lib/db";
import { reportProductionError } from "@/lib/error-alert";
import { sendMail } from "@/lib/mail";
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

    const rawRows = await sql<{
      company_id: number;
      company_name: string;
      owner_email: string;
      subscription_status: string | null;
      created_at: string | null;
      current_period_end: string | null;
      billing_exempt: boolean | number | null;
    }>(
      `select c.id as company_id,
              c.name as company_name,
              a.email as owner_email,
              c.subscription_status,
              c.created_at::text as created_at,
              c.current_period_end::text as current_period_end,
              c.billing_exempt
       from companies c
       join company_admins a on a.company_id = c.id
       where a.email <> ''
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
        createdAt: row.created_at,
        updatedAt: row.current_period_end ?? row.created_at,
        currentPeriodEnd: row.current_period_end,
        billingExempt: Boolean(row.billing_exempt),
      });
    }

    const candidates = findRecoveryCandidates(companies);
    let sent = 0;
    const byKind = { failed_payment: 0, abandoned_signup: 0, win_back: 0 };

    for (const candidate of candidates) {
      byKind[candidate.kind] += 1;
      if (dryRun) continue;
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
      if (result.status === "sent") sent += 1;
    }

    return Response.json({
      ok: true,
      candidates: candidates.length,
      byKind,
      sent,
      dryRun,
    });
  } catch (error) {
    await reportProductionError({
      route: "/api/reminders/recovery",
      method: "POST",
      status: 500,
      message: error instanceof Error ? error.message : String(error),
    });
    return jsonError(error);
  }
}
