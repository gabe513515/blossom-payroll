import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Clock",
  description: "Clock in, take meals and breaks, and review today's schedule.",
};

export default function ClockLayout({ children }: { children: React.ReactNode }) {
  return children;
}
