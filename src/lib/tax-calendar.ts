import {
  calculateEftpsDueDate,
  nextBankingDay,
  type EftpsScheduleType,
} from "./eftps-schedule";

export type TaxDeadlineCategory = "eftps" | "form_941" | "form_940" | "w2_1099" | "state_deposit";

export type TaxDeadlineItem = {
  key: string;
  category: TaxDeadlineCategory;
  title: string;
  dueDate: string;
  daysUntil: number;
  authority: string;
  description: string;
  actionHint: string;
};

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function toIsoUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function diffDays(fromIso: string, toIso: string): number {
  const ms = parseIsoUtc(toIso).getTime() - parseIsoUtc(fromIso).getTime();
  return Math.round(ms / 86_400_000);
}

function bankedIso(year: number, monthIndex0: number, day: number): string {
  return toIsoUtc(nextBankingDay(new Date(Date.UTC(year, monthIndex0, day))));
}

const NO_STATE_INCOME_TAX = new Set(["AK", "FL", "NV", "NH", "SD", "TN", "TX", "WA", "WY"]);

const STATE_AGENCY_NAMES: Record<string, string> = {
  TX: "Texas Workforce Commission (TWC)",
  CA: "California EDD",
  NY: "NY Dept. of Taxation & Finance",
  FL: "Florida Dept. of Revenue",
  IL: "Illinois Dept. of Revenue / IDES",
  WA: "Washington ESD",
  CO: "Colorado Dept. of Revenue / CDLE",
  OH: "Ohio Dept. of Taxation / ODJFS",
  NC: "NC Dept. of Revenue / DES",
  GA: "Georgia Dept. of Revenue / DOL",
  PA: "PA Dept. of Revenue / UC",
  NJ: "NJ Division of Taxation",
  MA: "MA Dept. of Revenue / DUA",
  OR: "Oregon Dept. of Revenue",
};

