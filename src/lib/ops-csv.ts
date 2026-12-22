export function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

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
