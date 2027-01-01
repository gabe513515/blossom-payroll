import { calculateEftpsDueDate, isBankingDay, type EftpsScheduleType } from "./eftps-schedule";

export type PayrollCompletionGuideInput = {
  runId: number;
  periodEnd: string;
  payDate: string;
  status: string;
  bankConfigured: boolean;
  federalDepositAmount: number;
  stateWithholding: number;
  stateUnemployment: number | null;
  depositSchedule?: EftpsScheduleType;
};

export type PayrollCompletionStep = {
  number: 1 | 2 | 3;
  title: string;
  detail: string;
};

export type PayrollCompletionGuide = {
  runId: number;
  payDate: string;
  achCutoffDate: string;
  achDownloadUrl: string;
  bankSetupHref: string;
  bankConfigured: boolean;
  federalDepositAmount: number;
  federalDueDate: string;
  federalRule: string;
  stateDepositAmount: number;
  steps: PayrollCompletionStep[];
};

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Recommended bank upload cutoff: two banking days before payday (banks usually need 1-2 banking days). */
export function achUploadCutoff(payDate: string, bankingDaysBefore = 2): string {
  const d = parseIsoUtc(payDate);
  let remaining = Math.max(0, Math.floor(bankingDaysBefore));
  while (remaining > 0) {
    d.setUTCDate(d.getUTCDate() - 1);
    if (isBankingDay(d)) remaining -= 1;
  }
  return toIso(d);
}

function money(value: number): string {
  return "$" + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function day(iso: string): string {
  return parseIsoUtc(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function buildPayrollCompletionGuide(input: PayrollCompletionGuideInput): PayrollCompletionGuide {
  const payDate = input.payDate.slice(0, 10);
  const cutoff = achUploadCutoff(payDate);
  const federal = Math.round(Math.max(0, input.federalDepositAmount) * 100) / 100;
  const state = Math.round((Math.max(0, input.stateWithholding) + Math.max(0, input.stateUnemployment ?? 0)) * 100) / 100;
  const due = calculateEftpsDueDate({
    payDate,
    depositAmount: federal,
    schedule: input.depositSchedule ?? "monthly",
  });
  const steps: PayrollCompletionStep[] = [
    {
      number: 1,
      title: "Download your NACHA .ach bank file",
      detail: input.bankConfigured
        ? "Download the .ach direct deposit file for this payroll run."
        : "Add your company bank name and routing number first, then download the .ach file.",
    },
    {
      number: 2,
      title: "Upload the .ach file to your business bank",
      detail:
        "Sign in to your business bank's ACH portal, upload the .ach file, and approve it by " +
        day(cutoff) +
        " so employees are paid on " +
        day(payDate) +
        ".",
    },
    {
      number: 3,
      title: "Submit your tax deposits (or forward to your CPA)",
      detail:
        "Pay the IRS EFTPS federal deposit of " +
        money(federal) +
        " by " +
        day(due.dueDate) +
        (state > 0 ? ", and your state tax deposit of about " + money(state) + " in your state portal" : "") +
        ". Or forward the emailed payroll report bundle to your CPA and let them file.",
    },
  ];
  return {
    runId: input.runId,
    payDate,
    achCutoffDate: cutoff,
    achDownloadUrl: "/api/payroll/runs/" + input.runId + "/nacha",
    bankSetupHref: "/payroll#ach-settings",
    bankConfigured: input.bankConfigured,
    federalDepositAmount: federal,
    federalDueDate: due.dueDate,
    federalRule: due.ruleExplanation,
    stateDepositAmount: state,
    steps,
  };
}
