import { addDays } from "./dates";
import type { PayFrequency } from "./types";

export type SeparationKind = "involuntary" | "voluntary" | "other";

export type FinalPayDeadline = {
  separation: SeparationKind;
  /** YYYY-MM-DD deadline, or null when the separation type is not recorded. */
  deadline: string | null;
  /** True when the date is estimated from the pay schedule rather than fixed by statute. */
  estimated: boolean;
  rule: string;
};

/**
 * Texas Payday Law, Tex. Lab. Code § 61.014:
 * - discharge (involuntary): final wages due not later than the sixth day after discharge.
 * - leaving other than by discharge (voluntary resignation): final wages due on the next regular payday.
 * The next regular payday is estimated from the company's pay schedule; confirm against the payroll calendar.
 */
export function texasFinalPayDeadline(input: {
  separation: SeparationKind;
  separationDate: string;
  payFrequency: PayFrequency;
  paydayOffsetDays?: number;
}): FinalPayDeadline {
  return finalPayDeadline({ ...input, state: "TX" });
}

const FINAL_PAY_RULES: Record<string, { involuntaryDays: number | "immediate" | "payday"; voluntaryDays: number | "payday" | "72h"; cite: string }> = {
  CA: { involuntaryDays: "immediate", voluntaryDays: "72h", cite: "Cal. Lab. Code §§ 201-202" },
  CO: { involuntaryDays: "immediate", voluntaryDays: "payday", cite: "Colo. Rev. Stat. § 8-4-109" },
  MA: { involuntaryDays: "immediate", voluntaryDays: "payday", cite: "Mass. Gen. Laws ch. 149, § 148" },
  OR: { involuntaryDays: "immediate", voluntaryDays: 5, cite: "Or. Rev. Stat. §§ 652.140" },
  AZ: { involuntaryDays: 7, voluntaryDays: "payday", cite: "Ariz. Rev. Stat. § 23-353" },
  NV: { involuntaryDays: "immediate", voluntaryDays: 7, cite: "Nev. Rev. Stat. §§ 608.020-608.030" },
  TX: { involuntaryDays: 6, voluntaryDays: "payday", cite: "Tex. Lab. Code § 61.014" },
  NY: { involuntaryDays: "payday", voluntaryDays: "payday", cite: "N.Y. Lab. Law § 191" },
  IL: { involuntaryDays: "payday", voluntaryDays: "payday", cite: "820 ILCS 115/5" },
  WA: { involuntaryDays: "payday", voluntaryDays: "payday", cite: "Wash. Rev. Code § 49.48.010" },
};

export function finalPayDeadline(input: {
  state: string;
  separation: SeparationKind;
  separationDate: string;
  payFrequency: PayFrequency;
  paydayOffsetDays?: number;
}): FinalPayDeadline {
  const state = input.state.trim().toUpperCase() || "TX";
  const rule = FINAL_PAY_RULES[state] ?? { involuntaryDays: "payday" as const, voluntaryDays: "payday" as const, cite: `${state} final-pay timing; confirm the current state payday statute` };
  if (input.separation === "other") {
    return {
      separation: "other",
      deadline: null,
      estimated: false,
      rule: `Record whether this separation was involuntary or voluntary. Final-pay timing follows ${rule.cite}.`,
    };
  }
  const kind = input.separation === "involuntary" ? rule.involuntaryDays : rule.voluntaryDays;
  if (kind === "immediate") {
    return {
      separation: input.separation,
      deadline: input.separationDate,
      estimated: false,
      rule: `Final wages are due immediately on the separation date (${rule.cite}).`,
    };
  }
  if (kind === "72h") {
    return {
      separation: input.separation,
      deadline: addDays(input.separationDate, 3),
      estimated: false,
      rule: `Voluntary quit: final wages are due within 72 hours (${rule.cite}). If the employee gave 72 hours' notice, wages are due on the last day.`,
    };
  }
  if (kind === "payday") {
    return {
      separation: input.separation,
      deadline: nextRegularPayday(input.separationDate, input.payFrequency, input.paydayOffsetDays ?? 5),
      estimated: true,
      rule: `Final wages are due on the next regular payday (${rule.cite}). This date is estimated from the company pay schedule.`,
    };
  }
  return {
    separation: input.separation,
    deadline: addDays(input.separationDate, kind),
    estimated: false,
    rule: `Final wages are due within ${kind} calendar days of separation (${rule.cite}).`,
  };
}

