import { requireViewer, type Viewer } from "./access";

const DEFAULT_SUPER_ADMIN_EMAIL = "gabeespinoza66@gmail.com";
const privateHeaders = { "cache-control": "private, no-store" };

export function superAdminEmail(): string {
  const configured = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() ?? "";
  return configured || DEFAULT_SUPER_ADMIN_EMAIL;
}

export function isSuperAdminEmail(email: string, emailVerified: boolean): boolean {
  if (!emailVerified) return false;
  const normalized = email.trim().toLowerCase();
  return normalized !== "" && normalized === superAdminEmail();
}

export function isSuperAdminViewer(viewer: Pick<Viewer, "email" | "emailVerified">): boolean {
  return isSuperAdminEmail(viewer.email, viewer.emailVerified);
}

export function signedInHomePath(email: string, emailVerified: boolean): "/admin" | "/" {
  return isSuperAdminEmail(email, emailVerified) ? "/admin" : "/";
}

export async function requireSuperAdmin(request: Request): Promise<Viewer | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  if (!isSuperAdminViewer(viewer)) {
    return Response.json({ error: "Forbidden." }, { status: 403, headers: privateHeaders });
  }
  return viewer;
}
