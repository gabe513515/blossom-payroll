import type { Metadata } from "next";
import { DemoSandboxDesk } from "@/components/DemoSandboxDesk";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Live Demo Sandbox — Try Blossom Payroll Without Signing Up",
  description:
    "Explore a 15-person live payroll, time clock, schedule coverage %, corrective actions, and payroll preview sandbox with zero signup required.",
  path: "/demo",
});

export default function DemoPage() {
  return <DemoSandboxDesk />;
}
