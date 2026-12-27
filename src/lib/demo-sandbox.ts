import {
  OFFENSE_CATALOG,
  type OffenseTier,
  type ResultingLevel,
} from "./corrective-discipline";

export type DemoEmployee = {
  id: number;
  name: string;
  role: string;
  department: "Front of House" | "Kitchen" | "Operations" | "Management";
  payRate: number;
  regularHours: number;
  overtimeHours: number;
  clockedIn: boolean;
  lastPunchAt: string;
  timesheetReviewed: "pending" | "approved" | "denied";
  denialReason?: string;
  disciplineCount: number;
};

export type DemoShiftDay = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";

export type DemoShiftSlot = {
  day: DemoShiftDay;
  department: DemoEmployee["department"];
  requiredStaff: number;
  assignedEmployeeIds: number[];
};

export type DemoCorrectiveAction = {
  id: string;
  employeeId: number;
  employeeName: string;
  tier: OffenseTier;
  offenseCode: string;
  offenseLabel: string;
  resultingLevel: ResultingLevel;
  note: string;
  createdAt: string;
};

export type DemoPayrollLine = {
  employeeId: number;
  name: string;
  department: string;
  regularHours: number;
  overtimeHours: number;
  grossPay: number;
  federalTax: number;
  ficaTax: number;
  stateTax: number;
  netPay: number;
};

export type DemoPayrollSummary = {
  lines: DemoPayrollLine[];
  totalGross: number;
  totalTaxes: number;
  totalNet: number;
  employerFica: number;
  totalCashRequired: number;
};

