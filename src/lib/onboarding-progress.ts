import { sql } from "./db";

export type OnboardingStep = {
  key: string;
  label: string;
  done: boolean;
};

export type OnboardingProgress = {
  employeeId: number;
  employeeName: string;
  steps: OnboardingStep[];
  completed: number;
  total: number;
  percent: number;
};

export async function onboardingProgressForCompany(companyId: number, employeeId: number | null = null): Promise<OnboardingProgress[]> {
  const rows = await sql<{
    employee_id: number;
    first_name: string;
    last_name: string;
    email: string;
    account_id: number | null;
    offer_id: number | null;
    offer_status: string | null;
    onboarding_status: string | null;
    details_completed_at: string | null;
    w4_filing_status: string | null;
    bank_account_last4: string | null;
    employee_bank_last4: string | null;
    i9_status: string | null;
    handbook_acks: number | string;
    handbook_required: number | string;
  }>(
    `select e.id as employee_id, e.first_name, e.last_name, e.email,
            (select a.id from password_accounts a where lower(a.email) = lower(e.email) limit 1) as account_id,
            o.offer_id, h.status as offer_status, o.onboarding_status, o.details_completed_at::text as details_completed_at,
            o.w4_filing_status, o.bank_account_last4, e.bank_last4 as employee_bank_last4, o.i9_status,
            (select count(*) from document_acknowledgments a
              join company_documents d on d.id = a.document_id
              where a.employee_id = e.id and d.company_id = e.company_id and d.requires_ack = true) as handbook_acks,
            (select count(*) from company_documents d
              where d.company_id = e.company_id and d.requires_ack = true) as handbook_required
     from employees e
     left join employee_onboarding o on o.employee_id = e.id
     left join hire_offers h on h.id = o.offer_id
     where e.company_id = $1 and ($2::int is null or e.id = $2)
     order by e.last_name, e.first_name`,
    [companyId, employeeId],
  );

  return rows.map((row) => {
    const offerSent = Boolean(row.offer_id) || row.onboarding_status === "verified" || Boolean(row.onboarding_status);
    const offerAccepted =
      row.offer_status === "offer_accepted" ||
      row.offer_status === "in_progress" ||
      row.offer_status === "pending_verification" ||
      row.offer_status === "verified" ||
      row.onboarding_status === "offer_accepted" ||
      row.onboarding_status === "in_progress" ||
      row.onboarding_status === "pending_verification" ||
      row.onboarding_status === "verified";
    const accountCreated = Boolean(row.account_id);
    const detailsAndW4 = Boolean(row.details_completed_at) && Boolean(row.w4_filing_status);
    const deposit = Boolean(row.bank_account_last4 || row.employee_bank_last4);
    const i9Section1 = row.i9_status === "section_1_complete" || row.i9_status === "verified";
    const i9Verified = row.i9_status === "verified";
    const required = Number(row.handbook_required ?? 0);
    const acks = Number(row.handbook_acks ?? 0);
    const handbook = required === 0 ? row.onboarding_status === "verified" : acks >= required;
    const steps: OnboardingStep[] = [
      { key: "offer_sent", label: "Offer sent", done: offerSent },
      { key: "offer_accepted", label: "Offer accepted", done: offerAccepted },
      { key: "account", label: "Account created", done: accountCreated && offerAccepted },
      { key: "details", label: "Personal details and W-4", done: detailsAndW4 },
      { key: "deposit", label: "Direct deposit", done: deposit },
      { key: "i9_section_1", label: "I-9 Section 1", done: i9Section1 },
      { key: "i9_verified", label: "Employer I-9 verification", done: i9Verified },
      { key: "handbook", label: "Handbook acknowledged", done: handbook },
    ];
    const completed = steps.filter((step) => step.done).length;
    return {
      employeeId: row.employee_id,
      employeeName: `${row.first_name} ${row.last_name}`,
      steps,
      completed,
      total: steps.length,
      percent: Math.round((completed / steps.length) * 100),
    };
  });
}
