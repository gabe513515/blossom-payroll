import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Proxy and delegates",
  description: "Become another user when a company admin has granted proxy access.",
};

export default function ProxyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