export const DEMO_DAYS: DemoShiftDay[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const DEMO_COMPANY = {
  name: "Sunbelt Bistro & Market (Live Demo)",
  location: "Midland, TX",
  paySchedule: "Biweekly",
  employeeCount: 15,
};

export function createInitialDemoEmployees(): DemoEmployee[] {
  return [
    { id: 1, name: "Elena Ramirez", role: "General Manager", department: "Management", payRate: 34.0, regularHours: 80, overtimeHours: 0, clockedIn: true, lastPunchAt: "07:55 AM", timesheetReviewed: "approved", disciplineCount: 0 },
    { id: 2, name: "Marcus Vance", role: "Shift Lead", department: "Front of House", payRate: 22.5, regularHours: 76, overtimeHours: 4, clockedIn: true, lastPunchAt: "08:02 AM", timesheetReviewed: "pending", disciplineCount: 0 },
    { id: 3, name: "Sofia Chen", role: "Line Cook", department: "Kitchen", payRate: 21.0, regularHours: 80, overtimeHours: 6, clockedIn: true, lastPunchAt: "08:10 AM", timesheetReviewed: "approved", disciplineCount: 1 },
    { id: 4, name: "Devon Brooks", role: "Prep Cook", department: "Kitchen", payRate: 18.5, regularHours: 72, overtimeHours: 0, clockedIn: false, lastPunchAt: "Yesterday 04:30 PM", timesheetReviewed: "pending", disciplineCount: 0 },
    { id: 5, name: "Hannah Okafor", role: "Server", department: "Front of House", payRate: 16.5, regularHours: 68, overtimeHours: 2, clockedIn: true, lastPunchAt: "09:00 AM", timesheetReviewed: "approved", disciplineCount: 0 },
    { id: 6, name: "Carlos Mendez", role: "Sous Chef", department: "Kitchen", payRate: 27.0, regularHours: 80, overtimeHours: 5, clockedIn: true, lastPunchAt: "07:30 AM", timesheetReviewed: "approved", disciplineCount: 0 },
    { id: 7, name: "Tessa Nguyen", role: "Cashier", department: "Front of House", payRate: 17.0, regularHours: 64, overtimeHours: 0, clockedIn: false, lastPunchAt: "Yesterday 06:00 PM", timesheetReviewed: "pending", disciplineCount: 0 },
    { id: 8, name: "Jordan Patel", role: "Inventory Lead", department: "Operations", payRate: 23.0, regularHours: 78, overtimeHours: 0, clockedIn: true, lastPunchAt: "08:15 AM", timesheetReviewed: "approved", disciplineCount: 0 },
    { id: 9, name: "Brianna Cole", role: "Barista", department: "Front of House", payRate: 17.5, regularHours: 70, overtimeHours: 0, clockedIn: false, lastPunchAt: "Yesterday 03:15 PM", timesheetReviewed: "approved", disciplineCount: 0 },
    { id: 10, name: "Liam Gallagher", role: "Delivery Driver", department: "Operations", payRate: 19.5, regularHours: 74, overtimeHours: 3, clockedIn: true, lastPunchAt: "08:45 AM", timesheetReviewed: "pending", disciplineCount: 1 },
    { id: 11, name: "Aisha Hassan", role: "Host", department: "Front of House", payRate: 16.0, regularHours: 60, overtimeHours: 0, clockedIn: false, lastPunchAt: "Yesterday 05:00 PM", timesheetReviewed: "approved", disciplineCount: 0 },
    { id: 12, name: "Noah Morales", role: "Dishwasher", department: "Kitchen", payRate: 16.5, regularHours: 66, overtimeHours: 0, clockedIn: true, lastPunchAt: "08:30 AM", timesheetReviewed: "approved", disciplineCount: 0 },
    { id: 13, name: "Chloe Kim", role: "Assistant Manager", department: "Management", payRate: 28.0, regularHours: 80, overtimeHours: 2, clockedIn: true, lastPunchAt: "07:50 AM", timesheetReviewed: "approved", disciplineCount: 0 },
    { id: 14, name: "Isaiah Foster", role: "Receiving Clerk", department: "Operations", payRate: 20.0, regularHours: 75, overtimeHours: 0, clockedIn: false, lastPunchAt: "Yesterday 04:00 PM", timesheetReviewed: "approved", disciplineCount: 0 },
    { id: 15, name: "Maya Alvarez", role: "Server", department: "Front of House", payRate: 16.5, regularHours: 62, overtimeHours: 0, clockedIn: false, lastPunchAt: "Yesterday 08:00 PM", timesheetReviewed: "pending", disciplineCount: 0 },
  ];
}

export function createInitialDemoSchedule(): DemoShiftSlot[] {
  return [
    { day: "Mon", department: "Front of House", requiredStaff: 3, assignedEmployeeIds: [2, 5, 7] },
    { day: "Tue", department: "Front of House", requiredStaff: 3, assignedEmployeeIds: [2, 9, 11] },
    { day: "Wed", department: "Front of House", requiredStaff: 3, assignedEmployeeIds: [5, 7, 15] },
    { day: "Thu", department: "Front of House", requiredStaff: 3, assignedEmployeeIds: [2, 5] },
    { day: "Fri", department: "Front of House", requiredStaff: 4, assignedEmployeeIds: [2, 5, 7, 9] },
    { day: "Sat", department: "Front of House", requiredStaff: 4, assignedEmployeeIds: [2, 5, 11] },
    { day: "Sun", department: "Front of House", requiredStaff: 3, assignedEmployeeIds: [7, 9, 15] },

    { day: "Mon", department: "Kitchen", requiredStaff: 3, assignedEmployeeIds: [3, 4, 6] },
    { day: "Tue", department: "Kitchen", requiredStaff: 3, assignedEmployeeIds: [3, 6, 12] },
    { day: "Wed", department: "Kitchen", requiredStaff: 3, assignedEmployeeIds: [4, 6, 12] },
    { day: "Thu", department: "Kitchen", requiredStaff: 3, assignedEmployeeIds: [3, 4, 6] },
    { day: "Fri", department: "Kitchen", requiredStaff: 4, assignedEmployeeIds: [3, 4, 6, 12] },
    { day: "Sat", department: "Kitchen", requiredStaff: 4, assignedEmployeeIds: [3, 6, 12] },
    { day: "Sun", department: "Kitchen", requiredStaff: 2, assignedEmployeeIds: [4, 12] },

    { day: "Mon", department: "Operations", requiredStaff: 2, assignedEmployeeIds: [8, 10] },
    { day: "Tue", department: "Operations", requiredStaff: 2, assignedEmployeeIds: [8, 14] },
    { day: "Wed", department: "Operations", requiredStaff: 2, assignedEmployeeIds: [10, 14] },
    { day: "Thu", department: "Operations", requiredStaff: 2, assignedEmployeeIds: [8, 10] },
    { day: "Fri", department: "Operations", requiredStaff: 2, assignedEmployeeIds: [8, 14] },
    { day: "Sat", department: "Operations", requiredStaff: 2, assignedEmployeeIds: [10] },
    { day: "Sun", department: "Operations", requiredStaff: 1, assignedEmployeeIds: [14] },
  ];
}

export function computeScheduleCoveragePercent(slots: DemoShiftSlot[]): {
  coveragePercent: number;
  filledSlots: number;
  requiredSlots: number;
  openShifts: number;
} {
  let requiredSlots = 0;
  let filledSlots = 0;
  let openShifts = 0;
  for (const slot of slots) {
    requiredSlots += slot.requiredStaff;
    const filled = Math.min(slot.requiredStaff, slot.assignedEmployeeIds.length);
    filledSlots += filled;
    openShifts += Math.max(0, slot.requiredStaff - slot.assignedEmployeeIds.length);
  }
  const coveragePercent = requiredSlots === 0 ? 100 : Math.round((filledSlots / requiredSlots) * 100);
  return { coveragePercent, filledSlots, requiredSlots, openShifts };
}

export function toggleDemoShiftAssignment(
  slots: DemoShiftSlot[],
  day: DemoShiftDay,
  department: DemoEmployee["department"],
  employeeId: number,
): DemoShiftSlot[] {
  return slots.map((slot) => {
    if (slot.day !== day || slot.department !== department) return slot;
    const exists = slot.assignedEmployeeIds.includes(employeeId);
    return {
      ...slot,
      assignedEmployeeIds: exists
        ? slot.assignedEmployeeIds.filter((id) => id !== employeeId)
        : [...slot.assignedEmployeeIds, employeeId],
    };
  });
}

export function applyDemoClockAction(
  employees: DemoEmployee[],
  employeeId: number,
  action: "clock_in" | "clock_out",
  review?: { decision: "approved" | "denied"; reason?: string },
  timestampLabel = "Just now",
): DemoEmployee[] {
  if (action === "clock_in" && review?.decision === "denied" && !(review.reason ?? "").trim()) {
    throw new Error("A reason is required when denying a timesheet.");
  }
  return employees.map((emp) => {
    if (emp.id !== employeeId) return emp;
    return {
      ...emp,
      clockedIn: action === "clock_in",
      lastPunchAt: timestampLabel,
      timesheetReviewed: action === "clock_in" && review ? review.decision : emp.timesheetReviewed,
      denialReason: action === "clock_in" && review?.decision === "denied" ? review.reason?.trim() : undefined,
    };
  });
}

export function previewDemoDisciplineLevel(tier: OffenseTier, priorCount: number): ResultingLevel {
  if (tier === "serious") return "level_3";
  if (tier === "moderate") return priorCount >= 2 ? "level_3" : "level_2";
  if (priorCount <= 0) return "level_1";
  if (priorCount === 1) return "level_2";
  if (priorCount === 2) return "level_3";
  return "terminated";
}

export function createDemoCorrectiveAction(input: {
  employee: DemoEmployee;
  tier: OffenseTier;
  offenseCode: string;
  note: string;
}): DemoCorrectiveAction {
  const option = OFFENSE_CATALOG.find((o) => o.code === input.offenseCode && o.tier === input.tier);
  if (!option) throw new Error("Choose a valid offense option for the selected tier.");
  const resultingLevel = previewDemoDisciplineLevel(input.tier, input.employee.disciplineCount);
  return {
    id: `demo-ca-${Date.now()}-${input.employee.id}`,
    employeeId: input.employee.id,
    employeeName: input.employee.name,
    tier: input.tier,
    offenseCode: option.code,
    offenseLabel: option.label,
    resultingLevel,
    note: input.note.trim(),
    createdAt: "Just now (Sandbox)",
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calculateDemoPayroll(employees: DemoEmployee[], stateTaxRate = 0): DemoPayrollSummary {
  const lines: DemoPayrollLine[] = employees.map((emp) => {
    const regularPay = emp.regularHours * emp.payRate;
    const overtimePay = emp.overtimeHours * emp.payRate * 1.5;
    const grossPay = round2(regularPay + overtimePay);
    const federalTax = round2(grossPay * 0.12);
    const ficaTax = round2(grossPay * 0.0765);
    const stateTax = round2(grossPay * stateTaxRate);
    const netPay = round2(grossPay - federalTax - ficaTax - stateTax);
    return {
      employeeId: emp.id,
      name: emp.name,
      department: emp.department,
      regularHours: emp.regularHours,
      overtimeHours: emp.overtimeHours,
      grossPay,
      federalTax,
      ficaTax,
      stateTax,
      netPay,
    };
  });

  const totalGross = round2(lines.reduce((s, l) => s + l.grossPay, 0));
  const totalTaxes = round2(lines.reduce((s, l) => s + l.federalTax + l.ficaTax + l.stateTax, 0));
  const totalNet = round2(lines.reduce((s, l) => s + l.netPay, 0));
  const employerFica = round2(totalGross * 0.0765);
  const totalCashRequired = round2(totalGross + employerFica);
  return { lines, totalGross, totalTaxes, totalNet, employerFica, totalCashRequired };
}

export function formatDemoMoney(amount: number, masked: boolean): string {
  if (masked) return "****";
  return `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
