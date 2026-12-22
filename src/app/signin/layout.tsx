import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Sign in",
  description: "Sign in to Blossom Payroll with email and password, or with Google, to open scheduling, timesheets, payroll, and staff records.",
  path: "/signin",
});

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return children;
}
