export type ReceiptPaperWidth = "80mm" | "58mm";

export type ReceiptLineItem = {
  itemName: string;
  sku?: string;
  qty: number;
  unitPriceCents: number;
  lineTotalCents: number;
};

export type ReceiptSaleData = {
  receiptNumber: string;
  createdAt?: string;
  paymentMethod: "card" | "cash";
  status: string;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  tipCents: number;
  totalCents: number;
  customerEmail?: string;
  notes?: string;
  items: ReceiptLineItem[];
};

export type ReceiptStoreHeader = {
  companyName: string;
  paperWidth?: ReceiptPaperWidth;
  tagline?: string;
};

/** Standard ESC/POS cash-drawer kick pulse: ESC p 0 25 250 (0x1B 0x70 0x00 0x19 0xFA). */
export const ESC_POS_CASH_DRAWER_KICK = Uint8Array.from([0x1b, 0x70, 0x00, 0x19, 0xfa]);

const ESC_INIT = [0x1b, 0x40];
const ESC_ALIGN_LEFT = [0x1b, 0x61, 0x00];
const ESC_ALIGN_CENTER = [0x1b, 0x61, 0x01];
const ESC_BOLD_ON = [0x1b, 0x45, 0x01];
const ESC_BOLD_OFF = [0x1b, 0x45, 0x00];
const GS_PARTIAL_CUT = [0x1d, 0x56, 0x42, 0x00];

export function normalizePaperWidth(value: unknown): ReceiptPaperWidth {
  return value === "58mm" ? "58mm" : "80mm";
}

export function receiptCharWidth(paperWidth: ReceiptPaperWidth): number {
  return paperWidth === "58mm" ? 32 : 42;
}

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

function padTwoCol(left: string, right: string, width: number): string {
  const cleanLeft = left.replace(/[\r\n]+/g, " ").trim();
  const cleanRight = right.replace(/[\r\n]+/g, " ").trim();
  const maxLeft = Math.max(1, width - cleanRight.length - 1);
  const clippedLeft = cleanLeft.length > maxLeft ? cleanLeft.slice(0, maxLeft) : cleanLeft;
  const spaces = Math.max(1, width - clippedLeft.length - cleanRight.length);
  return clippedLeft + " ".repeat(spaces) + cleanRight;
}

