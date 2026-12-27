import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "My HR",
  description: "Your job, pay, benefits, schedule, and company documents in one place.",
};

export default function MyHrLayout({ children }: { children: React.ReactNode }) {
  return children;
}
