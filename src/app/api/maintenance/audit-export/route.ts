import { requireApprover } from "@/lib/access";
import { listPunchEditAudit } from "@/lib/compliance";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function csvCell(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

export async function GET(request: Request) {
  try {
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const rows = await listPunchEditAudit(
      viewer.companyId,
      url.searchParams.get("start") ?? undefined,
      url.searchParams.get("end") ?? undefined,
    );
    const header = [
      "id",
      "created_at_utc",
      "action",
      "employee_id",
      "timesheet_id",
      "actor_sub",
      "actor_name",
      "actor_email",
      "proxy_actor_name",
      "edit_reason",
      "original_value",
      "new_value",
    ];
    const lines = [
      header.join(","),
      ...rows.map((row) =>
        [
          row.id,
          row.createdAt,
          row.action,
          row.employeeId ?? "",
          row.timesheetId ?? "",
          row.actorSub,
          row.actorName,
          row.actorEmail,
          row.proxyActorName,
          row.editReason,
          row.originalValue,
          row.newValue,
        ]
          .map((value) => csvCell(String(value)))
          .join(","),
      ),
    ];
    return new Response(lines.join("\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="timesheet-edit-audit.csv"',
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
