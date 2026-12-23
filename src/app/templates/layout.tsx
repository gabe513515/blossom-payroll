
export const dynamic = "force-dynamic";

export default async function TemplatesLayout({ children }: { children: React.ReactNode }) {
  // Every signed-in role, including employees, can open and preview the template sheets.
  // Company-only tools inside a sheet still check permissions on their own API routes.
  return children;
}