function centerText(text: string, width: number): string {
  const clean = text.replace(/[\r\n]+/g, " ").trim();
  if (clean.length >= width) return clean.slice(0, width);
  const leftPad = Math.floor((width - clean.length) / 2);
  return " ".repeat(leftPad) + clean;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatTimestamp(createdAt?: string): string {
  if (!createdAt) return "";
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return createdAt;
  return parsed.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatReceiptTextLines(sale: ReceiptSaleData, header: ReceiptStoreHeader): string[] {
  const paperWidth = normalizePaperWidth(header.paperWidth);
  const cols = receiptCharWidth(paperWidth);
  const divider = "-".repeat(cols);
  const lines: string[] = [];

  lines.push(centerText(header.companyName || "Blossom POS", cols));
  if (header.tagline) {
    lines.push(centerText(header.tagline, cols));
  }
  lines.push(divider);
  lines.push(padTwoCol("Receipt", sale.receiptNumber, cols));
  const stamped = formatTimestamp(sale.createdAt);
  if (stamped) {
    lines.push(padTwoCol("Date", stamped, cols));
  }
  lines.push(padTwoCol("Payment", sale.paymentMethod.toUpperCase(), cols));
  if (sale.status !== "completed") {
    lines.push(padTwoCol("Status", sale.status.toUpperCase(), cols));
  }
  lines.push(divider);

  for (const item of sale.items) {
    const label = `${item.qty}x ${item.itemName}`;
    lines.push(padTwoCol(label, formatMoney(item.lineTotalCents), cols));
    if (item.qty > 1) {
      lines.push(`  @ ${formatMoney(item.unitPriceCents)} each`);
    }
  }

  lines.push(divider);
  lines.push(padTwoCol("Subtotal", formatMoney(sale.subtotalCents), cols));
  if (sale.discountCents > 0) {
    lines.push(padTwoCol("Discount", `-${formatMoney(sale.discountCents)}`, cols));
  }
  lines.push(padTwoCol("Tax", formatMoney(sale.taxCents), cols));
  if (sale.tipCents > 0) {
    lines.push(padTwoCol("Tip", formatMoney(sale.tipCents), cols));
  }
  lines.push(padTwoCol("TOTAL", formatMoney(sale.totalCents), cols));
  lines.push(divider);
  if (sale.customerEmail) {
    lines.push(padTwoCol("Email", sale.customerEmail, cols));
  }
  if (sale.notes) {
    lines.push(sale.notes.slice(0, cols));
  }
  lines.push(centerText("Thank you for your business!", cols));
  return lines;
}

export function buildThermalReceiptHtml(sale: ReceiptSaleData, header: ReceiptStoreHeader): string {
  const paperWidth = normalizePaperWidth(header.paperWidth);
  const storeName = escapeHtml(header.companyName || "Blossom POS");
  const tagline = header.tagline ? `<p class="center muted">${escapeHtml(header.tagline)}</p>` : "";
  const stamped = formatTimestamp(sale.createdAt);
  const itemRows = sale.items
    .map(
      (item) => `
      <div class="row">
        <span class="item-name">${item.qty}x ${escapeHtml(item.itemName)}</span>
        <span class="amt">${escapeHtml(formatMoney(item.lineTotalCents))}</span>
      </div>${
        item.qty > 1
          ? `<div class="sub-line">@ ${escapeHtml(formatMoney(item.unitPriceCents))} each</div>`
          : ""
      }`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Receipt ${escapeHtml(sale.receiptNumber)}</title>
  <style>
    @page { size: ${paperWidth} auto; margin: 0; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: ${paperWidth};
      background: #fff;
      color: #000;
      font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace;
      font-size: ${paperWidth === "58mm" ? "11px" : "12px"};
      line-height: 1.35;
    }
    .receipt {
      width: ${paperWidth};
      padding: 3mm 2.5mm 6mm;
    }
    .center { text-align: center; }
    .store { font-size: ${paperWidth === "58mm" ? "13px" : "15px"}; font-weight: 700; margin: 0 0 2px; }
    .muted { margin: 0 0 4px; font-size: 10px; }
    .rule { border-top: 1px dashed #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; gap: 6px; }
    .item-name { flex: 1; word-break: break-word; }
    .amt { white-space: nowrap; text-align: right; }
    .sub-line { font-size: 10px; padding-left: 8px; margin-bottom: 2px; }
    .total { font-size: ${paperWidth === "58mm" ? "13px" : "14px"}; font-weight: 700; margin-top: 3px; }
    .footer { margin-top: 8px; text-align: center; font-size: 11px; }
  </style>
</head>
<body>
  <main class="receipt">
    <h1 class="center store">${storeName}</h1>
    ${tagline}
    <div class="rule"></div>
    <div class="row"><span>Receipt</span><span class="amt">${escapeHtml(sale.receiptNumber)}</span></div>
    ${stamped ? `<div class="row"><span>Date</span><span class="amt">${escapeHtml(stamped)}</span></div>` : ""}
    <div class="row"><span>Payment</span><span class="amt">${escapeHtml(sale.paymentMethod.toUpperCase())}</span></div>
    ${sale.status !== "completed" ? `<div class="row"><span>Status</span><span class="amt">${escapeHtml(sale.status.toUpperCase())}</span></div>` : ""}
    <div class="rule"></div>
    ${itemRows}
    <div class="rule"></div>
    <div class="row"><span>Subtotal</span><span class="amt">${escapeHtml(formatMoney(sale.subtotalCents))}</span></div>
    ${sale.discountCents > 0 ? `<div class="row"><span>Discount</span><span class="amt">-${escapeHtml(formatMoney(sale.discountCents))}</span></div>` : ""}
    <div class="row"><span>Tax</span><span class="amt">${escapeHtml(formatMoney(sale.taxCents))}</span></div>
    ${sale.tipCents > 0 ? `<div class="row"><span>Tip</span><span class="amt">${escapeHtml(formatMoney(sale.tipCents))}</span></div>` : ""}
    <div class="row total"><span>TOTAL</span><span class="amt">${escapeHtml(formatMoney(sale.totalCents))}</span></div>
    <div class="rule"></div>
    ${sale.customerEmail ? `<div class="row"><span>Email</span><span class="amt">${escapeHtml(sale.customerEmail)}</span></div>` : ""}
    ${sale.notes ? `<p class="muted">${escapeHtml(sale.notes)}</p>` : ""}
    <p class="footer">Thank you for your business!</p>
  </main>
</body>
</html>`;
}

function asciiBytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out.push(code >= 0x20 && code <= 0x7e ? code : code === 0x0a ? 0x0a : 0x3f);
  }
  return out;
}

/**
 * Generates standard ESC/POS binary commands for 80mm or 58mm thermal printers,
 * with optional paper cut and cash-drawer kick pulse (ESC p 0 25 250).
 */
export function buildEscPosReceipt(
  sale: ReceiptSaleData,
  header: ReceiptStoreHeader,
  options?: { openCashDrawer?: boolean; cutPaper?: boolean },
): Uint8Array {
  const paperWidth = normalizePaperWidth(header.paperWidth);
  const cols = receiptCharWidth(paperWidth);
  const bytes: number[] = [];
  const pushLine = (text: string) => {
    bytes.push(...asciiBytes(text), 0x0a);
  };

  bytes.push(...ESC_INIT);
  bytes.push(...ESC_ALIGN_CENTER, ...ESC_BOLD_ON);
  pushLine((header.companyName || "Blossom POS").slice(0, cols));
  bytes.push(...ESC_BOLD_OFF);
  if (header.tagline) {
    pushLine(header.tagline.slice(0, cols));
  }
  bytes.push(...ESC_ALIGN_LEFT);

  const lines = formatReceiptTextLines(sale, header);
  // Skip the first store name (+ optional tagline) already emitted centered/bold above
  const skip = header.tagline ? 2 : 1;
  for (const line of lines.slice(skip)) {
    const isTotal = line.startsWith("TOTAL");
    if (isTotal) bytes.push(...ESC_BOLD_ON);
    pushLine(line);
    if (isTotal) bytes.push(...ESC_BOLD_OFF);
  }

  bytes.push(0x0a, 0x0a, 0x0a, 0x0a);
  if (options?.cutPaper !== false) {
    bytes.push(...GS_PARTIAL_CUT);
  }
  if (options?.openCashDrawer) {
    bytes.push(...ESC_POS_CASH_DRAWER_KICK);
  }
  return Uint8Array.from(bytes);
}
