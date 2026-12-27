export type OffenseTier = "regular" | "moderate" | "serious";
export type DisciplinaryLevel = "level_0" | "level_1" | "level_2" | "level_3" | "terminated";
export type ResultingLevel = Exclude<DisciplinaryLevel, "level_0">;
export type CorrectiveActionStatus = "active" | "expired" | "acknowledged" | "declined" | "terminated";

export const OFFENSE_TIERS: OffenseTier[] = ["regular", "moderate", "serious"];

export type OffenseOption = {
  code: string;
  tier: OffenseTier;
  label: string;
  requiresNote: boolean;
};

/**
 * Comprehensive progressive-discipline offense catalogs benchmarked against multi-unit
 * retail, hospitality, food-service, and enterprise HR standards (original wording).
 */
export const OFFENSE_CATALOG: OffenseOption[] = [
  // Regular (Level 1 — Coaching / Initial Written; accumulates Level 1 -> Level 2 -> Level 3 -> Termination)
  { code: "regular_tardiness", tier: "regular", label: "Tardiness / Late Arrival or Early Departure", requiresNote: false },
  { code: "regular_early_departure", tier: "regular", label: "Early Departure Without Approval", requiresNote: false },
  { code: "regular_absence", tier: "regular", label: "Unexcused Single Absence", requiresNote: false },
  { code: "regular_missed_punch", tier: "regular", label: "Missed Punch / Timecard Failure", requiresNote: false },
  { code: "regular_performance", tier: "regular", label: "Performance / Work Quality Below Expectations", requiresNote: false },
  { code: "regular_productivity", tier: "regular", label: "Performance / Productivity Below Standard", requiresNote: false },
  { code: "regular_policy", tier: "regular", label: "Failure to Follow Standard Operating Procedures (SOP)", requiresNote: false },
  { code: "regular_dress_code", tier: "regular", label: "Dress Code / Uniform / Grooming Violation", requiresNote: false },
  { code: "regular_phone", tier: "regular", label: "Unauthorized Personal Phone / Device Use on Duty", requiresNote: false },
  { code: "regular_guest_minor", tier: "regular", label: "Unprofessional Customer / Guest Interaction (Minor)", requiresNote: false },
  { code: "regular_sidework", tier: "regular", label: "Failure to Complete Assigned Sidework / Checklist", requiresNote: false },
  { code: "regular_cleanliness", tier: "regular", label: "Workspace / Station Cleanliness Violation", requiresNote: false },
  { code: "regular_break_punch", tier: "regular", label: "Unauthorized Extended Break", requiresNote: false },
  { code: "regular_cash", tier: "regular", label: "Minor Cash Handling / Register Variance", requiresNote: false },
  { code: "regular_other", tier: "regular", label: "Other Regular Offense", requiresNote: true },

  // Moderate (Starts at Level 2 minimum — Formal Written Warning; escalates Level 2 -> Level 3 -> Termination)
  { code: "moderate_temp_logs", tier: "moderate", label: "Failure to Complete Temperature / Food Safety Logs", requiresNote: false },
  { code: "moderate_attendance_pattern", tier: "moderate", label: "Repeated Attendance or Tardiness Pattern", requiresNote: false },
  { code: "moderate_cash", tier: "moderate", label: "Failure to Follow Cash Handling / Register Procedures", requiresNote: false },
  { code: "moderate_leave_area", tier: "moderate", label: "Leaving Shift / Post Without Manager Relief", requiresNote: false },
  { code: "moderate_property", tier: "moderate", label: "Negligent Damage to Company Equipment or Property", requiresNote: false },
  { code: "moderate_safety", tier: "moderate", label: "Failure to Follow Safety / PPE / Sanitation Protocol", requiresNote: false },
  { code: "moderate_insubordination", tier: "moderate", label: "Insubordination / Refusal to Follow Reasonable Directive (Non-Abusive)", requiresNote: false },
  { code: "moderate_unauthorized_comp", tier: "moderate", label: "Unauthorized Discount / Comp / Void", requiresNote: false },
  { code: "moderate_smoking_vaping", tier: "moderate", label: "Smoking or Vaping in Prohibited Area", requiresNote: false },
  { code: "moderate_confidentiality_minor", tier: "moderate", label: "Confidentiality / Minor Policy Breach", requiresNote: false },
  { code: "moderate_unreported_incident", tier: "moderate", label: "Failure to Report Workplace Incident or Injury Promptly", requiresNote: false },
  { code: "moderate_guest", tier: "moderate", label: "Moderate Guest / Customer Service Incident", requiresNote: false },
  { code: "moderate_training", tier: "moderate", label: "Failure to Complete Mandatory Compliance / Training", requiresNote: false },
  { code: "moderate_timekeeping", tier: "moderate", label: "Improper Timekeeping / Repeated Missed Punches", requiresNote: false },
  { code: "moderate_other", tier: "moderate", label: "Other Moderate Offense", requiresNote: true },

  // Serious / Severe (Starts at Level 3 — Final Written Warning; next offense = Termination in system)
  { code: "serious_no_call", tier: "serious", label: "No-Call / No-Show", requiresNote: false },
  { code: "serious_threats", tier: "serious", label: "Severe Behavioral Misconduct / Verbal Abuse / Threats", requiresNote: false },
  { code: "serious_harassment", tier: "serious", label: "Harassment, Discrimination, or Retaliation", requiresNote: false },
  { code: "serious_theft", tier: "serious", label: "Theft, Cash Shortage Misappropriation, or Inventory Pilferage", requiresNote: false },
  { code: "serious_timecard", tier: "serious", label: "Timecard Fraud / Buddy Punching / Falsifying Records", requiresNote: false },
  { code: "serious_insubordination", tier: "serious", label: "Behavioral / Insubordination or Disrespectful Conduct", requiresNote: false },
  { code: "serious_gross_insubordination", tier: "serious", label: "Gross Insubordination / Walkout", requiresNote: false },
  { code: "serious_safety", tier: "serious", label: "Major Food Safety or OSHA Safety Violation Endangering Others", requiresNote: false },
  { code: "serious_substance", tier: "serious", label: "Working Under the Influence of Alcohol or Controlled Substances", requiresNote: false },
  { code: "serious_violence_weapons", tier: "serious", label: "Workplace Violence / Physical Altercation / Weapons Violation", requiresNote: false },
  { code: "serious_confidentiality", tier: "serious", label: "Severe Data Privacy / Payroll / Customer Data Breach", requiresNote: false },
  { code: "serious_property_destruction", tier: "serious", label: "Intentional Destruction of Company Property", requiresNote: false },
  { code: "serious_abandonment", tier: "serious", label: "Job Abandonment / Walking Out Mid-Shift", requiresNote: false },
  { code: "serious_other", tier: "serious", label: "Other Serious Offense", requiresNote: true },
];

