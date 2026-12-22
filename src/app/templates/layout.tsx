import { requireOpsTemplatesPage } from "@/lib/page-guard";
import { signedIn } from "@/lib/public-session";

export const dynamic = "force-dynamic";

export default async function TemplatesLayout({ children }: { children: React.ReactNode }) {
  if (await signedIn()) await requireOpsTemplatesPage("/templates");
  return children;
}
