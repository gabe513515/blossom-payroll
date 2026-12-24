/** Official Blossom Payroll social profiles, shared by the footer and Organization JSON-LD. */
export const SOCIAL_PROFILES = [
  { name: "X", href: "https://x.com/BlossomPayroll", label: "Blossom Payroll on X" },
  { name: "Instagram", href: "https://www.instagram.com/blossompayroll.co/", label: "Blossom Payroll on Instagram" },
  { name: "Facebook", href: "https://www.facebook.com/profile.php?id=61597825927545", label: "Blossom Payroll on Facebook" },
] as const;

export type SocialName = (typeof SOCIAL_PROFILES)[number]["name"];
