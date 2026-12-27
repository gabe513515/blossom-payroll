const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function csvCell(value: string | number | null | undefined): string {
  let text = value == null ? "" : String(value);
  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  if (/[",\n\r\t]/.test(text) || text.startsWith("'")) return `"${text.replaceAll('"', '""')}"`;
  return text;
}
