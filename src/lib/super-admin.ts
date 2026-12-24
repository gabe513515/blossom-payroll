import { requireViewer, type Viewer } from "./access";
import { isSuperAdminEmail, signedInHomePath, superAdminEmails } from "./super-admin-emails";

const privateHeaders = { "cache-control": "private, no-store" };

export { isSuperAdminEmail, signedInHomePath, superAdminEmails };

export function isSuperAdminViewer(viewer: Pick<Viewer, "email" | "emailVerified">): boolean {
  return isSuperAdminEmail(viewer.email, viewer.emailVerified);
}

export async function requireSuperAdmin(request: Request): Promise<Viewer | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  if (!isSuperAdminViewer(viewer)) {
    return Response.json({ error: "Forbidden." }, { status: 403, headers: privateHeaders });
  }
  return viewer;
}
