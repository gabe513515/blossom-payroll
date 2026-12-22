import { viewerJson } from "@/lib/access";
import { googleConfigured } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  return viewerJson({
    googleConfigured: googleConfigured(),
  });
}
