import { requirePayrollPage } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export default async function CompanyLayout({ children }: { children: React.ReactNode }) {
  await requirePayrollPage("/company");
  return children;
}
