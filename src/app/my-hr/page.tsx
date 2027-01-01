"use client";

import Link from "next/link";
import { ChevronRight, CreditCard, Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useAccess } from "@/components/AccessProvider";
import { CorrectiveActionList, type CorrectiveActionView } from "@/components/CorrectiveActionList";
import { HrDocumentsPanel } from "@/components/HrDocumentsPanel";
import { MaskedMoney } from "@/components/MaskedMoney";
import { PayRingChart } from "@/components/PayRingChart";
import { Badge, Button, ErrorBanner } from "@/components/ui";
import { api } from "@/lib/api";
import type { DisciplinaryLevel } from "@/lib/corrective-discipline";
import { formatDayLabel, formatTime } from "@/lib/dates";
import { asPayFrequency, payFrequencyLabel } from "@/lib/pay-schedule";

type MyHr = {
  employee: {
    id: number;
    firstName: string;
    lastName: string;
    role: string;
    departmentName: string;
    email: string;
    phone: string;
    hireDate: string;
    workerType: string;
    payFrequency: string;
    status: string;
  };
  pay: {
    employee: {
      payRate: number;
      retirementRate: number;
      withholdingRate: number;
      flatWithholdingOverride: boolean;
      w4FilingStatus: string;
      w4ExtraWithholding: number;
    };
    latest: {
      start: string;
      end: string;
      grossPay: number;
      withholding: number;
      federalWithholding: number;
      stateWithholding: number;
      socialSecurity: number;
      medicare: number;
      retirementEmployee: number;
      otherDeductions: number;
      netPay: number;
      regularHours: number;
      overtimeHours: number;
    } | null;
    ytd: {
      year: number;
      wages: number;
      withheld: number;
      federalWithholding: number;
      stateWithholding: number;
      socialSecurity: number;
      medicare: number;
      deferrals: number;
    };
  };
  payday: string;
  clock: {
    today: string;
    status: { clockedIn: boolean; onMeal: boolean; onBreak: boolean } | null;
    nextShifts: Array<{ id: number; date: string; startTime: string; endTime: string; role: string; departmentName: string }>;
    punchesToday: number;
  };
  ptoBalance: number;
  benefits: Array<{ id: number; name: string; category: string; summary: string; status: string }>;
  policies: Array<{ id: number; title: string; category: string; summary: string }>;
  documents: Array<{ id: number; title: string; category: string; requiresAck: boolean; acknowledged: boolean }>;
  corrective: {
    standing: DisciplinaryLevel;
    standingLabel: string;
    actions: CorrectiveActionView[];
  };
};

