import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Blossom Payroll",
    short_name: "Blossom",
    description: "Scheduling, timesheets, payroll, pay, benefits, and HR.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f4f8ff",
    theme_color: "#0d3f8f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
