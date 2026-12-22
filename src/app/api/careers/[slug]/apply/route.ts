import { publicCareersBySlug, submitPublicApplication } from "@/lib/careers";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    if (!(await rateLimit(clientKey(request, "careers-apply"), 12, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many applications. Try again later.");
    }
    const { slug } = await context.params;
    const careers = await publicCareersBySlug(slug);
    const body = asRecord(await request.json());
    const openingId = requiredId(body.openingId, "Opening");
    if (!careers.openings.some((opening) => opening.id === openingId)) {
      throw new HttpError(400, "That opening is not open.");
    }
    const result = await submitPublicApplication({
      openingId,
      firstName: body.firstName,
      lastName: body.lastName,
      email: body.email,
      phone: body.phone,
      notes: body.notes,
      role: body.role,
    });
    return Response.json(result, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
