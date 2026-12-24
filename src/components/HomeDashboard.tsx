"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { canRunPayroll, useAccess } from "@/components/AccessProvider";
import { ClockPanel } from "@/components/ClockPanel";
import { PosUpsellCard } from "@/components/PosUpsellCard";
import { api, hoursLabel, money } from "@/lib/api";
import { formatDayLabel, formatTime } from "@/lib/dates";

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
};

export function HomeDashboard() {
  const access = useAccess();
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
    return (
      <div>
        <section className="mb-5 rounded-[2rem] border border-line bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Employee Portal</p>
          <h1 className="mt-2 font-display text-4xl text-pine-deep">Welcome, {access.name}</h1>
          <p className="mt-2 text-sm text-muted">Your clock, hours, payday, and pay stubs stay on this page.</p>
        </section>
        {error ? <p className="mb-4 text-sm text-alert">{error}</p> : null}
        {access.employeeId ? <ClockPanel large /> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Kpi label="Live clock" value={employeeData?.clock?.clockedIn ? "Clocked in" : "Clocked out"} hint="Today's punch status" />
          <Kpi label="Current-period hours" value={hoursLabel(employeeData?.hours ?? 0)} hint={`Estimated earnings ${money(employeeData?.estimatedEarnings ?? 0)}`} />
          <Kpi label="Next payday" value={employeeData ? formatDayLabel(employeeData.payday) : "—"} hint="Company payday" />
          <Kpi
            label="Next shift"
            value={employeeData?.nextShift ? formatDayLabel(employeeData.nextShift.date) : "None scheduled"}
            hint={employeeData?.nextShift ? `${formatTime(employeeData.nextShift.startTime)} – ${formatTime(employeeData.nextShift.endTime)}` : "Check the schedule"}
          />
          <Kpi label="PTO balance" value={`${employeeData?.ptoBalance ?? 0} h`} hint="Remaining paid time off" />
          <Link href="/my-pay" className="rounded-3xl border border-line bg-white p-4">
            <p className="text-xs uppercase tracking-wide text-muted">Latest net pay</p>
            <p className="mt-2 font-display text-3xl text-pine-deep">
              {employeeData?.latestStub ? money(employeeData.latestStub.netPay) : "No stub yet"}
            </p>
            <p className="mt-1 text-sm text-pine">Open My Pay</p>
          </Link>
        </div>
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
