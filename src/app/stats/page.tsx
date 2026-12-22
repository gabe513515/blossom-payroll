"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, hoursLabel, money } from "@/lib/api";
import { businessToday, formatDayLabel, formatRange } from "@/lib/dates";
import type { CoverageGap, OvertimeRisk } from "@/lib/types";
import { ManagerOnly, useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, PageHeader } from "@/components/ui";

type StatsResponse = {
  start: string;
  end: string;
  totals: {
    scheduledHours: number;
    actualHours: number;
    overtimeHours: number;
    scheduledCost: number;
    actualCost: number;
    pendingTimesheets: number;
    flaggedTimesheets: number;
  };
  days: { date: string; scheduledHours: number; actualHours: number }[];
  byDepartment: { department: string; scheduledHours: number; actualHours: number; actualCost: number }[];
  byRole: { role: string; actualHours: number; actualCost: number }[];
  overtimeAlerts: OvertimeRisk[];
  scheduledOvertime: OvertimeRisk[];
  gaps: CoverageGap[];
};

export default function StatsPage() {
  const access = useAccess();
  if (access.level !== "manager") return <ManagerOnly>{null}</ManagerOnly>;
  return <LaborDashboard />;
}

function LaborDashboard() {
  const [range, setRange] = useState<"period" | "week">("period");
  const [data, setData] = useState<StatsResponse | null>(null);
  const [error, setError] = useState("");

  async function load(nextRange = range) {
    try {
      const result = await api<StatsResponse>(`/api/stats?range=${nextRange}&date=${businessToday()}`);
      setData(result);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load labor statistics.");
    }
  }

  useEffect(() => {
    void load(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  return (
    <div>
      <PageHeader
        eyebrow="Labor statistics"
        title="Hours and cost"
        description="Totals are computed from the live schedule and timesheets. Overtime is hours over 40 in a Monday–Sunday week, paid at 1.5×."
        actions={
          <>
            <Button variant={range === "period" ? "primary" : "secondary"} onClick={() => setRange("period")}>
              Pay period
            </Button>
            <Button variant={range === "week" ? "primary" : "secondary"} onClick={() => setRange("week")}>
              This week
            </Button>
          </>
        }
      />
      <ErrorBanner message={error} />
      {data ? (
        <>
          <p className="mb-4 text-sm text-muted">{formatRange(data.start, data.end)}</p>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Actual labor cost" value={money(data.totals.actualCost)} hint={`Scheduled ${money(data.totals.scheduledCost)}`} />
            <Kpi label="Actual hours" value={hoursLabel(data.totals.actualHours)} hint={`Scheduled ${hoursLabel(data.totals.scheduledHours)}`} />
            <Kpi label="Overtime hours" value={hoursLabel(data.totals.overtimeHours)} hint={`${data.overtimeAlerts.length} overtime alerts`} />
            <Kpi
              label="Open timesheets"
              value={String(data.totals.pendingTimesheets)}
              hint={`${data.totals.flaggedTimesheets} flagged`}
            />
          </div>

          <div className="mb-4 grid gap-3 lg:grid-cols-2">
            <section className="rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-3 font-medium">Overtime alerts</h2>
              {data.overtimeAlerts.length === 0 ? (
                <p className="text-sm text-muted">No actual overtime in this range.</p>
              ) : (
                <ul className="grid gap-2">
                  {data.overtimeAlerts.map((alert) => (
                    <li key={`${alert.employeeId}-${alert.hours}`} className="flex items-center justify-between gap-3 text-sm">
                      <span>
                        {alert.employeeName}
                        <span className="block text-xs text-muted">{alert.departmentName}</span>
                      </span>
                      <Badge tone="bad">{hoursLabel(alert.hours)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-3 font-medium">Coverage gaps this week</h2>
              {data.gaps.length === 0 ? (
                <p className="text-sm text-muted">Coverage minimums are met.</p>
              ) : (
                <ul className="grid gap-2 text-sm">
                  {data.gaps.map((gap) => (
                    <li key={`${gap.date}-${gap.department}-${gap.startTime}`}>
                      {formatDayLabel(gap.date)} · {gap.department} · {gap.startTime}–{gap.endTime}
                      <span className="block text-xs text-muted">
                        {gap.scheduled} scheduled, {gap.required} required
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="mb-4 rounded-3xl border border-line bg-card p-4">
            <h2 className="mb-3 font-medium">Scheduled vs actual hours</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.days.map((day) => ({ ...day, label: formatDayLabel(day.date) }))}>
                  <CartesianGrid stroke="#d5e4f6" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={50} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="scheduledHours" name="Scheduled" fill="#1a6fe0" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="actualHours" name="Actual" fill="#e2558a" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-3 font-medium">Cost by department</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byDepartment} layout="vertical" margin={{ left: 24 }}>
                    <CartesianGrid stroke="#d5e4f6" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="department" width={110} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value) => money(Number(value))} />
                    <Bar dataKey="actualCost" name="Actual cost" fill="#1a6fe0" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-xs text-muted">Department cost is paid hours at the regular rate. The headline total includes the overtime premium.</p>
            </section>
            <section className="rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-3 font-medium">Cost by role</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byRole} layout="vertical" margin={{ left: 16 }}>
                    <CartesianGrid stroke="#d5e4f6" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="role" width={120} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value) => money(Number(value))} />
                    <Bar dataKey="actualCost" name="Actual cost" fill="#e2558a" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted">Loading labor statistics…</p>
      )}
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <section className="rounded-3xl border border-line bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-pine-deep">{value}</p>
      <p className="mt-1 text-sm text-muted">{hint}</p>
    </section>
  );
}
