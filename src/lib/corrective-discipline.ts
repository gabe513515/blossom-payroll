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

/** Distinct write-up reasons used by retail, food-service, and hospitality progressive discipline. */
export const OFFENSE_CATALOG: OffenseOption[] = [
  { code: "regular_performance", tier: "regular", label: "Performance / Work Quality Below Expectations", requiresNote: false },
  { code: "regular_tardiness", tier: "regular", label: "Tardiness / Late Arrival or Early Departure", requiresNote: false },
  { code: "regular_dress_code", tier: "regular", label: "Dress Code / Uniform Violation", requiresNote: false },
  { code: "regular_sidework", tier: "regular", label: "Incomplete Shift Duties / Sidework", requiresNote: false },
  { code: "regular_break_punch", tier: "regular", label: "Improper Break or Meal Punch Timing", requiresNote: false },
  { code: "regular_phone", tier: "regular", label: "Unauthorized Personal Phone / Device Use", requiresNote: false },
  { code: "regular_cash", tier: "regular", label: "Minor Cash Handling / Register Variance", requiresNote: false },
  { code: "regular_policy", tier: "regular", label: "Minor Policy or Procedure Violation", requiresNote: false },
  { code: "regular_absence", tier: "regular", label: "Unexcused Absence (With Prior Notice)", requiresNote: false },
  { code: "regular_other", tier: "regular", label: "Other Regular Offense", requiresNote: true },
  { code: "moderate_temp_logs", tier: "moderate", label: "Failure to Complete Temperature / Food Safety Logs", requiresNote: false },
  { code: "moderate_safety", tier: "moderate", label: "Safety or Sanitation Procedure Violation", requiresNote: false },
  { code: "moderate_attendance_pattern", tier: "moderate", label: "Pattern of Tardiness or Unexcused Absences", requiresNote: false },
  { code: "moderate_guest", tier: "moderate", label: "Moderate Guest / Customer Service Incident", requiresNote: false },
  { code: "moderate_leave_area", tier: "moderate", label: "Leaving Work Area Without Authorization", requiresNote: false },
  { code: "moderate_cash", tier: "moderate", label: "Moderate Cash Handling / Drawer Policy Violation", requiresNote: false },
  { code: "moderate_training", tier: "moderate", label: "Failure to Complete Mandatory Compliance / Training", requiresNote: false },
  { code: "moderate_property", tier: "moderate", label: "Careless Damage to Company Property or Equipment", requiresNote: false },
  { code: "moderate_timekeeping", tier: "moderate", label: "Improper Timekeeping / Repeated Missed Punches", requiresNote: false },
  { code: "moderate_other", tier: "moderate", label: "Other Moderate Offense", requiresNote: true },
  { code: "serious_no_call", tier: "serious", label: "No-Call / No-Show", requiresNote: false },
  { code: "serious_insubordination", tier: "serious", label: "Behavioral / Insubordination or Disrespectful Conduct", requiresNote: false },
  { code: "serious_harassment", tier: "serious", label: "Harassment, Discrimination, or Hostile Work Environment", requiresNote: false },
  { code: "serious_abandonment", tier: "serious", label: "Job Abandonment / Walking Out Mid-Shift", requiresNote: false },
  { code: "serious_safety", tier: "serious", label: "Severe Food Safety or Workplace Safety Violation", requiresNote: false },
  { code: "serious_timecard", tier: "serious", label: "Timecard Fraud / Buddy Punching", requiresNote: false },
  { code: "serious_theft", tier: "serious", label: "Theft, Dishonesty, or Major Cash Discrepancy", requiresNote: false },
  { code: "serious_substance", tier: "serious", label: "Substance / Alcohol Policy Violation on Duty", requiresNote: false },
  { code: "serious_threats", tier: "serious", label: "Threats, Verbal Abuse, or Workplace Violence", requiresNote: false },
  { code: "serious_confidentiality", tier: "serious", label: "Breach of Confidentiality or Unauthorized Access", requiresNote: false },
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
  return "Serious offense";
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
