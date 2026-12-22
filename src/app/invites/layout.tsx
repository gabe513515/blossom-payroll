import { requirePayrollPage } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export default async function InvitesLayout({ children }: { children: React.ReactNode }) {
  await requirePayrollPage("/invites");
  return children;
}
