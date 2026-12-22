import { requirePayrollPage } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export default async function StatsLayout({ children }: { children: React.ReactNode }) {
  await requirePayrollPage("/stats");
  return children;
}
