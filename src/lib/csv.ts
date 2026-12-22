export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text) || text.startsWith("'")) return `"${text.replaceAll('"', '""')}"`;
  return text;
}
