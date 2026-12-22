import { requireCompanyPage } from "@/lib/page-guard";
import { signedIn } from "@/lib/public-session";

export const dynamic = "force-dynamic";

export default async function PosLayout({ children }: { children: React.ReactNode }) {
  if (await signedIn()) await requireCompanyPage("/pos");
  return children;
}
