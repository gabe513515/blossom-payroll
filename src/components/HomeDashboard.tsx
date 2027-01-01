"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { canRunPayroll, useAccess } from "@/components/AccessProvider";
import { ClockPanel } from "@/components/ClockPanel";
import { MaskedMoney, PayRevealToggle } from "@/components/MaskedMoney";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { EmployerOnboardingChecklist } from "@/components/EmployerOnboardingChecklist";
import { PayrollReminderBanner } from "@/components/PayrollReminderBanner";
import { PosUpsellCard } from "@/components/PosUpsellCard";
import { ReferralShareCard } from "@/components/ReferralShareCard";
import { api, hoursLabel, money } from "@/lib/api";
import { formatDayLabel, formatTime } from "@/lib/dates";
import type {
  EmployerOnboardingChecklist as ChecklistData,
  FirstPayrollSetupChecklist,
} from "@/lib/employer-onboarding";
import type { ReminderBannerData } from "@/lib/payroll-reminders";

type AlertRow = { id: string; title: string; detail: string; href: string };

type TeamDashboard = {
  payday: string;
  hours: number;
  gross: number | null;
  pendingTimesheets: number;
  pendingPto: number;
  onboardingInProgress: number;
  clockedIn: Array<{ employeeId: number; name: string }>;
  alerts: AlertRow[];
  showPay: boolean;
  employerOnboarding?: ChecklistData | null;
  firstPayrollSetup?: FirstPayrollSetupChecklist | null;
  payrollReminders?: ReminderBannerData | null;
  annualSwitchPrompt?: { show: boolean; finalizedPayRuns: number; planTier: string | null } | null;
};

type EmployeeDashboard = {
  payday: string;
  hours: number;
  estimatedEarnings: number;
  clock?: { clockedIn: boolean; onMeal: boolean; onBreak: boolean };
  nextShift: { date: string; startTime: string; endTime: string } | null;
  latestStub: { runId: number; netPay: number; periodEnd: string } | null;
  ptoBalance: number;
  employeeId: number;
  jobInfo?: {
    fullName: string;
    role: string;
    departmentName: string;
    companyName: string;
    workerType: string;
    payRate: number;
    payFrequency: string;
    hireDate: string;
    email: string;
    phone: string;
    bankAccountLast4: string;
    bankAccountType: string;
  } | null;
  w2Summary?: { year: number; wages: number; withheld: number } | null;
};

