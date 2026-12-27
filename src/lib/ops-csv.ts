import { csvCell } from "./csv";

export { csvCell };

export function toCsv(
  headers: Array<string | number>,
  rows: Array<Array<string | number | null | undefined>>,
): string {
  return [headers.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\n");
}

export function csvWithCompanyHeader(
  companyName: string,
  templateName: string,
  headers: Array<string | number>,
  rows: Array<Array<string | number | null | undefined>>,
): string {
  return [
    toCsv(["Company", "Template"], [[companyName, templateName]]),
    "",
    toCsv(headers, rows),
  ].join("\n");
}
