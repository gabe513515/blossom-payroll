import { publicOpening, submitPublicApplication } from "@/lib/careers";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ openingId: string }> }) {
  try {
    const openingId = requiredId((await context.params).openingId, "Opening");
    return Response.json({ opening: await publicOpening(openingId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ openingId: string }> }) {
  try {
    if (!(await rateLimit(clientKey(request, "public-apply"), 12, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many applications. Try again later.");
    }
    const openingId = requiredId((await context.params).openingId, "Opening");
    const body = asRecord(await request.json().catch(() => ({})));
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
