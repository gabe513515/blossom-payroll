import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Blossom Payroll",
    short_name: "Blossom",
    description: "Flat-rate scheduling, timesheets, payroll, Employee Portal, and optional Blossom POS.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f4f8ff",
    theme_color: "#0d3f8f",
    categories: ["business", "finance", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Blossom POS",
        short_name: "POS",
        description: "Open the Blossom POS register",
        url: "/pos",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Run Payroll",
        short_name: "Payroll",
        description: "Review hours and run payroll",
        url: "/payroll",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Employee Portal",
        short_name: "Employee",
        description: "View pay stubs, schedule, timesheets, and W-2 info",
        url: "/employee",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Time Clock",
        short_name: "Clock",
        description: "Clock in or out for your shift",
        url: "/clock",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
