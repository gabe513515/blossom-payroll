import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager } from "@/lib/pos-access";
import { buildZReport, buildZReportHtml } from "@/lib/pos-zreport";
import { HttpError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const url = new URL(request.url);
    const dateParam = url.searchParams.get("date");
    if (dateParam && !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) throw new HttpError(400, "Date must be YYYY-MM-DD.");
    const report = dateParam ? await buildZReport(viewer.companyId, dateParam) : await buildZReport(viewer.companyId);
    if (url.searchParams.get("format") === "html") {
      const paper = url.searchParams.get("paper") === "letter" ? "letter" : "80mm";
      return new Response(buildZReportHtml(report, viewer.companyName, paper), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
      });
    }
    return viewerJson({ report });
  });
}
