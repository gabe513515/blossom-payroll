import { requireCompanyPage } from "@/lib/page-guard";
import { signedInForAppPage } from "@/lib/public-session";

export const dynamic = "force-dynamic";

export default async function PosLayout({ children }: { children: React.ReactNode }) {
  if (await signedInForAppPage()) await requireCompanyPage("/pos");
  return children;
}