export function HomeDashboard() {
  const access = useAccess();
  const [payVisible, setPayVisible] = useState(false);
  const payroll = canRunPayroll(access);
  const team = access.role !== "employee";
  const [teamData, setTeamData] = useState<TeamDashboard | null>(null);
  const [employeeData, setEmployeeData] = useState<EmployeeDashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<TeamDashboard & EmployeeDashboard>("/api/dashboard")
      .then((result) => {
        if (team) setTeamData(result);
        else setEmployeeData(result);
        setError("");
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the dashboard."));
  }, [team]);

  if (!team) {
    const job = employeeData?.jobInfo;
    return (
      <div>
        <section className="mb-5 rounded-[2rem] border border-line bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Employee Portal</p>
            <PayRevealToggle visible={payVisible} onToggle={() => setPayVisible((open) => !open)} />
          </div>
          <h1 className="mt-2 font-display text-4xl text-pine-deep">
            Welcome,{" "}
            {access.employeeId ? <EmployeeNameButton employeeId={access.employeeId}>{access.name}</EmployeeNameButton> : access.name}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {job
              ? `${job.role}${job.departmentName ? ` · ${job.departmentName}` : ""}${job.companyName ? ` at ${job.companyName}` : ""}. Your schedule, timesheets, pay stubs, W-2 summary, and job info all live here.`
              : "Your schedule, clock, timesheets, pay stubs, W-2 summary, and job info all live here."}
          </p>
        </section>
        {error ? <p className="mb-4 text-sm text-alert">{error}</p> : null}
        {access.employeeId ? <ClockPanel large /> : null}

        <section aria-label="Employee Portal quick links" className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <PortalCard href="/my-hr" title="My HR" detail="Job, pay, benefits, schedule, and documents" />
          <PortalCard href="/schedule" title="My Schedule" detail="See upcoming shifts and shift times" />
          <PortalCard href="/timesheets" title="My Timesheets" detail="Review your logged hours and approvals" />
          <PortalCard href="/my-pay#paystubs" title="Pay Stubs" detail="View and print every pay stub" />
          <PortalCard href="/my-pay#w2" title="W-2 & Tax Docs" detail="Year-to-date wages and tax totals" />
          <PortalCard href="/my-pay#job-info" title="My Job Info" detail="Role, pay rate, hire date & payout method" />
          <PortalCard href="/pto" title="Time Off (PTO)" detail="Check balance and request time off" />
        </section>

        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <Kpi label="Live clock" value={employeeData?.clock?.clockedIn ? "Clocked in" : "Clocked out"} hint="Today's punch status" />
          <Kpi label="Current-period hours" value={hoursLabel(employeeData?.hours ?? 0)} hint={`Estimated earnings ${payVisible ? money(employeeData?.estimatedEarnings ?? 0) : "****"}`} />
          <Kpi label="Next payday" value={employeeData ? formatDayLabel(employeeData.payday) : "—"} hint="Company payday" />
          <Kpi
            label="Next shift"
            value={employeeData?.nextShift ? formatDayLabel(employeeData.nextShift.date) : "None scheduled"}
            hint={employeeData?.nextShift ? `${formatTime(employeeData.nextShift.startTime)} – ${formatTime(employeeData.nextShift.endTime)}` : "Check My Schedule"}
          />
          <Kpi label="PTO balance" value={`${employeeData?.ptoBalance ?? 0} h`} hint="Remaining paid time off" />
          <Link href="/my-pay#paystubs" className="rounded-3xl border border-line bg-white p-4">
            <p className="text-xs uppercase tracking-wide text-muted">Latest net pay</p>
            <p className="mt-2 font-display text-3xl text-pine-deep">
              {employeeData?.latestStub ? <MaskedMoney value={employeeData.latestStub.netPay} visible={payVisible} /> : "No stub yet"}
            </p>
            <p className="mt-1 text-sm text-pine">Open Pay Stubs &amp; W-2</p>
          </Link>
        </div>

        {job ? (
          <section className="rounded-3xl border border-line bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Job snapshot</p>
                <h2 className="mt-1 font-display text-2xl text-pine-deep">My Job Info</h2>
              </div>
              <Link href="/my-pay#job-info" className="text-sm font-semibold text-pine underline">
                Open full Job Info &amp; W-2
              </Link>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-2xl bg-paper p-3">
                <dt className="text-xs text-muted">Role &amp; Department</dt>
                <dd className="mt-0.5 font-semibold text-pine-deep">{job.role}{job.departmentName ? ` · ${job.departmentName}` : ""}</dd>
              </div>
              <div className="rounded-2xl bg-paper p-3">
                <dt className="text-xs text-muted">Pay Rate &amp; Type</dt>
                <dd className="mt-0.5 font-semibold text-pine-deep">
                  {payVisible ? `${money(job.payRate)}/hr` : "****"} · {job.workerType === "1099" ? "1099 Contractor" : "W-2 Employee"}
                </dd>
              </div>
              <div className="rounded-2xl bg-paper p-3">
                <dt className="text-xs text-muted">Direct Deposit / Payout</dt>
                <dd className="mt-0.5 font-semibold text-pine-deep">
                  {job.bankAccountLast4 ? `Account ending ••••${job.bankAccountLast4}` : "Paper check / Not set yet"}
                </dd>
              </div>
            </dl>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <section className="mb-5 rounded-[2rem] border border-line bg-white p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">
          {payroll ? access.companyName || "Company dashboard" : "Manager dashboard"}
        </p>
        <h1 className="mt-2 font-display text-4xl text-pine-deep">Today at a glance</h1>
        <p className="mt-2 text-sm text-muted">
          {payroll
            ? "Hours, payday, approvals, and payroll warnings for this company."
            : "Approve hours and PTO, and watch coverage. Company payroll totals stay with the admin."}
        </p>
      </section>
      {error ? <p className="mb-4 text-sm text-alert">{error}</p> : null}
      {access.role === "admin" ? <PayrollReminderBanner reminders={teamData?.payrollReminders} /> : null}
      {access.role === "admin" && teamData?.annualSwitchPrompt?.show ? (
        <section className="mb-4 rounded-3xl border border-pine/30 bg-[#f4f8ff] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">
                {teamData.annualSwitchPrompt.finalizedPayRuns} pay runs completed
              </p>
              <h2 className="mt-1 font-display text-xl text-pine-deep">
                Lock in 2 months free with annual billing
              </h2>
              <p className="mt-1 text-sm text-muted">
                Switch from monthly to annual billing in one click and save 2 full months every year.
              </p>
            </div>
            <Link
              href="/billing?interval=year"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-pine px-4 text-sm font-semibold text-white"
            >
              Switch to annual
            </Link>
          </div>
        </section>
      ) : null}
      {access.role === "admin" ? <EmployerOnboardingChecklist checklist={teamData?.employerOnboarding} setup={teamData?.firstPayrollSetup} /> : null}
      {access.role === "admin" ? <PosUpsellCard /> : null}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Kpi label="Next payday" value={teamData ? formatDayLabel(teamData.payday) : "—"} hint="Company payday" />
        <Kpi label="Current-period hours" value={hoursLabel(teamData?.hours ?? 0)} hint="All recorded hours this period" />
        {teamData?.showPay ? <Kpi label="Current-period gross" value={money(teamData.gross ?? 0)} hint="Preview from approved hours" /> : null}
        <Kpi label="Pending timesheets" value={String(teamData?.pendingTimesheets ?? 0)} hint="Waiting for approval" />
        <Kpi label="Pending PTO" value={String(teamData?.pendingPto ?? 0)} hint="Time-off requests" />
        <Kpi label="Onboarding in progress" value={String(teamData?.onboardingInProgress ?? 0)} hint="Incomplete checklists" />
        <Kpi
          label="Clocked in now"
          value={String(teamData?.clockedIn.length ?? 0)}
          hint={teamData?.clockedIn.map((row) => row.name).join(", ") || "Nobody is on the clock"}
        />
      </div>

      <section className="mb-5 rounded-3xl border border-line bg-white p-4">
        <h2 className="font-medium">Needs your attention</h2>
        {(teamData?.alerts.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-muted">No I-9 verifications, missed clock-outs, overtime, meal, or geofence alerts.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {teamData?.alerts.map((alert) => (
              <li key={alert.id}>
                <Link href={alert.href} className="block rounded-2xl bg-paper px-3 py-3">
                  <p className="font-medium">{alert.title}</p>
                  <p className="text-sm text-muted">{alert.detail}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {payroll ? (
          <Link href="/payroll" className="rounded-3xl border border-line bg-white p-4 font-medium text-pine-deep">
            Run payroll
          </Link>
        ) : null}
        <Link href="/timesheets" className="rounded-3xl border border-line bg-white p-4 font-medium text-pine-deep">
          Approve hours
        </Link>
        {payroll ? (
          <Link href="/directory" className="rounded-3xl border border-line bg-white p-4 font-medium text-pine-deep">
            Add employee
          </Link>
        ) : null}
        <Link href="/hiring" className="rounded-3xl border border-line bg-white p-4 font-medium text-pine-deep">
          Send offer
        </Link>
      </section>
      {access.role === "admin" ? <ReferralShareCard /> : null}
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-pine-deep">{value}</p>
      <p className="mt-1 text-sm text-muted">{hint}</p>
    </section>
  );
}

function PortalCard({ href, title, detail }: { href: string; title: string; detail: string }) {
  return (
    <Link href={href} className="rounded-3xl border border-line bg-white p-4 transition hover:border-pine">
      <p className="font-semibold text-pine-deep">{title}</p>
      <p className="mt-1 text-xs leading-5 text-muted">{detail}</p>
    </Link>
  );
}