export default function MyHrPage() {
  const access = useAccess();
  const [data, setData] = useState<MyHr | null>(null);
  const [error, setError] = useState("");
  const [payVisible, setPayVisible] = useState(false);
  const [section, setSection] = useState<"pay" | "personal" | "schedule" | "standing" | "benefits" | "documents" | "team">("pay");
  const [team, setTeam] = useState<Array<{ id: number; firstName: string; lastName: string; role: string; departmentName: string }>>([]);

  async function reload() {
    const result = await api<MyHr>("/api/my-hr");
    setData(result);
    setError("");
  }

  useEffect(() => {
    if (access.employeeId == null) {
      setError("Link your staff record to open My HR.");
      return;
    }
    reload().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load My HR."));
    api<{ employees: Array<{ id: number; firstName: string; lastName: string; role: string; departmentName: string }> }>("/api/schedule?view=team")
      .then((result) => setTeam(result.employees))
      .catch(() => setTeam([]));
  }, [access.employeeId]);

  const clockLabel = data?.clock.status?.onMeal
    ? "On meal"
    : data?.clock.status?.onBreak
      ? "On break"
      : data?.clock.status?.clockedIn
        ? "Clocked in"
        : "Clocked out";

  return (
    <div className="mx-auto grid max-w-3xl gap-3 lg:gap-5">
      <ErrorBanner message={error} />

      {data ? (
        <>
          <section className="relative overflow-visible rounded-[2rem] bg-pine-deep px-4 pb-12 pt-5 text-white lg:px-7 lg:pt-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#dbeafe]">Employee Space</p>
            <h1 className="mt-2 max-w-xl font-display text-2xl leading-tight lg:text-4xl">
              Welcome to My HR, {data.employee.firstName} {data.employee.lastName}!
            </h1>
            <p className="mt-2 text-sm text-white/75">
              {data.employee.role} · {data.employee.departmentName}
            </p>
            <div className="absolute -bottom-7 left-5 flex items-center gap-3 sm:left-7">
              <div className="grid h-16 w-16 place-items-center rounded-full border-4 border-paper bg-white font-display text-xl text-pine-deep shadow-sm">
                {(data.employee.firstName[0] ?? "") + (data.employee.lastName[0] ?? "")}
              </div>
              <button
                type="button"
                onClick={() => setSection("team")}
                className="inline-flex min-h-11 items-center gap-1 rounded-full bg-copper px-4 text-sm font-medium text-white"
              >
                Your Team
                <ChevronRight size={16} />
              </button>
            </div>
          </section>

          <nav aria-label="My HR sections" className="mt-6 flex flex-wrap gap-2">
            {(
              [
                ["pay", "My Pay Checks"],
                ["personal", "Personal"],
                ["schedule", "Schedule"],
                ["standing", "Corrective Actions"],
                ["benefits", "Benefits"],
                ["documents", "Documents"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium ${
                  section === id ? "bg-pine text-white" : "border border-line bg-white text-pine-deep"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
          <section className={`rounded-3xl border border-line bg-card p-3.5 lg:p-6 ${section === "personal" ? "" : "hidden"}`}>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Personal and job</p>
            <h2 className="mt-1 font-display text-3xl text-pine-deep">
              {data.employee.firstName} {data.employee.lastName}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {data.employee.role} · {data.employee.departmentName}
            </p>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <Info label="Email" value={data.employee.email || "Not on file"} />
              <Info label="Phone" value={data.employee.phone || "Not on file"} />
              <Info label="Hire date" value={data.employee.hireDate ? formatDayLabel(data.employee.hireDate) : "Not listed"} />
              <Info label="Worker type" value={data.employee.workerType === "1099" ? "1099 contractor" : "W-2 employee"} />
              <Info label="Pay schedule" value={payFrequencyLabel(asPayFrequency(data.employee.payFrequency))} />
              <Info label="Status" value={data.employee.status.replaceAll("_", " ")} />
            </dl>
          </section>

          <section className={`rounded-3xl border border-line bg-white p-3.5 lg:p-6 ${section === "pay" ? "" : "hidden"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#e7f1ff] text-pine">
                  <CreditCard size={20} />
                </span>
                <h2 className="font-display text-2xl text-pine-deep">My Pay Checks</h2>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/my-pay" className="text-sm font-medium text-pine">
                  View More
                </Link>
                <Button variant="secondary" className="shrink-0 whitespace-nowrap" onClick={() => setPayVisible((open) => !open)} aria-pressed={payVisible}>
                  {payVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                  {payVisible ? "Hide pay" : "Show pay"}
                </Button>
              </div>
            </div>
            <p className="mt-2 text-sm text-muted">Dollar amounts stay hidden until you choose to show them. Percentages stay visible.</p>
            {data.pay.latest ? (
              <div className="mt-4">
                <PayRingChart
                  payDateLabel={formatDayLabel(data.payday)}
                  centerCaption="Current Pay Date"
                  wagesLabel="Wages"
                  taxColor="#c23b45"
                  grossPay={data.pay.latest.grossPay}
                  netPay={data.pay.latest.netPay}
                  withholding={
                    data.pay.latest.federalWithholding +
                      data.pay.latest.stateWithholding +
                      data.pay.latest.socialSecurity +
                      data.pay.latest.medicare || data.pay.latest.withholding
                  }
                  deductions={data.pay.latest.retirementEmployee + data.pay.latest.otherDeductions}
                  visible={payVisible}
                />
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">No pay check is on file yet. The ring will fill in after payroll runs.</p>
            )}
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <Info label="Pay rate" value={<MaskedMoney value={data.pay.employee.payRate} visible={payVisible} suffix="/hr" />} />
              <Info
                label="W-4 / withholding"
                value={
                  data.employee.workerType === "1099"
                    ? "No W-4 withholding"
                    : data.pay.employee.flatWithholdingOverride
                      ? `${(data.pay.employee.withholdingRate * 100).toFixed(1)}% flat`
                      : data.pay.employee.w4FilingStatus
                        ? `W-4 ${data.pay.employee.w4FilingStatus.replaceAll("_", " ")}`
                        : "IRS W-4 brackets"
                }
              />
              <Info
                label="401(k)"
                value={
                  data.pay.employee.retirementRate > 0
                    ? `${(data.pay.employee.retirementRate * 100).toFixed(0)}% employee · company 3%`
                    : "Not contributing"
                }
              />
              <Info label="Latest net pay" value={data.pay.latest ? <MaskedMoney value={data.pay.latest.netPay} visible={payVisible} /> : "No stub yet"} />
            </dl>
            {data.pay.latest ? (
              <div className="mt-4 grid gap-2">
                <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                  <Info label="Federal withholding" value={<MaskedMoney value={data.pay.latest.federalWithholding} visible={payVisible} />} />
                  <Info label="State withholding" value={<MaskedMoney value={data.pay.latest.stateWithholding} visible={payVisible} />} />
                  <Info label="Social Security" value={<MaskedMoney value={data.pay.latest.socialSecurity} visible={payVisible} />} />
                  <Info label="Medicare" value={<MaskedMoney value={data.pay.latest.medicare} visible={payVisible} />} />
                </dl>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">No payroll has been issued yet.</p>
            )}
            <div className="mt-4 rounded-2xl bg-paper p-4">
              <p className="text-sm font-medium text-pine-deep">{data.pay.ytd.year} year to date</p>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <Info label="Wages" value={<MaskedMoney value={data.pay.ytd.wages} visible={payVisible} />} />
                <Info label="Total withheld" value={<MaskedMoney value={data.pay.ytd.withheld} visible={payVisible} />} />
                <Info label="401(k) deferrals" value={<MaskedMoney value={data.pay.ytd.deferrals} visible={payVisible} />} />
              </dl>
            </div>
            <Link href="/my-pay" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-pine">
              Open pay stubs and tax summaries
            </Link>
          </section>

          <section className={`rounded-3xl border border-line bg-card p-3.5 lg:p-6 ${section === "schedule" ? "" : "hidden"}`}>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Time</p>
            <h2 className="mt-1 font-display text-2xl text-pine-deep">Schedule and hours</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Info label="Clock" value={clockLabel} />
              <Info label="Punches today" value={String(data.clock.punchesToday)} />
              <Info label="PTO balance" value={`${data.ptoBalance} h`} />
            </div>
            {data.clock.nextShifts.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No shift scheduled today.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {data.clock.nextShifts.map((shift) => (
                  <li key={shift.id} className="rounded-2xl bg-paper px-3 py-3 text-sm">
                    <p className="font-medium">
                      {formatDayLabel(shift.date)} · {formatTime(shift.startTime)} – {formatTime(shift.endTime)}
                    </p>
                    <p className="text-muted">
                      {shift.role} · {shift.departmentName}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex flex-wrap gap-3 text-sm">
              <Link href="/clock" className="font-medium text-pine">Open clock</Link>
              <Link href="/schedule" className="font-medium text-pine">Open schedule</Link>
              <Link href="/timesheets" className="font-medium text-pine">Open timesheets</Link>
              <Link href="/pto" className="font-medium text-pine">Open PTO</Link>
            </div>
          </section>

          <section className={`rounded-3xl border border-line bg-card p-3.5 lg:p-6 ${section === "standing" ? "" : "hidden"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Workplace standing</p>
                <h2 className="mt-1 font-display text-2xl text-pine-deep">Corrective actions</h2>
              </div>
              <Badge
                tone={
                  data.corrective.standing === "level_0"
                    ? "good"
                    : data.corrective.standing === "level_1"
                      ? "pine"
                      : data.corrective.standing === "level_2"
                        ? "warn"
                        : "bad"
                }
              >
                {data.corrective.standingLabel}
              </Badge>
            </div>
            <p className="mt-2 text-sm text-muted">
              Active write-ups set your current standing. Expired actions stay in the history table.
            </p>
            <div className="mt-4">
              <CorrectiveActionList
                actions={data.corrective.actions}
                emptyTitle="No active corrective actions"
                onAcknowledge={(id, statement) => {
                  void api(`/api/corrective-actions/${id}/acknowledge`, {
                    method: "POST",
                    body: JSON.stringify({ statement }),
                  })
                    .then(() => reload())
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not acknowledge this write-up."));
                }}
              />
            </div>
          </section>

          <section className={`rounded-3xl border border-line bg-card p-3.5 lg:p-6 ${section === "benefits" ? "" : "hidden"}`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl text-pine-deep">Benefits</h2>
              <Link href="/benefits" className="text-sm font-medium text-pine">See all</Link>
            </div>
            {data.benefits.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No benefits are listed for this company yet.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {data.benefits.map((benefit) => (
                  <li key={benefit.id} className="rounded-2xl bg-paper px-3 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{benefit.name}</p>
                      <Badge tone={benefit.status === "enrolled" ? "good" : "neutral"}>{benefit.status}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted">{benefit.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`rounded-3xl border border-line bg-card p-3.5 lg:p-6 ${section === "team" ? "" : "hidden"}`}>
            <h2 className="font-display text-2xl text-pine-deep">Your Team</h2>
            <p className="mt-1 text-sm text-muted">People on your team this week.</p>
            {team.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No teammates are listed yet.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {team.map((person) => (
                  <li key={person.id} className="rounded-2xl bg-paper px-3 py-3 text-sm">
                    <p className="font-medium text-pine-deep">
                      {person.firstName} {person.lastName}
                    </p>
                    <p className="text-muted">
                      {person.role} · {person.departmentName}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`rounded-3xl border border-line bg-card p-3.5 lg:p-6 ${section === "documents" ? "" : "hidden"}`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl text-pine-deep">Documents and policies</h2>
              <Link href="/policies" className="text-sm font-medium text-pine">Open HR</Link>
            </div>
            {data.documents.length === 0 && data.policies.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No documents or policies are posted yet.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {data.documents.map((doc) => (
                  <li key={`doc-${doc.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-3 text-sm">
                    <span className="font-medium">{doc.title}</span>
                    <span className="text-xs text-muted">
                      {doc.acknowledged ? "Acknowledged" : doc.requiresAck ? "Needs acknowledgment" : "Available"}
                    </span>
                  </li>
                ))}
                {data.policies.map((policy) => (
                  <li key={`policy-${policy.id}`} className="rounded-2xl bg-paper px-3 py-3">
                    <p className="font-medium">{policy.title}</p>
                    <p className="text-sm text-muted">{policy.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-paper px-3.5 py-3">
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 text-sm font-semibold text-pine-deep break-words">{value}</dd>
      <HrDocumentsPanel mode="employee" />
    </div>
  );
}

