import { requireCompanyPage } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export default async function PosLayout({ children }: { children: React.ReactNode }) {
  await requireCompanyPage("/pos");
  return children;
}
