export type StateLaborProfile = {
  state: string;
  dailyOtHours: number | null;
  dailyDtHours: number | null;
  seventhDayOt: boolean;
  mealAfterHours: number | null;
  mealPenaltyHours: number;
  restPenaltyHours: number;
  tipCreditAllowed: boolean;
  cashWageFloor: number;
  minimumWage: number;
};

export const FEDERAL_CASH_TIPPED = 2.13;
export const FEDERAL_MIN_WAGE = 7.25;

const DEFAULT: StateLaborProfile = {
  state: "",
  dailyOtHours: null,
  dailyDtHours: null,
  seventhDayOt: false,
  mealAfterHours: null,
  mealPenaltyHours: 0,
  restPenaltyHours: 0,
  tipCreditAllowed: true,
  cashWageFloor: FEDERAL_CASH_TIPPED,
  minimumWage: FEDERAL_MIN_WAGE,
};

const PROFILES: Record<string, Partial<StateLaborProfile>> = {
  CA: { dailyOtHours: 8, dailyDtHours: 12, seventhDayOt: true, mealAfterHours: 5, mealPenaltyHours: 1, restPenaltyHours: 1, tipCreditAllowed: false, cashWageFloor: 16.5, minimumWage: 16.5 },
  AK: { dailyOtHours: 8, tipCreditAllowed: false, cashWageFloor: 11.91, minimumWage: 11.91 },
  NV: { dailyOtHours: 8, tipCreditAllowed: false, cashWageFloor: 12.0, minimumWage: 12.0 },
  MN: { tipCreditAllowed: false, cashWageFloor: 11.13, minimumWage: 11.13 },
  MT: { tipCreditAllowed: false, cashWageFloor: 10.55, minimumWage: 10.55 },
  OR: { tipCreditAllowed: false, cashWageFloor: 14.7, minimumWage: 14.7, mealAfterHours: 6 },
  WA: { tipCreditAllowed: false, cashWageFloor: 16.66, minimumWage: 16.66 },
  CO: { dailyOtHours: 12, mealAfterHours: 5, mealPenaltyHours: 0, tipCreditAllowed: true, cashWageFloor: 11.79, minimumWage: 14.81 },
  NY: { mealAfterHours: 6, tipCreditAllowed: true, cashWageFloor: 10.65, minimumWage: 15.5 },
  FL: { tipCreditAllowed: true, cashWageFloor: 9.98, minimumWage: 13.0 },
  IL: { tipCreditAllowed: true, cashWageFloor: 9.0, minimumWage: 15.0 },
  MA: { tipCreditAllowed: true, cashWageFloor: 6.75, minimumWage: 15.0 },
  NJ: { tipCreditAllowed: true, cashWageFloor: 5.62, minimumWage: 15.49 },
  AZ: { tipCreditAllowed: true, cashWageFloor: 11.7, minimumWage: 14.7 },
  OH: { tipCreditAllowed: true, cashWageFloor: 5.35, minimumWage: 10.7 },
  TX: { tipCreditAllowed: true, cashWageFloor: FEDERAL_CASH_TIPPED, minimumWage: FEDERAL_MIN_WAGE },
};

export function laborProfileFor(state: string): StateLaborProfile {
  const code = state.trim().toUpperCase();
  return { ...DEFAULT, state: code, ...(PROFILES[code] ?? {}) };
}

export type TipCreditCalculation = {
  applicableMinimumWage: number;
  cashWageFloor: number;
  tipCreditAllowed: boolean;
  cashTips: number;
  chargedTips: number;
  totalTips: number;
  directWages: number;
  tipCreditClaimed: number;
  tipMakeupPay: number;
  effectiveHourlyRate: number;
};

/**
 * Computes FLSA / state tip-credit compliance and automatic makeup pay when a
 * tipped employee's direct cash wage + reported tips (cash + charged) falls
 * below the applicable federal, state, or location minimum wage.
 */
