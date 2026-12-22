import { requireViewer, type Viewer } from "./access";

const DEFAULT_SUPER_ADMIN_EMAILS = ["gabeespinoza66@gmail.com", "timothygalloway2006@gmail.com"];
const privateHeaders = { "cache-control": "private, no-store" };

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function addConfiguredEmails(emails: Set<string>, value: string | undefined) {
  if (!value) return;
  for (const part of value.split(",")) {
    const email = normalizeEmail(part);
    if (email !== "") emails.add(email);
  }
}

export function superAdminEmails(): string[] {
  const emails = new Set(DEFAULT_SUPER_ADMIN_EMAILS);
  addConfiguredEmails(emails, process.env.SUPER_ADMIN_EMAIL);
  addConfiguredEmails(emails, process.env.SUPER_ADMIN_EMAILS);
  return [...emails];
}

export function isSuperAdminEmail(email: string, emailVerified: boolean): boolean {
  if (!emailVerified) return false;
  const normalized = normalizeEmail(email);
  return normalized !== "" && superAdminEmails().includes(normalized);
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
