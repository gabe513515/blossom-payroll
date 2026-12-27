"use client";

import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { canManageHiring, useAccess } from "@/components/AccessProvider";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { Badge, Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";
import { api, hoursLabel } from "@/lib/api";
import { formatDayLabel, formatRange } from "@/lib/dates";

type Delta = { previous: number; change: number; changePercent: number | null };

type Analytics = {
  start: string;
  end: string;
  groupBy: "employee" | "department" | "role";
  departments: Array<{ id: number; name: string }>;
  roles: string[];
  worksites: Array<{ id: number; name: string }>;
  totals: {
    scheduledHours: number;
    actualHours: number;
    utilizationRate: number;
    overtimeHours: number;
    approvedHours: number;
    pendingHours: number;
    attendanceCompliance: number;
  };
  deltas: {
    scheduledHours: Delta;
    actualHours: Delta;
    utilizationRate: Delta;
    overtimeHours: Delta;
    approvedHours: Delta;
    attendanceCompliance: Delta;
  };
  days: Array<{ date: string; scheduledHours: number; actualHours: number; overtimeHours: number; utilizationRate: number }>;
  attendance: { compliant: number; late: number; absent: number; rate: number };
  hoursByStatus: { approved: number; pending: number };
  payrollReady: {
    approvedHours: number;
    overtimeHours: number;
    doubleTimeHours: number;
    payableHours: number;
    doubleTimeApplies: boolean;
  };
  rows: Array<{
    id: number | string;
    employeeId: number | null;
    name: string;
    role: string;
    departmentName: string;
    scheduledHours: number;
    actualHours: number;
    utilizationRate: number;
    overtimeHours: number;
    approvedHours: number;
    attendanceCompliance: number;
  }>;
};

export default function TimesheetAnalyticsPage() {
  const access = useAccess();
  const router = useRouter();
  const allowed = canManageHiring(access);
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [groupBy, setGroupBy] = useState<"employee" | "department" | "role">("employee");
  const [departmentId, setDepartmentId] = useState("");
  const [role, setRole] = useState("");
  const [worksiteId, setWorksiteId] = useState("");

  async function load(next?: { start?: string; end?: string; groupBy?: typeof groupBy; departmentId?: string; role?: string; worksiteId?: string }) {
    const params = new URLSearchParams();
    const nextStart = next?.start ?? start;
    const nextEnd = next?.end ?? end;
    if (nextStart) params.set("start", nextStart);
    if (nextEnd) params.set("end", nextEnd);
    params.set("groupBy", next?.groupBy ?? groupBy);
    const nextDepartment = next?.departmentId ?? departmentId;
    const nextRole = next?.role ?? role;
    const nextWorksite = next?.worksiteId ?? worksiteId;
    if (nextDepartment) params.set("departmentId", nextDepartment);
    if (nextRole) params.set("role", nextRole);
    if (nextWorksite) params.set("worksiteId", nextWorksite);
    try {
      const result = await api<Analytics>(`/api/timesheet-analytics?${params.toString()}`);
      setData(result);
      setStart(result.start);
      setEnd(result.end);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load timesheet analytics.");
    }
  }

  useEffect(() => {
    if (!allowed) {
      router.replace("/clock");
      return;
    }
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  const chartDays = useMemo(
    () => (data?.days ?? []).map((day) => ({ ...day, label: formatDayLabel(day.date) })),
    [data],
  );

  if (!allowed) {
    return (
      <section className="rounded-3xl border border-line bg-card p-5">
        <h1 className="font-display text-3xl text-pine-deep">Managers and company admins only</h1>
        <p className="mt-2 text-sm leading-6 text-muted">Timesheet analytics stay with managers, company admins, and anyone acting as an authorized manager.</p>
      </section>
    );
  }

  function downloadCsv() {
    if (!data) return;
    const header = ["Name", "Role", "Department", "Scheduled hours", "Actual hours", "Utilization %", "Overtime hours", "Approved hours", "Attendance %"];
    const lines = [
      header.join(","),
      ...data.rows.map((row) =>
        [row.name, row.role, row.departmentName, row.scheduledHours, row.actualHours, row.utilizationRate, row.overtimeHours, row.approvedHours, row.attendanceCompliance]
          .map((value) => `"${String(value).replaceAll('"', '""')}"`)
          .join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `timesheet-analytics-${data.start}-to-${data.end}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Hours"
        title="Timesheet analytics"
        description="Scheduled hours, actual hours, overtime, attendance, and payroll-ready totals from live timesheets."
        actions={
          <Button variant="secondary" onClick={downloadCsv} disabled={!data}>
            <Download size={16} />
            Download CSV
          </Button>
        }
      />
      <ErrorBanner message={error} />

      <section className="grid gap-3 rounded-3xl border border-line bg-card p-4 md:grid-cols-2 xl:grid-cols-6">
        <Field label="Start">
          <input className={inputClass} type="date" value={start} onChange={(event) => setStart(event.target.value)} />
        </Field>
        <Field label="End">
          <input className={inputClass} type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
        </Field>
        <Field label="Group by">
          <select className={inputClass} value={groupBy} onChange={(event) => setGroupBy(event.target.value as typeof groupBy)}>
            <option value="employee">Employee</option>
            <option value="department">Department</option>
            <option value="role">Role</option>
          </select>
        </Field>
        <Field label="Department">
          <select className={inputClass} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
            <option value="">All departments</option>
            {(data?.departments ?? []).map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Role">
          <select className={inputClass} value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="">All roles</option>
            {(data?.roles ?? []).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Worksite">
          <select className={inputClass} value={worksiteId} onChange={(event) => setWorksiteId(event.target.value)}>
            <option value="">All worksites</option>
            {(data?.worksites ?? []).map((site) => (
              <option key={site.id} value={site.id}>
                {site.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex flex-wrap gap-2 md:col-span-2 xl:col-span-6">
          <Button onClick={() => void load()}>Apply filters</Button>
          <Button
            variant="secondary"
            onClick={() => {
              setDepartmentId("");
              setRole("");
              setWorksiteId("");
              setGroupBy("employee");
              void load({ departmentId: "", role: "", worksiteId: "", groupBy: "employee", start: "", end: "" });
            }}
          >
            Clear all
          </Button>
        </div>
      </section>

      {data ? (
        <>
          <p className="text-sm text-muted">{formatRange(data.start, data.end)}</p>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Kpi label="Scheduled hours" value={hoursLabel(data.totals.scheduledHours)} delta={data.deltas.scheduledHours} />
            <Kpi label="Actual hours" value={hoursLabel(data.totals.actualHours)} delta={data.deltas.actualHours} />
            <Kpi label="Utilization" value={`${data.totals.utilizationRate.toFixed(1)}%`} delta={data.deltas.utilizationRate} />
            <Kpi label="Overtime hours" value={hoursLabel(data.totals.overtimeHours)} delta={data.deltas.overtimeHours} />
            <Kpi label="Approved hours" value={hoursLabel(data.totals.approvedHours)} delta={data.deltas.approvedHours} />
            <Kpi label="Attendance compliance" value={`${data.totals.attendanceCompliance.toFixed(1)}%`} delta={data.deltas.attendanceCompliance} />
          </section>

          <section className="grid gap-3 xl:grid-cols-3">
            <ChartCard title="Utilization trend">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={chartDays}>
                  <CartesianGrid stroke="#d5e4f6" />
                  <XAxis dataKey="label" hide={chartDays.length > 10} />
                  <YAxis />
                  <Tooltip />
                  <Line type="monotone" dataKey="utilizationRate" name="Utilization %" stroke="#1a6fe0" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard title="Scheduled vs actual hours">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartDays}>
                  <CartesianGrid stroke="#d5e4f6" />
                  <XAxis dataKey="label" hide={chartDays.length > 10} />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="scheduledHours" name="Scheduled" fill="#1a6fe0" />
                  <Bar dataKey="actualHours" name="Actual" fill="#1f8a5b" />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard title="Overtime trend">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={chartDays}>
                  <CartesianGrid stroke="#d5e4f6" />
                  <XAxis dataKey="label" hide={chartDays.length > 10} />
                  <YAxis />
                  <Tooltip />
                  <Line type="monotone" dataKey="overtimeHours" name="Overtime hours" stroke="#e2558a" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
          </section>

          <section className="grid gap-3 xl:grid-cols-3">
            <ChartCard title="Attendance">
              <Donut
                center={`${data.attendance.rate.toFixed(1)}%`}
                caption="On time"
                slices={[
                  { label: "On time", value: data.attendance.compliant, color: "#1f8a5b" },
                  { label: "Late", value: data.attendance.late, color: "#c48a1a" },
                  { label: "No punch", value: data.attendance.absent, color: "#c23b45" },
                ]}
              />
            </ChartCard>
            <ChartCard title="Hours by status">
              <Donut
                center={hoursLabel(data.hoursByStatus.approved + data.hoursByStatus.pending)}
                caption="Recorded hours"
                slices={[
                  { label: "Approved", value: data.hoursByStatus.approved, color: "#1a6fe0" },
                  { label: "Pending", value: data.hoursByStatus.pending, color: "#c48a1a" },
                ]}
              />
            </ChartCard>
            <section className="rounded-3xl border border-line bg-card p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="font-medium">Payroll-ready hours</h2>
                <Badge tone="pine">Approved only</Badge>
              </div>
              <dl className="grid gap-2 text-sm">
                <Row label="Approved hours" value={hoursLabel(data.payrollReady.approvedHours)} />
                <Row label="Overtime hours" value={hoursLabel(data.payrollReady.overtimeHours)} />
                <Row
                  label="Double-time hours"
                  value={data.payrollReady.doubleTimeApplies ? hoursLabel(data.payrollReady.doubleTimeHours) : "Not used"}
                />
                <Row label="Payable hours" value={hoursLabel(data.payrollReady.payableHours)} />
              </dl>
              <p className="mt-3 text-sm text-muted">Approved hours can move into payroll. Pending hours stay out until a manager approves them.</p>
            </section>
          </section>

          <section className="overflow-x-auto rounded-3xl border border-line bg-card">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <h2 className="font-medium">Timesheet summary</h2>
              <Button variant="secondary" onClick={downloadCsv}>
                <Download size={16} />
                Download table
              </Button>
            </div>
            <table className="min-w-[720px] w-full text-left text-sm">
              <thead className="border-y border-line text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-3 py-3 font-medium">Scheduled</th>
                  <th className="px-3 py-3 font-medium">Actual</th>
                  <th className="px-3 py-3 font-medium">Utilization</th>
                  <th className="px-3 py-3 font-medium">Overtime</th>
                  <th className="px-3 py-3 font-medium">Approved</th>
                  <th className="px-3 py-3 font-medium">Attendance</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={String(row.id)} className="border-b border-line last:border-b-0">
                    <td className="px-4 py-3">
                      {row.employeeId ? <EmployeeNameButton employeeId={row.employeeId}>{row.name}</EmployeeNameButton> : row.name}
                      <p className="text-xs text-muted">
                        {[row.role, row.departmentName].filter(Boolean).join(" · ")}
                      </p>
                    </td>
                    <td className="px-3 py-3">{hoursLabel(row.scheduledHours)}</td>
                    <td className="px-3 py-3">{hoursLabel(row.actualHours)}</td>
                    <td className="px-3 py-3">{row.utilizationRate.toFixed(1)}%</td>
                    <td className="px-3 py-3">{hoursLabel(row.overtimeHours)}</td>
                    <td className="px-3 py-3">{hoursLabel(row.approvedHours)}</td>
                    <td className="px-3 py-3">{row.attendanceCompliance.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      ) : null}
    </div>
  );
}

function Kpi({ label, value, delta }: { label: string; value: string; delta: Delta }) {
  const up = delta.change > 0;
  return (
    <section className="rounded-3xl border border-line bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-pine-deep">{value}</p>
      <p className="mt-1 text-sm text-muted">
        Previous {delta.previous}
        {delta.changePercent == null ? "" : ` · ${up ? "+" : ""}${delta.changePercent.toFixed(1)}%`}
      </p>
    </section>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-card p-4">
      <h2 className="mb-3 font-medium">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function Donut({
  center,
  caption,
  slices,
}: {
  center: string;
  caption: string;
  slices: Array<{ label: string; value: number; color: string }>;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="grid gap-3 sm:grid-cols-[140px_1fr] sm:items-center">
      <div className="relative mx-auto h-32 w-32">
        <svg viewBox="0 0 120 120" className="h-32 w-32 -rotate-90" aria-hidden="true">
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#d5e4f6" strokeWidth="12" />
          {slices.map((slice) => {
            const length = (slice.value / total) * circumference;
            const circle = (
              <circle
                key={slice.label}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth="12"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
              />
            );
            offset += length;
            return circle;
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="font-display text-xl text-pine-deep">{center}</p>
            <p className="text-[11px] text-muted">{caption}</p>
          </div>
        </div>
      </div>
      <ul className="grid gap-2 text-sm">
        {slices.map((slice) => (
          <li key={slice.label} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: slice.color }} />
              {slice.label}
            </span>
            <span className="font-medium">{slice.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
