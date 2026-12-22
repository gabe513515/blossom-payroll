import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";

const title = "Create account";
const description = "Create a Blossom Payroll account with email and password, or continue with Google, to set up a company or open staff records.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${SITE_URL}/signup` },
  openGraph: {
    title,
    description,
    url: `${SITE_URL}/signup`,
    siteName: "Blossom Payroll",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
