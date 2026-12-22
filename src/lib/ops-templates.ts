import { csvWithCompanyHeader } from "./ops-csv";

export const OPS_TEMPLATE_SLUGS = [
  "bin-chart",
  "maintenance",
  "shift-checklist",
  "temp-log",
  "waste-variance",
  "inventory",
] as const;

export type OpsTemplateSlug = (typeof OPS_TEMPLATE_SLUGS)[number];

export type OpsTemplateMeta = {
  slug: OpsTemplateSlug;
  title: string;
  summary: string;
  highlight: string;
};

export const OPS_TEMPLATES: OpsTemplateMeta[] = [
  {
    slug: "bin-chart",
    title: "Hourly Bin Chart & Prep Par Template",
    summary:
      "5 AM to 10 PM hourly build-to, actual prepped, sold, and waste columns so kitchens can post a prep-wall sheet even before weeks of POS data exist.",
    highlight: "Bin Charts",
  },
  {
    slug: "maintenance",
    title: "Preventive Maintenance Chart",
    summary:
      "Printable blank schedule plus a live tracker for fryers, walk-in coolers, HVAC, ovens, POS terminals, vehicles, and other equipment, with overdue and due-soon badges.",
    highlight: "Preventive Maintenance Charts",
  },
  {
    slug: "shift-checklist",
    title: "Opening & Closing Shift Checklist",
    summary: "Customizable opening and closing sign-off sheet with a manager verification line.",
    highlight: "shift checklists",
  },
  {
    slug: "temp-log",
    title: "Food Safety & Temperature Log",
    summary: "Walk-in cooler, freezer, hot-hold, and sanitizer checks by shift and time, with a corrective action column.",
    highlight: "temp logs",
  },
  {
    slug: "waste-variance",
    title: "Daily Waste & Food Cost Variance Sheet",
    summary: "Item, unit cost, prepped, wasted, waste dollars, reason, and manager sign-off.",
    highlight: "waste sheets",
  },
  {
    slug: "inventory",
    title: "Weekly Inventory Count & Reorder Sheet",
    summary: "SKU, par level, on-hand count, order quantity, vendor, and unit cost.",
    highlight: "inventory sheets",
  },
];

export const OPS_BONUS_TITLE = "Free Bonus Included With Every Plan: Operations Templates Library";
export const OPS_BONUS_SUMMARY =
  "When a business joins Blossom Payroll, managers get printable and CSV operations templates at no extra cost: Bin Charts, Preventive Maintenance Charts, shift checklists, temp logs, waste sheets, and inventory sheets.";

export function isOpsTemplateSlug(value: string): value is OpsTemplateSlug {
  return (OPS_TEMPLATE_SLUGS as readonly string[]).includes(value);
}

export function opsTemplateBySlug(slug: string): OpsTemplateMeta | undefined {
  return OPS_TEMPLATES.find((item) => item.slug === slug);
}

export const BIN_CHART_HOURS = Array.from({ length: 18 }, (_, index) => 5 + index);

export function hourLabel(hour: number): string {
  if (hour === 0) return "12 AM";
  if (hour === 12) return "12 PM";
  if (hour < 12) return `${hour} AM`;
  return `${hour - 12} PM`;
}

export const DEFAULT_OPENING_TASKS = [
  "Unlock doors and turn on lights",
  "Check walk-in, freezer, and hot-hold temperatures",
  "Sanitize prep surfaces and set sanitizer buckets",
  "Count cash drawer and confirm POS is online",
  "Review prep pars and post the bin chart",
  "Check restrooms, dining room, and receiving area",
];

export const DEFAULT_CLOSING_TASKS = [
  "Log waste and food cost variance",
  "Record closing temperatures",
  "Clean equipment, floors, and restrooms",
  "Drop cash and close the POS batch",
  "Turn off or set back cooking equipment",
  "Lock doors and set the alarm",
];

