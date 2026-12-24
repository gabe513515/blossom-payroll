import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Verify Email",
  description: "Verify your email address to activate your Blossom Payroll account.",
  path: "/verify",
  index: false,
});

export default function VerifyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