function weekday(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function endOfMonth(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return iso.slice(0, 8) + String(last).padStart(2, "0");
}

/** Last Saturday strictly before the date (weekly/biweekly periods assumed to end Saturday). */
function saturdayBefore(iso: string): string {
  const back = (weekday(iso) + 1) % 7;
  return addDays(iso, back === 0 ? -7 : -back);
}

function biweeklyStart(iso: string): string {
  return saturdayBefore(iso);
}





/** Latest semimonthly period end strictly before the date. */
function semimonthlyPeriodEndBefore(iso: string): string {
  if (Number(iso.slice(8, 10)) <= 15) return addDays(iso.slice(0, 8) + "01", -1);
  return iso.slice(0, 8) + "15";
}

function nextSemimonthlyEnd(end: string): string {
  const day = Number(end.slice(8, 10));
  if (day === 15) return endOfMonth(end);
  return addDays(end, 1).slice(0, 8) + "15";
}

/** Latest month end strictly before the date. */
function monthlyPeriodEndBefore(iso: string): string {
  return addDays(iso.slice(0, 8) + "01", -1);
}

function nextMonthlyEnd(end: string): string {
  return endOfMonth(addDays(end, 1));
}

/** Estimated next regular payday strictly after the separation date, based on the pay schedule. */
export function nextRegularPayday(separationDate: string, frequency: PayFrequency, paydayOffsetDays = 5): string {
  let end: string;
  let advance: (end: string) => string;
  if (frequency === "monthly") {
    end = monthlyPeriodEndBefore(separationDate);
    advance = nextMonthlyEnd;
  } else if (frequency === "semimonthly") {
    end = semimonthlyPeriodEndBefore(separationDate);
    advance = nextSemimonthlyEnd;
  } else if (frequency === "weekly") {
    end = saturdayBefore(separationDate);
    advance = (e) => addDays(e, 7);
  } else {
    end = biweeklyStart(separationDate);
    advance = (e) => addDays(e, 14);
  }
  for (let i = 0; i < 6; i++) {
    const payday = addDays(end, paydayOffsetDays);
    if (payday > separationDate) return payday;
    end = advance(end);
  }
  return addDays(separationDate, 14);
}

export type TerminationEmailInput = {
  companyName: string;
  firstName: string;
  lastName: string;
  separationDate: string;
  separation: SeparationKind;
  reason: string;
  finalPay: FinalPayDeadline;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function separationTypeLabel(separation: SeparationKind): string {
  if (separation === "involuntary") return "Involuntary (terminated or laid off)";
  if (separation === "voluntary") return "Voluntary (resigned)";
  return "Other / not specified";
}

function finalPayLine(finalPay: FinalPayDeadline): string {
  if (finalPay.separation === "involuntary") {
    return `Under the Texas Payday Law (Tex. Lab. Code § 61.014), employees who are discharged must be paid their final wages within 6 calendar days of the termination date${finalPay.deadline ? `, which is ${finalPay.deadline}` : ""}.`;
  }
  if (finalPay.separation === "voluntary") {
    return `Under the Texas Payday Law (Tex. Lab. Code § 61.014), employees who resign are paid their final wages on the next regular payday${finalPay.deadline ? ` (estimated ${finalPay.deadline} based on the company pay schedule)` : ""}.`;
  }
  return "Under the Texas Payday Law (Tex. Lab. Code § 61.014), employees who are discharged must be paid within 6 calendar days of discharge, and employees who resign are paid on the next regular payday.";
}

/** Builds the termination notice email. All user-provided values are HTML-escaped in the HTML body. */
export function terminationEmail(input: TerminationEmailInput): { subject: string; text: string; html: string } {
  const name = `${input.firstName} ${input.lastName}`.trim();
  const reason = input.reason.trim() || "No reason was recorded.";
  const typeLabel = separationTypeLabel(input.separation);
  const pay = finalPayLine(input.finalPay);
  const subject = `Notice of separation from ${input.companyName} (effective ${input.separationDate})`;
  const text = [
    `Hello ${name},`,
    "",
    `This is a notice from ${input.companyName} that your employment ended effective ${input.separationDate}.`,
    "",
    `Company: ${input.companyName}`,
    `Employee: ${name}`,
    `Effective separation date: ${input.separationDate}`,
    `Separation type: ${typeLabel}`,
    `Reason for termination: ${reason}`,
    "",
    "Final paycheck timing",
    pay,
    "",
    "Pay stubs and W-2 copies",
    `For copies of your final pay stub, prior pay stubs, or your W-2, contact ${input.companyName} directly. Payroll records are retained as required by IRS rules.`,
    "",
    "If you have questions about this notice, contact your employer.",
    "",
    input.companyName,
    "Sent through Blossom Payroll",
  ].join("\n");
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 10px;color:#5b6d86;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 10px;color:#10233f;"><strong>${escapeHtml(value)}</strong></td></tr>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#10233f;">
<p>Hello ${escapeHtml(name)},</p>
<p>This is a notice from <strong>${escapeHtml(input.companyName)}</strong> that your employment ended effective <strong>${escapeHtml(input.separationDate)}</strong>.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="border:1px solid #d5e4f6;border-radius:12px;background:#f4f8ff;">
${row("Company", input.companyName)}
${row("Employee", name)}
${row("Effective separation date", input.separationDate)}
${row("Separation type", typeLabel)}
${row("Reason for termination", reason)}
</table>
<p><strong>Final paycheck timing</strong><br />${escapeHtml(pay)}</p>
<p><strong>Pay stubs and W-2 copies</strong><br />For copies of your final pay stub, prior pay stubs, or your W-2, contact ${escapeHtml(input.companyName)} directly. Payroll records are retained as required by IRS rules.</p>
<p>If you have questions about this notice, contact your employer.</p>
<p>${escapeHtml(input.companyName)}<br /><span style="color:#5b6d86;">Sent through Blossom Payroll</span></p>
</div>`;
  return { subject, text, html };
}