export const TEMP_LOG_STATIONS = [
  { key: "walk-in", label: "Walk-in cooler", target: "41°F or below" },
  { key: "freezer", label: "Freezer", target: "0°F or below" },
  { key: "hot-hold", label: "Hot-hold", target: "135°F or above" },
  { key: "sanitizer", label: "Sanitizer", target: "Follow product label ppm" },
] as const;

export const TEMP_LOG_SHIFTS = ["Opening", "Mid-shift", "Closing"] as const;

export function binChartTemplateCsv(companyName: string): string {
  const rows: Array<Array<string | number>> = [];
  for (const hour of BIN_CHART_HOURS) {
    rows.push([hourLabel(hour), "", "", "", "", ""]);
    rows.push([hourLabel(hour), "", "", "", "", ""]);
  }
  return csvWithCompanyHeader(
    companyName,
    "Hourly Bin Chart & Prep Par Template",
    ["Hour", "Item", "Build-to", "Actual Prepped", "Sold", "Waste"],
    rows,
  );
}

export function shiftChecklistCsv(
  companyName: string,
  opening: string[],
  closing: string[],
): string {
  return csvWithCompanyHeader(
    companyName,
    "Opening & Closing Shift Checklist",
    ["Shift", "Task", "Done", "Initials", "Time", "Notes"],
    [
      ...opening.map((task) => ["Opening", task, "", "", "", ""]),
      ...closing.map((task) => ["Closing", task, "", "", "", ""]),
      ["Verification", "Manager verification", "", "", "", ""],
    ],
  );
}

export function tempLogCsv(companyName: string): string {
  const rows: Array<Array<string>> = [];
  for (const shift of TEMP_LOG_SHIFTS) {
    for (const station of TEMP_LOG_STATIONS) {
      rows.push([shift, "", station.label, station.target, "", "", ""]);
    }
  }
  return csvWithCompanyHeader(
    companyName,
    "Food Safety & Temperature Log",
    ["Shift", "Time", "Station", "Target", "Reading", "Corrective Action", "Initials"],
    rows,
  );
}

export function wasteVarianceCsv(companyName: string, rowCount = 12): string {
  return csvWithCompanyHeader(
    companyName,
    "Daily Waste & Food Cost Variance Sheet",
    ["Item", "Unit Cost", "Prepped", "Wasted", "Waste $", "Reason", "Manager Sign-off"],
    Array.from({ length: rowCount }, () => ["", "", "", "", "", "", ""]),
  );
}

export function inventoryCountCsv(companyName: string, rowCount = 15): string {
  return csvWithCompanyHeader(
    companyName,
    "Weekly Inventory Count & Reorder Sheet",
    ["SKU", "Item", "Par Level", "On-hand Count", "Order Qty", "Vendor", "Unit Cost"],
    Array.from({ length: rowCount }, () => ["", "", "", "", "", "", ""]),
  );
}

export function templateCsv(slug: OpsTemplateSlug, companyName: string): string {
  if (slug === "bin-chart") return binChartTemplateCsv(companyName);
  if (slug === "maintenance") {
    return csvWithCompanyHeader(
      companyName,
      "Preventive Maintenance Schedule Chart",
      [
        "Equipment/Asset",
        "Serial/Location",
        "Frequency (Daily / Weekly / Monthly / Quarterly / Annual)",
        "Last Serviced",
        "Next Due",
        "Technician/Notes",
        "Status",
      ],
      Array.from({ length: 12 }, () => ["", "", "", "", "", "", ""]),
    );
  }
  if (slug === "shift-checklist") return shiftChecklistCsv(companyName, DEFAULT_OPENING_TASKS, DEFAULT_CLOSING_TASKS);
  if (slug === "temp-log") return tempLogCsv(companyName);
  if (slug === "waste-variance") return wasteVarianceCsv(companyName);
  return inventoryCountCsv(companyName);
}

export function templateCsvFilename(slug: OpsTemplateSlug): string {
  return `blossom-${slug}.csv`;
}
