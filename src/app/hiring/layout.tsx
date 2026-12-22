import { requireHiringPage } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export default async function HiringLayout({ children }: { children: React.ReactNode }) {
  await requireHiringPage("/hiring");
  return children;
}
