import { requireHiring } from "@/lib/access";
import { sql } from "@/lib/db";
import { listCandidates, listOpenings } from "@/lib/people";
import {
  asRecord,
  emailAddress,
  HttpError,
  jsonError,
  optionalString,
  requiredId,
  requiredString,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const openingId = requiredId(body.openingId, "Opening");
    const openings = await listOpenings(manager.companyId);
    if (!openings.some((opening) => opening.id === openingId && opening.status === "open")) {
      throw new HttpError(400, "That opening is not open.");
    }
    await sql(
      `insert into candidates (opening_id, first_name, last_name, email, phone, stage, notes)
       values ($1, $2, $3, $4, $5, 'applied', $6)`,
      [
        openingId,
        requiredString(body.firstName, "First name", 60),
        requiredString(body.lastName, "Last name", 60),
        emailAddress(body.email),
        requiredString(body.phone, "Phone", 40),
        optionalString(body.notes, "Notes", 400),
      ],
    );
    return Response.json({ candidates: await listCandidates(manager.companyId) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
