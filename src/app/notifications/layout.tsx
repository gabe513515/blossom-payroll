import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Schedule-change alerts and other employee notices.",
};

export default function NotificationsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
