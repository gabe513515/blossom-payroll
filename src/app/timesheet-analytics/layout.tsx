import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Timesheet analytics",
  description: "Scheduled hours, actual hours, overtime, attendance, and payroll-ready totals.",
};

export default function TimesheetAnalyticsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
