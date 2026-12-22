import { accessDenied, requireViewer } from "@/lib/access";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    return accessDenied("The payroll-service offer is only on the public Blossom Payroll page.");
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    return accessDenied("The payroll-service offer is only on the public Blossom Payroll page.");
  } catch (error) {
    return jsonError(error);
  }
}