export function offensesForTier(tier: OffenseTier): OffenseOption[] {
  return OFFENSE_CATALOG.filter((option) => option.tier === tier);
}

export function offenseByCode(code: string): OffenseOption | null {
  return OFFENSE_CATALOG.find((option) => option.code === code) ?? null;
}

const LEVEL_RANK: Record<DisciplinaryLevel, number> = {
  level_0: 0,
  level_1: 1,
  level_2: 2,
  level_3: 3,
  terminated: 4,
};

export function isOffenseTier(value: unknown): value is OffenseTier {
  return value === "regular" || value === "moderate" || value === "serious";
}

export function isDisciplinaryLevel(value: unknown): value is DisciplinaryLevel {
  return value === "level_0" || value === "level_1" || value === "level_2" || value === "level_3" || value === "terminated";
}

export function offenseTierLabel(tier: OffenseTier): string {
  if (tier === "regular") return "Regular";
  if (tier === "moderate") return "Moderate";
  return "Serious";
}

export function disciplinaryLevelLabel(level: DisciplinaryLevel): string {
  if (level === "level_0") return "No active corrective actions";
  if (level === "level_1") return "Level 1";
  if (level === "level_2") return "Level 2";
  if (level === "level_3") return "Level 3";
  return "Terminated";
}

export function actionStatusLabel(status: CorrectiveActionStatus): string {
  if (status === "active") return "Active";
  if (status === "expired") return "Expired";
  if (status === "acknowledged") return "Acknowledged";
  if (status === "declined") return "Declined to sign";
  return "Terminated";
}

/**
 * Progressive discipline:
 * - Regular steps up one level (1st -> Level 1, 2nd -> Level 2, 3rd -> Level 3, then termination).
 * - Moderate brings the employee to at least Level 2, then one step further.
 * - Serious jumps to Level 3.
 * - Any write-up while already at Level 3 terminates employment.
 */
export function calculateEscalation(
  currentLevel: DisciplinaryLevel,
  offenseTier: OffenseTier,
): { resultingLevel: ResultingLevel; willTerminate: boolean } {
  if (currentLevel === "terminated" || currentLevel === "level_3") {
    return { resultingLevel: "terminated", willTerminate: true };
  }
  if (offenseTier === "serious") {
    return { resultingLevel: "level_3", willTerminate: false };
  }
  if (offenseTier === "moderate") {
    if (currentLevel === "level_2") return { resultingLevel: "level_3", willTerminate: false };
    return { resultingLevel: "level_2", willTerminate: false };
  }
  const next = LEVEL_RANK[currentLevel] + 1;
  if (next >= 4) return { resultingLevel: "terminated", willTerminate: true };
  return { resultingLevel: `level_${next}` as ResultingLevel, willTerminate: false };
}

export function replayStanding(
  actions: Array<{ offenseTier: OffenseTier; incidentDate: string; id: number; expiresOn: string }>,
  today: string,
): DisciplinaryLevel {
  const active = actions
    .filter((action) => action.expiresOn >= today)
    .slice()
    .sort((a, b) => a.incidentDate.localeCompare(b.incidentDate) || a.id - b.id);
  let standing: DisciplinaryLevel = "level_0";
  for (const action of active) {
    standing = calculateEscalation(standing, action.offenseTier).resultingLevel;
    if (standing === "terminated") return "terminated";
  }
  return standing;
}

export function displayActionStatus(input: {
  resultingLevel: ResultingLevel;
  expiresOn: string;
  acknowledgedAt: string | null;
  declinedAt?: string | null;
  today: string;
}): CorrectiveActionStatus {
  if (input.resultingLevel === "terminated") return "terminated";
  if (input.expiresOn < input.today) return "expired";
  if (input.acknowledgedAt) return "acknowledged";
  if (input.declinedAt) return "declined";
  return "active";
}
