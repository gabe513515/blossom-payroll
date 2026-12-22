import { requirePayrollPage } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export default async function PayrollLayout({ children }: { children: React.ReactNode }) {
  await requirePayrollPage("/payroll");
  return children;
}
