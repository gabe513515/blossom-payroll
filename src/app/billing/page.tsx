import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { BillingDesk } from "@/components/BillingDesk";
import { requireOwner } from "@/lib/access";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Billing",
  description: "Manage the Blossom Payroll subscription and optional POS add-on for this company.",
  path: "/billing",
  index: false,
});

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
  return new Request("http://127.0.0.1/billing", { headers: requestHeaders });
}

export default async function BillingPage() {
  const viewer = await requireOwner(await incomingRequest());
  if (viewer instanceof Response) {
    if (viewer.status === 401) redirect("/signin");
    redirect("/");
  }
  return <BillingDesk />;
}
