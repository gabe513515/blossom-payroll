"use client";

import Image from "next/image";
import Link from "next/link";
import { canRunPayroll, useAccess } from "@/components/AccessProvider";

const SERVICES = [
  {
    href: "/schedule",
    title: "Scheduling",
    detail: "Build the weekly shift schedule, reassign shifts, and spot coverage gaps or overtime risk.",
  },
  {
    href: "/timesheets",
    title: "Timesheets",
    detail: "Review clock-in and clock-out entries, adjust breaks and tips, and approve or flag hours.",
  },
  {
    href: "/payroll",
    title: "Payroll services",
    detail: "Run weekly or biweekly payroll. Preview the register, run payroll after the period closes, mark it paid, and export the CSV.",
  },
  {
    href: "/directory",
    title: "Pay stubs",
    detail: "Open any employee record to see issued pay stubs, including wages, tips, withholding, and net pay.",
  },
  {
    href: "/directory",
    title: "W-2s",
    detail: "Each employee record includes a year-to-date W-2 with wages, tax withheld, tips, and 401(k) deferrals.",
  },
  {
    href: "/benefits#retirement",
    title: "401(k)",
    detail: "Employees choose a contribution. If they contribute, the company adds an additional 3% of eligible wages.",
  },
  {
    href: "/benefits",
    title: "Benefits",
    detail: "Medical, dental and vision, paid time off, paid sick time, workplace benefits, and the 401(k) plan.",
  },
  {
    href: "/hiring",
    title: "Hiring and onboarding",
    detail: "Track candidates from application to offer, hire them, and complete the first-week checklist.",
  },
  {
    href: "/directory",
    title: "Employee directory",
    detail: "Search staff by role, department, and status, and keep pay rate, contact details, and withholding current.",
  },
  {
    href: "/policies",
    title: "HR policies",
    detail: "Find the handbook, attendance, PTO, safety, conduct, payroll schedule, onboarding checklist, and forms.",
  },
  {
    href: "/stats",
    title: "Labor statistics",
    detail: "See labor cost, scheduled versus actual hours, overtime alerts, and cost by department and role.",
  },
];

export function HomeDashboard() {
  const access = useAccess();
  const staffServices = [
    { href: "/schedule", title: "My schedule", detail: "See the shifts assigned to you this week." },
    { href: "/timesheets", title: "My hours", detail: "Review your clock-in, clock-out, breaks, and tips." },
    { href: "/pto", title: "PTO", detail: "Request paid time off and see whether it was approved." },
    {
      href: access.employeeId ? `/directory/${access.employeeId}` : "/policies",
      title: "Pay stubs and W-2",
      detail: "Open your pay stubs, year-to-date W-2, and direct deposit.",
    },
    { href: "/benefits#retirement", title: "401(k)", detail: "Choose your contribution. If you contribute, the company adds 3%." },
    { href: "/benefits", title: "Benefits", detail: "See the medical, dental, time off, and meal benefits for your role." },
    { href: "/policies", title: "HR policies", detail: "Read the handbook, attendance, PTO, safety, and payroll policies." },
  ];
  const managerServices = [
    { href: "/schedule", title: "Team schedule", detail: "See who is scheduled. Pay rates stay with the company admin." },
    { href: "/timesheets", title: "Approve hours", detail: "Approve or flag timesheets. You cannot change pay." },
    { href: "/pto", title: "Approve PTO", detail: "Approve or decline time-off requests." },
    { href: "/directory", title: "People", detail: "See the roster without pay rates or bank details." },
    { href: "/hiring", title: "Hiring", detail: "Post jobs, move candidates, and finish onboarding for this company." },
    { href: "/policies", title: "HR policies", detail: "Read the handbook, attendance, PTO, safety, and payroll policies." },
  ];
  const payroll = canRunPayroll(access);
  const services = payroll ? SERVICES : access.role === "manager" ? managerServices : staffServices;
  const accents = ["#1a6fe0", "#e2558a", "#2f8fd6", "#5b6fe8", "#d94b7d", "#1f8a5b"];

  return (
    <div>
      <section className="mb-6 overflow-hidden rounded-[2rem] border border-line bg-white shadow-[0_12px_40px_rgba(13,63,143,0.08)]">
        <div className="h-2 bg-[linear-gradient(90deg,#1a6fe0,#5b9dff,#e2558a)]" />
        <div className="grid items-center gap-4 p-5 sm:grid-cols-[160px_1fr] sm:p-7">
          <Image
            src="/blossom-logo.jpg"
            alt="Cherry blossom tree logo for Blossom Payroll Services"
            width={160}
            height={160}
            className="mx-auto h-36 w-36 rounded-[1.5rem] object-cover sm:h-40 sm:w-40"
            priority
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll Services</p>
            <h1 className="mt-2 font-display text-4xl text-pine-deep">
              {payroll ? access.companyName || "Everything the employer needs" : `Welcome, ${access.name}`}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">
              {access.role === "specialist"
                ? `${access.companyName} keeps ownership of this company. Your firm is linked as the payroll specialist and can run payroll, pay stubs, W-2s, and tax records for this client only.`
                : access.role === "admin"
                  ? "You own this company account. Scheduling, timesheets, payroll, pay stubs, W-2s, bank details, the 401(k), benefits, hiring, and invites stay here. Other companies cannot see these records."
                  : access.role === "manager"
                    ? "You can approve timesheets and PTO, and manage hiring for this company. Pay rates, bank details, and payroll stay with the company admin."
                    : access.linked
                      ? "Your personal access shows your schedule, hours, pay stubs, W-2, direct deposit, benefits, 401(k), and HR policies."
                      : "This sign-in is not linked to a company yet. Create your company, or sign in with the email that received a Blossom invite."}
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        {services.map((service, index) => (
          <Link
            key={service.title}
            href={service.href}
            className="rounded-3xl border border-line bg-white p-4 shadow-[0_8px_24px_rgba(13,63,143,0.06)] transition hover:-translate-y-0.5 hover:border-pine/40"
          >
            <span
              className="mb-3 block h-1.5 w-12 rounded-full"
              style={{ background: accents[index % accents.length] }}
            />
            <h2 className="font-display text-2xl text-pine-deep">{service.title}</h2>
            <p className="mt-2 text-sm leading-6 text-muted">{service.detail}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
