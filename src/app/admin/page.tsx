import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/AdminDashboard";
import { requireSuperAdmin } from "@/lib/super-admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Super Admin",
  robots: { index: false, follow: false },
};

async function incomingRequest(): Promise<Request> {
  const headerList = await headers();
  const cookieStore = await cookies();
  const requestHeaders = new Headers();
  const cookie = cookieStore
    .getAll()
    .map((item) => `${item.name}=${item.value}`)
    .join("; ");
  if (cookie) requestHeaders.set("cookie", cookie);
  for (const name of ["x-cursor-identity", "x-cursor-identity-v2"]) {
    const value = headerList.get(name);
    if (value) requestHeaders.set(name, value);
  }
  return new Request("http://127.0.0.1/admin", { headers: requestHeaders });
}

export default async function AdminPage() {
  const admin = await requireSuperAdmin(await incomingRequest());
  if (admin instanceof Response) {
    if (admin.status === 401) redirect("/signin");
    redirect("/");
  }
  return <AdminDashboard />;
}