export function calculateTipCreditMakeup(input: {
  hours: number;
  cashWage: number;
  cashTips?: number;
  chargedTips?: number;
  tips?: number;
  state: string;
  minimumWage?: number | null;
}): TipCreditCalculation {
  const hours = Math.max(0, Number(input.hours ?? 0));
  const profile = laborProfileFor(input.state);
  const applicableMinimumWage = Math.max(
    FEDERAL_MIN_WAGE,
    profile.minimumWage,
    input.minimumWage != null && Number.isFinite(Number(input.minimumWage)) ? Number(input.minimumWage) : 0,
  );
  const cashTips = Math.max(0, Math.round((Number(input.cashTips ?? 0)) * 100) / 100);
  const chargedTips = Math.max(0, Math.round((Number(input.chargedTips ?? 0)) * 100) / 100);
  const explicitTotal = Math.round((cashTips + chargedTips) * 100) / 100;
  const totalTips = explicitTotal > 0 ? explicitTotal : Math.max(0, Math.round((Number(input.tips ?? 0)) * 100) / 100);

  if (hours <= 0) {
    return {
      applicableMinimumWage,
      cashWageFloor: profile.cashWageFloor,
      tipCreditAllowed: profile.tipCreditAllowed,
      cashTips,
      chargedTips,
      totalTips,
      directWages: 0,
      tipCreditClaimed: 0,
      tipMakeupPay: 0,
      effectiveHourlyRate: 0,
    };
  }

  const hourlyRate = Math.max(0, Number(input.cashWage ?? 0));
  const requiredMin = applicableMinimumWage * hours;

  if (!profile.tipCreditAllowed) {
    // States without tip credit (e.g., CA, WA, OR, NV, AK, MN, MT):
    // Employer must pay at least applicableMinimumWage in direct wages; tips cannot offset it.
    const directWages = Math.round(hourlyRate * hours * 100) / 100;
    const tipMakeupPay = Math.max(0, Math.round((requiredMin - directWages) * 100) / 100);
    const effectiveHourlyRate = Math.round(((directWages + tipMakeupPay + totalTips) / hours) * 100) / 100;
    return {
      applicableMinimumWage,
      cashWageFloor: applicableMinimumWage,
      tipCreditAllowed: false,
      cashTips,
      chargedTips,
      totalTips,
      directWages,
      tipCreditClaimed: 0,
      tipMakeupPay,
      effectiveHourlyRate,
    };
  }

  // Tip-credit state (FLSA / TX / NY / CO / etc.):
  // 1) Direct hourly wage must meet at least the state/federal tipped cash wage floor.
  // 2) Direct wages + tips must meet applicableMinimumWage * hours.
  const cashFloorShortfall = Math.max(0, (profile.cashWageFloor - hourlyRate) * hours);
  const directAtFloor = Math.max(hourlyRate, profile.cashWageFloor) * hours;
  const minWageShortfall = Math.max(0, requiredMin - (directAtFloor + totalTips));
  const tipMakeupPay = Math.max(0, Math.round((cashFloorShortfall + minWageShortfall) * 100) / 100);
  const directWages = Math.round(hourlyRate * hours * 100) / 100;
  const maxCreditPerHour = Math.max(0, applicableMinimumWage - Math.max(hourlyRate, profile.cashWageFloor));
  const tipCreditClaimed = Math.round(Math.min(totalTips, maxCreditPerHour * hours) * 100) / 100;
  const effectiveHourlyRate = Math.round(((directWages + tipMakeupPay + totalTips) / hours) * 100) / 100;

  return {
    applicableMinimumWage,
    cashWageFloor: profile.cashWageFloor,
    tipCreditAllowed: true,
    cashTips,
    chargedTips,
    totalTips,
    directWages,
    tipCreditClaimed,
    tipMakeupPay,
    effectiveHourlyRate,
  };
}

export function tipMakeupPay(input: {
  hours: number;
  cashWage: number;
  tips: number;
  cashTips?: number;
  chargedTips?: number;
  state: string;
  minimumWage?: number | null;
}): number {
  return calculateTipCreditMakeup(input).tipMakeupPay;
}

export function mealPenaltyHours(workedHours: number, mealTaken: boolean, state: string): number {
  const profile = laborProfileFor(state);
  if (!profile.mealAfterHours || mealTaken) return 0;
  if (workedHours + 1e-9 < profile.mealAfterHours) return 0;
  return profile.mealPenaltyHours;
}