export function buildTaxDeadlineCalendar(input: {
  today: string;
  taxState?: string;
  depositSchedule?: EftpsScheduleType;
  recentPayDates?: Array<{ payDate: string; depositAmount: number }>;
  lookaheadDays?: number;
}): TaxDeadlineItem[] {
  const today = input.today;
  const baseYear = Number(today.slice(0, 4));
  const state = (input.taxState || "TX").trim().toUpperCase();
  const schedule: EftpsScheduleType = input.depositSchedule ?? "monthly";
  const lookaheadDays = input.lookaheadDays ?? 180;
  const agency = STATE_AGENCY_NAMES[state] ?? `${state} State Tax Agency`;

  const items = new Map<string, TaxDeadlineItem>();
  const add = (item: Omit<TaxDeadlineItem, "daysUntil">) => {
    const daysUntil = diffDays(today, item.dueDate);
    if (daysUntil < -7 || daysUntil > lookaheadDays) return;
    if (!items.has(item.key)) {
      items.set(item.key, { ...item, daysUntil });
    }
  };

  // 1. IRS EFTPS deposits from actual recent/upcoming pay runs
  for (const run of input.recentPayDates ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(run.payDate)) continue;
    const due = calculateEftpsDueDate({
      payDate: run.payDate,
      depositAmount: run.depositAmount,
      schedule,
    });
    add({
      key: `irs-eftps-run:${due.dueDate}`,
      category: "eftps",
      title: `IRS EFTPS Federal Tax Deposit (${schedule === "semiweekly" ? "Semi-Weekly" : "Monthly"})`,
      dueDate: due.dueDate,
      authority: "IRS (EFTPS)",
      description: `Federal payroll tax deposit for pay date ${run.payDate}. ${due.ruleExplanation}`,
      actionHint: "Submit via EFTPS.gov using your Tax Liability & EFTPS Deposit Summary.",
    });
  }

  // 2. Recurring Monthly IRS EFTPS deposit dates (15th of each month)
  const years = [baseYear, baseYear + 1];
  for (const year of years) {
    for (let m = 0; m < 12; m++) {
      const dueDate = bankedIso(year, m, 15);
      const priorMonthDate = new Date(Date.UTC(year, m - 1, 1));
      const priorMonthLabel = priorMonthDate.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
      add({
        key: `irs-eftps-monthly:${dueDate}`,
        category: "eftps",
        title: `IRS EFTPS Monthly Deposit (${priorMonthLabel} payrolls)`,
        dueDate,
        authority: "IRS (EFTPS)",
        description: `Monthly federal income tax, Social Security, and Medicare deposit for ${priorMonthLabel}.`,
        actionHint: "Initiate on EFTPS.gov at least 1 business day before 8:00 PM ET.",
      });
    }

    // 3. Quarterly Form 941 deadlines
    const q941: Array<{ label: string; taxYear: number; quarter: number; dueMonth0: number; dueDay: number; dueYear: number }> = [
      { label: `Q4 ${year - 1}`, taxYear: year - 1, quarter: 4, dueMonth0: 0, dueDay: 31, dueYear: year },
      { label: `Q1 ${year}`, taxYear: year, quarter: 1, dueMonth0: 3, dueDay: 30, dueYear: year },
      { label: `Q2 ${year}`, taxYear: year, quarter: 2, dueMonth0: 6, dueDay: 31, dueYear: year },
      { label: `Q3 ${year}`, taxYear: year, quarter: 3, dueMonth0: 9, dueDay: 31, dueYear: year },
    ];
    for (const q of q941) {
      const dueDate = bankedIso(q.dueYear, q.dueMonth0, q.dueDay);
      add({
        key: `irs-941-${q.taxYear}-q${q.quarter}:${dueDate}`,
        category: "form_941",
        title: `IRS Form 941 Quarterly Return (${q.label})`,
        dueDate,
        authority: "IRS",
        description: `Employer's Quarterly Federal Tax Return for ${q.label}.`,
        actionHint: "Export Form 941 worksheet from Blossom Payroll before filing.",
      });
    }

    // 4. Annual Form 940 (FUTA) deadline (Jan 31 for prior year)
    const f940Due = bankedIso(year, 0, 31);
    add({
      key: `irs-940-${year - 1}:${f940Due}`,
      category: "form_940",
      title: `IRS Form 940 Annual FUTA Return (${year - 1})`,
      dueDate: f940Due,
      authority: "IRS",
      description: `Annual Federal Unemployment (FUTA) Tax Return and Q4 FUTA deposit for tax year ${year - 1}.`,
      actionHint: "Download Form 940 summary in Payroll -> Tax Forms.",
    });

    // 5. Annual W-2 & 1099-NEC filing & furnishing deadline (Jan 31 for prior year)
    const w2Due = bankedIso(year, 0, 31);
    add({
      key: `irs-w2-1099-${year - 1}:${w2Due}`,
      category: "w2_1099",
      title: `Form W-2 & Form 1099-NEC Deadline (${year - 1})`,
      dueDate: w2Due,
      authority: "IRS / SSA",
      description: `Furnish Forms W-2 to employees and 1099-NEC to contractors, and file with SSA/IRS for ${year - 1}.`,
      actionHint: "Verify W-2 readiness & 1099-NEC totals in Payroll; employees can download copies in My Pay.",
    });

    // 6. State quarterly SUTA / wage report & state withholding deposit reminders
    const stateQuarters = [
      { label: `Q4 ${year - 1}`, taxYear: year - 1, q: 4, m0: 0, d: 31, y: year },
      { label: `Q1 ${year}`, taxYear: year, q: 1, m0: 3, d: 30, y: year },
      { label: `Q2 ${year}`, taxYear: year, q: 2, m0: 6, d: 31, y: year },
      { label: `Q3 ${year}`, taxYear: year, q: 3, m0: 9, d: 31, y: year },
    ];
    for (const sq of stateQuarters) {
      const dueDate = bankedIso(sq.y, sq.m0, sq.d);
      add({
        key: `state-${state.toLowerCase()}-suta-${sq.taxYear}-q${sq.q}:${dueDate}`,
        category: "state_deposit",
        title: `${state} Quarterly Unemployment (SUTA) Report & Payment (${sq.label})`,
        dueDate,
        authority: agency,
        description: `Quarterly wage report and state unemployment tax payment due to ${agency} for ${sq.label}.`,
        actionHint: `File quarterly wage report on the ${state} employer portal.`,
      });
    }

    if (!NO_STATE_INCOME_TAX.has(state)) {
      for (let m = 0; m < 12; m++) {
        const dueDate = bankedIso(year, m, 15);
        const priorMonthDate = new Date(Date.UTC(year, m - 1, 1));
        const priorMonthLabel = priorMonthDate.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
        add({
          key: `state-${state.toLowerCase()}-wh-${dueDate}`,
          category: "state_deposit",
          title: `${state} State Withholding Tax Deposit (${priorMonthLabel})`,
          dueDate,
          authority: agency,
          description: `Monthly state income tax withholding deposit to ${agency} for ${priorMonthLabel}.`,
          actionHint: `Submit withholding deposit via ${agency} online portal.`,
        });
      }
    }
  }

  return Array.from(items.values()).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
}

export function findDeadlinesDueForReminder(
  deadlines: TaxDeadlineItem[],
  leadDays = 3,
): TaxDeadlineItem[] {
  return deadlines.filter((d) => d.daysUntil >= 0 && d.daysUntil <= leadDays);
}
