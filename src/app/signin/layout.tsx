import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";

const title = "Sign in";
const description = "Sign in to Blossom Payroll with email and password, or with Google, to open scheduling, timesheets, payroll, and staff records.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${SITE_URL}/signin` },
  openGraph: {
    title,
    description,
    url: `${SITE_URL}/signin`,
    siteName: "Blossom Payroll",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return children;
}
