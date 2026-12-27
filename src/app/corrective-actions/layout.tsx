import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Corrective actions",
  description: "Issue write-ups and review progressive discipline standing for the team.",
};

export default function CorrectiveActionsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
