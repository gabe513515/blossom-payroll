import { publicCareersBySlug } from "@/lib/careers";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    return Response.json(await publicCareersBySlug(slug));
  } catch (error) {
    return jsonError(error);
  }
}
