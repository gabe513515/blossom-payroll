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
};

const FEDERAL_CASH_TIPPED = 2.13;
const FEDERAL_MIN = 7.25;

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
};

const PROFILES: Record<string, Partial<StateLaborProfile>> = {
  CA: { dailyOtHours: 8, dailyDtHours: 12, seventhDayOt: true, mealAfterHours: 5, mealPenaltyHours: 1, restPenaltyHours: 1, tipCreditAllowed: false, cashWageFloor: 16.5 },
  AK: { dailyOtHours: 8, tipCreditAllowed: false, cashWageFloor: 11.91 },
  NV: { dailyOtHours: 8, tipCreditAllowed: false, cashWageFloor: 12 },
  CO: { dailyOtHours: 12, mealAfterHours: 5, mealPenaltyHours: 0, tipCreditAllowed: true, cashWageFloor: 11.79 },
  OR: { tipCreditAllowed: false, cashWageFloor: 14.7, mealAfterHours: 6 },
  WA: { tipCreditAllowed: false, cashWageFloor: 16.66 },
  NY: { mealAfterHours: 6, tipCreditAllowed: true, cashWageFloor: 10.65 },
  TX: { tipCreditAllowed: true, cashWageFloor: FEDERAL_CASH_TIPPED },
};

export function laborProfileFor(state: string): StateLaborProfile {
  const code = state.trim().toUpperCase();
  return { ...DEFAULT, state: code, ...(PROFILES[code] ?? {}) };
}

export function tipMakeupPay(input: {
  hours: number;
  cashWage: number;
  tips: number;
  state: string;
  minimumWage?: number;
}): number {
  const profile = laborProfileFor(input.state);
  const minWage = input.minimumWage ?? Math.max(FEDERAL_MIN, profile.cashWageFloor);
  const cash = profile.tipCreditAllowed ? Math.max(input.cashWage, profile.cashWageFloor) : minWage;
  const earned = cash * input.hours + Math.max(0, input.tips);
  const required = minWage * input.hours;
  return Math.max(0, Math.round((required - earned) * 100) / 100);
}

export function mealPenaltyHours(workedHours: number, mealTaken: boolean, state: string): number {
  const profile = laborProfileFor(state);
  if (!profile.mealAfterHours || mealTaken) return 0;
  if (workedHours + 1e-9 < profile.mealAfterHours) return 0;
  return profile.mealPenaltyHours;
}
