export type EmployeeStatus = "active" | "on_leave" | "inactive" | "terminated";
export type TerminationType = "voluntary" | "involuntary" | "other";
export type WorkerType = "w2" | "1099";
export type TimesheetStatus = "pending" | "approved" | "flagged";
export type PayFrequency = "weekly" | "biweekly" | "semimonthly" | "monthly";
export type AccessLevel = "manager" | "staff";

export type Promotion = {
  id: number;
  title: string;
  summary: string;
  details: string;
  discountPercent: number;
  startsOn: string;
  endsOn: string;
  active: boolean;
  live: boolean;
};

export type Department = {
  id: number;
  name: string;
  color: string;
  sortOrder: number;
  costCenterCode?: string;
  description?: string;
};

export type JobRole = {
  id: number;
  name: string;
  departmentId: number | null;
  departmentName: string;
  defaultPayRate: number;
};

export type Employee = {
  id: number;
  firstName: string;
  lastName: string;
  role: string;
  roleId: number | null;
  departmentId: number;
  departmentName: string;
  departmentColor: string;
  payRate: number;
  withholdingRate: number;
  retirementRate: number;
  payFrequency: PayFrequency;
  accessLevel: AccessLevel;
  appRole: "manager" | "employee";
  phone: string;
  email: string;
  hireDate: string;
  status: EmployeeStatus;
  terminatedAt?: string | null;
  terminationType?: TerminationType | "";
  terminationReason?: string;
  includeInFinalPay?: boolean;
  rehiredAt?: string | null;
  workerType?: WorkerType;
  priorYtdYear?: number | null;
  priorYtdGross?: number;
  priorYtdSsWages?: number;
  priorYtdFutaWages?: number;
  priorYtdFedWithholding?: number;
  priorYtdStateWithholding?: number;
  bankRouting?: string;
  bankAccount?: string;
  bankAccountType?: "checking" | "savings";
  bankAccountLast4?: string;
  achAuthorizedAt?: string | null;
  achAuthorizedVersion?: string;
  taxState?: string;
  locality?: string;
  tipCredit?: boolean;
  isTipped?: boolean;
  tippedWage?: number | null;
  costCenterCode?: string;
  worksiteName?: string;
  worksiteState?: string;
  worksiteMinWage?: number | null;
  federalWithholdingOverride?: number | null;
  stateWithholdingOverride?: number | null;
  ssWithholdingOverride?: number | null;
  medicareWithholdingOverride?: number | null;
  flatWithholdingOverride?: boolean;
  w4FilingStatus?: string;
  w4ExtraWithholding?: number;
  w4MultipleJobs?: boolean;
  w4DependentsAmount?: number;
  w4OtherIncome?: number;
  w4Deductions?: number;
  w4Exempt?: boolean;
  permissionRoleId?: number | null;
  worksiteId?: number | null;
  onboardingStatus?: "offer_sent" | "offer_accepted" | "offer_declined" | "in_progress" | "pending_verification" | "verified";
  i9Status?: "not_started" | "section_1_complete" | "verified";
  offerId?: number | null;
};

export type Shift = {
  id: number;
  employeeId: number;
  departmentId: number;
  date: string;
  startTime: string;
  endTime: string;
  overnight?: boolean;
  worksiteId?: number | null;
  notes: string;
  employeeName: string;
  role: string;
  departmentName: string;
  departmentColor: string;
  shiftType?: "standard" | "on_call" | "open";
  status?: "scheduled" | "absent" | "cancelled";
};

export type Timesheet = {
  id: number;
  employeeId: number;
  employeeName: string;
  role: string;
  departmentName: string;
  payRate: number;
  workDate: string;
  clockIn: string;
  clockOut: string;
  overnight?: boolean;
  missedPunch?: boolean;
  correctionReason?: string;
  geofenceFlagged?: boolean;
  breakMinutes: number;
  paidHours: number;
  laborCost: number;
  tips: number;
  cashTips?: number;
  chargedTips?: number;
  worksiteId?: number | null;
  departmentId?: number | null;
  status: TimesheetStatus;
  managerNote: string;
  shiftId: number | null;
};

export type PayRunStatus = "preview" | "processed" | "paid";

export type PayStub = {
  employeeId: number;
  employeeName: string;
  workerType?: WorkerType;
  role: string;
  departmentName: string;
  regularHours: number;
  overtimeHours: number;
  payRate: number;
  regularPay: number;
  overtimePay: number;
  tips: number;
  cashTips?: number;
  chargedTips?: number;
  worksiteId?: number | null;
  departmentId?: number | null;
  grossPay: number;
  withholdingRate: number;
  withholding: number;
  federalWithholding?: number;
  stateWithholding?: number;
  socialSecurity?: number;
  medicare?: number;
  additionalMedicare?: number;
  localWithholding?: number;
  sdiWithholding?: number;
  pfmlWithholding?: number;
  doubleTimeHours?: number;
  doubleTimePay?: number;
  bonusPay?: number;
  commissionPay?: number;
  reimbursementPay?: number;
  garnishmentTotal?: number;
  mealPenaltyPay?: number;
  tipMakeupPay?: number;
  garnishmentLines?: Array<{ id: number; amount: number; payee: string }>;
  eligibleWages: number;
  retirementRate: number;
  retirementEmployee: number;
  retirementEmployer: number;
  otherDeductions?: number;
  netPay: number;
};

export type Benefit = {
  id: number;
  name: string;
  category: string;
  summary: string;
  details: string;
  employerPaid: string;
};

export type BenefitEnrollment = {
  employeeId: number;
  employeeName: string;
  benefitId: number;
  benefitName: string;
  status: "enrolled" | "eligible" | "waived";
  retirementRate: number;
};

export type JobOpening = {
  id: number;
  title: string;
  departmentId: number;
  departmentName: string;
  payMin: number;
  payMax: number;
  status: "open" | "closed";
  summary: string;
};

export type Candidate = {
  id: number;
  openingId: number;
  openingTitle: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  stage: "applied" | "interview" | "offer" | "hired" | "declined";
  notes: string;
  employeeId: number | null;
};

export type OnboardingTask = {
  id: number;
  employeeId: number;
  employeeName: string;
  title: string;
  detail: string;
  done: boolean;
  sortOrder: number;
};

export type PayrollException = {
  timesheetId: number;
  employeeName: string;
  workDate: string;
  status: TimesheetStatus;
  reason: string;
};

export type Policy = {
  id: number;
  title: string;
  category: string;
  summary: string;
  body: string;
  updatedAt: string;
};

export type CoverageGap = {
  date: string;
  department: string;
  startTime: string;
  endTime: string;
  scheduled: number;
  required: number;
};

export type OvertimeRisk = {
  employeeId: number;
  employeeName: string;
  departmentName: string;
  hours: number;
  kind: "scheduled" | "actual";
};
