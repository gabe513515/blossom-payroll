"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { Benefit, BenefitEnrollment, Employee } from "@/lib/types";
import { canRunPayroll, useAccess } from "@/components/AccessProvider";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { CustomBenefits } from "@/components/CustomBenefits";
import { DocumentDesk } from "@/components/DocumentDesk";
import { Badge, Button, ErrorBanner, PageHeader } from "@/components/ui";

export default function BenefitsPage() {
  const access = useAccess();
  const personal = !canRunPayroll(access);
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [enrollments, setEnrollments] = useState<BenefitEnrollment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  async function load() {
    try {
      const result = await api<{ benefits: Benefit[]; enrollments: BenefitEnrollment[]; employees: Employee[] }>("/api/benefits");
      setBenefits(result.benefits);
      setEnrollments(result.enrollments);
      setEmployees(result.employees);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load benefits.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const contributing = useMemo(() => employees.filter((employee) => employee.retirementRate > 0).length, [employees]);

  async function setRate(employee: Employee, percent: string) {
    const retirementRate = Number(percent) / 100;
    if (!Number.isFinite(retirementRate)) return;
    try {
      await api("/api/benefits", {
        method: "PATCH",
        body: JSON.stringify({ employeeId: employee.id, retirementRate }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the 401(k) election.");
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Benefits"
        title="What Blossom provides"
        description="Medical, dental, vision, paid time off, workplace benefits, and a 401(k). If an employee contributes, the company adds 3% of eligible wages."
      />
      <ErrorBanner message={error} />
      <DocumentDesk category="benefits" canUpload={canRunPayroll(access)} />
      <CustomBenefits canEdit={canRunPayroll(access)} />

      <section id="retirement" className="mb-4 rounded-3xl border border-line bg-pine-deep p-5 text-white">
        <p className="text-xs uppercase tracking-[0.16em] text-[#ffd0e0]">401(k) match</p>
        <h2 className="mt-2 font-display text-3xl">Contribute, and the company adds 3%</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">
          The employee chooses a contribution from regular pay and overtime. Any contribution above zero turns on the company 3% contribution. A 0% election gets no employer contribution. {personal
            ? employees[0]?.retirementRate
              ? "You are contributing now."
              : "You are not contributing now."
            : `${contributing} people are contributing now.`}
        </p>
      </section>

      <div className="mb-5 grid gap-3 md:grid-cols-2">
        {benefits.map((benefit) => (
          <button
            key={benefit.id}
            type="button"
            onClick={() => setOpenId(openId === benefit.id ? null : benefit.id)}
            className="rounded-3xl border border-line bg-card p-4 text-left"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-2xl text-pine-deep">{benefit.name}</h2>
              <Badge tone="pine">{benefit.category}</Badge>
            </div>
            <p className="mt-2 text-sm leading-6 text-muted">{benefit.summary}</p>
            <p className="mt-2 text-xs font-medium text-copper">{benefit.employerPaid}</p>
            {openId === benefit.id ? <p className="mt-3 text-sm leading-6 text-ink">{benefit.details}</p> : null}
          </button>
        ))}
      </div>

      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="mb-3 font-medium">401(k) elections</h2>
        <div className="grid gap-2">
          {employees.map((employee) => (
            <div key={employee.id} className="flex flex-col gap-2 rounded-2xl bg-paper px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <EmployeeNameButton employeeId={employee.id} className="font-medium text-pine">
                  {employee.firstName} {employee.lastName}
                </EmployeeNameButton>
                <p className="text-xs text-muted">
                  {employee.retirementRate > 0
                    ? `Contributing ${(employee.retirementRate * 100).toFixed(0)}% · company adds 3%`
                    : "Not contributing · no company 3%"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  className="min-h-11 w-24 rounded-2xl border border-line bg-white px-3"
                  defaultValue={(employee.retirementRate * 100).toFixed(0)}
                  inputMode="decimal"
                  aria-label={`${employee.firstName} 401(k) percent`}
                  onBlur={(event) => void setRate(employee, event.target.value)}
                />
                <span className="text-sm text-muted">%</span>
                <Button variant="secondary" onClick={() => void setRate(employee, employee.retirementRate > 0 ? "0" : "4")}>
                  {employee.retirementRate > 0 ? "Stop" : "Start 4%"}
                </Button>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted">
          {personal
            ? enrollments.some((row) => row.benefitName === "Medical" && row.status === "enrolled")
              ? "You are enrolled in medical."
              : "You are not enrolled in medical."
            : `${enrollments.filter((row) => row.benefitName === "Medical" && row.status === "enrolled").length} people are enrolled in medical.`}
        </p>
      </section>
    </div>
  );
}
