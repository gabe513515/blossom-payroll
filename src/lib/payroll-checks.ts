// Printable voucher payroll checks: one 8.5x11" page per employee with the check on
// top and two pay-stub vouchers below (standard QuickBooks / VersaCheck top-check stock).
// The employer prints these on their own check stock and signs them; Blossom never
// moves money and never prints bank account numbers.

export type CheckStubLine = {
  employeeId: number;
  employeeName: string;
  regularHours: number;
  overtimeHours: number;
  regularPay: number;
  overtimePay: number;
  tips: number;
  grossPay: number;
  federalWithholding: number;
  stateWithholding: number;
  socialSecurity: number;
  medicare: number;
  retirementEmployee: number;
  otherDeductions: number;
  netPay: number;
  ytdGross: number;
  ytdNet: number;
};

export type CheckCompany = {
  name: string;
  bankName?: string;
  footer?: string;
};

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES = ["", " Thousand", " Million", " Billion"];

export function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function underThousand(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds > 0) parts.push(ONES[hundreds] + " Hundred");
  if (rest >= 20) {
    const tens = TENS[Math.floor(rest / 10)];
    const ones = rest % 10;
    parts.push(ones > 0 ? tens + "-" + ONES[ones] : tens);
  } else if (rest > 0) {
    parts.push(ONES[rest]);
  }
  return parts.join(" ");
}

/** Whole number to English words, e.g. 1234 -> "One Thousand Two Hundred Thirty-Four". */
export function integerToWords(value: number): string {
  let n = Math.floor(Math.abs(value));
  if (n === 0) return "Zero";
  const groups: string[] = [];
  let scale = 0;
  while (n > 0) {
    const group = n % 1000;
    if (group > 0) groups.unshift(underThousand(group) + SCALES[scale]);
    n = Math.floor(n / 1000);
    scale++;
  }
  return groups.join(" ");
}

/** Check-style amount in words, e.g. 1234.5 -> "One Thousand Two Hundred Thirty-Four and 50/100". */
export function amountToWords(amount: number): string {
  const cents = Math.round(Math.abs(amount) * 100);
  const dollars = Math.floor(cents / 100);
  const remainder = cents % 100;
  return integerToWords(dollars) + " and " + String(remainder).padStart(2, "0") + "/100";
}

export function formatMoney(value: number): string {
  return (Math.round(value * 100) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function formatCheckDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return m + "/" + d + "/" + y;
}

function hours(value: number): string {
  return (Math.round(value * 100) / 100).toFixed(2);
}

function voucher(options: {
  stub: CheckStubLine;
  company: CheckCompany;
  checkNumber: number;
  payDate: string;
  periodStart: string;
  periodEnd: string;
  label: string;
}): string {
  const s = options.stub;
  const rows: Array<[string, string, string]> = [
    ["Regular pay (" + hours(s.regularHours) + " hrs)", formatMoney(s.regularPay), ""],
    ["Overtime pay (" + hours(s.overtimeHours) + " hrs)", formatMoney(s.overtimePay), ""],
    ["Tips", formatMoney(s.tips), ""],
    ["Gross pay", formatMoney(s.grossPay), formatMoney(s.ytdGross)],
    ["Federal income tax", "", "-" + formatMoney(s.federalWithholding)],
    ["State income tax", "", "-" + formatMoney(s.stateWithholding)],
    ["Social Security", "", "-" + formatMoney(s.socialSecurity)],
    ["Medicare", "", "-" + formatMoney(s.medicare)],
    ["Retirement", "", "-" + formatMoney(s.retirementEmployee)],
    ["Other deductions", "", "-" + formatMoney(s.otherDeductions)],
    ["Net pay", "", formatMoney(s.netPay)],
  ];
  return (
    '<section class="voucher">' +
    '<div class="voucher-head"><div><strong>' +
    escapeHtml(options.company.name) +
    "</strong><br />" +
    escapeHtml(options.label) +
    '</div><div class="right"><strong>' +
    escapeHtml(s.employeeName) +
    "</strong><br />Check #" +
    escapeHtml(options.checkNumber) +
    " &middot; Pay date " +
    escapeHtml(formatCheckDate(options.payDate)) +
    "<br />Period " +
    escapeHtml(formatCheckDate(options.periodStart)) +
    " &ndash; " +
    escapeHtml(formatCheckDate(options.periodEnd)) +
    "</div></div>" +
    '<table><thead><tr><th>Description</th><th class="num">Earnings</th><th class="num">Amount</th></tr></thead><tbody>' +
    rows
      .map(
        ([label, earnings, amount], index) =>
          '<tr' +
          (index === rows.length - 1 || label === "Gross pay" ? ' class="strong"' : "") +
          "><td>" +
          escapeHtml(label) +
          '</td><td class="num">' +
          escapeHtml(earnings) +
          '</td><td class="num">' +
          escapeHtml(amount) +
          "</td></tr>",
      )
      .join("") +
    '</tbody></table><p class="ytd">Year-to-date net pay: ' +
    escapeHtml(formatMoney(s.ytdNet)) +
    "</p></section>"
  );
}

function checkFace(options: {
  stub: CheckStubLine;
  company: CheckCompany;
  checkNumber: number;
  payDate: string;
  memo: string;
}): string {
  const s = options.stub;
  const words = amountToWords(s.netPay);
  return (
    '<section class="check">' +
    '<div class="check-top"><div class="payer"><strong>' +
    escapeHtml(options.company.name) +
    "</strong>" +
    (options.company.bankName ? "<br />" + escapeHtml(options.company.bankName) : "") +
    '</div><div class="check-no">' +
    escapeHtml(options.checkNumber) +
    '</div></div>' +
    '<div class="date-row"><span>Date</span> <span class="line date">' +
    escapeHtml(formatCheckDate(options.payDate)) +
    "</span></div>" +
    '<div class="pay-row"><span class="label">PAY TO THE<br />ORDER OF</span><span class="line payee">' +
    escapeHtml(s.employeeName) +
    '</span><span class="amount-box">**' +
    escapeHtml(formatMoney(s.netPay)) +
    "</span></div>" +
    '<div class="words-row"><span class="line words">' +
    escapeHtml(words) +
    '</span><span class="dollars">DOLLARS</span></div>' +
    '<div class="check-bottom"><div class="memo"><span>MEMO</span> <span class="line">' +
    escapeHtml(options.memo) +
    '</span></div><div class="signature"><span class="line sig"></span><span>AUTHORIZED SIGNATURE</span></div></div>' +
    "</section>"
  );
}

export function buildPayrollChecksHtml(options: {
  runId: number;
  company: CheckCompany;
  stubs: CheckStubLine[];
  payDate: string;
  periodStart: string;
  periodEnd: string;
  startCheckNumber?: number;
}): { html: string; checkCount: number; skipped: number } {
  const start = options.startCheckNumber ?? 1001;
  const payable = options.stubs.filter((stub) => Math.round(stub.netPay * 100) > 0);
  const skipped = options.stubs.length - payable.length;
  const memo = "Payroll " + formatCheckDate(options.periodStart) + " - " + formatCheckDate(options.periodEnd);

  const pages = payable
    .map((stub, index) => {
      const checkNumber = start + index;
      return (
        '<article class="page">' +
        checkFace({ stub, company: options.company, checkNumber, payDate: options.payDate, memo }) +
        voucher({
          stub,
          company: options.company,
          checkNumber,
          payDate: options.payDate,
          periodStart: options.periodStart,
          periodEnd: options.periodEnd,
          label: "Pay stub - employee copy",
        }) +
        voucher({
          stub,
          company: options.company,
          checkNumber,
          payDate: options.payDate,
          periodStart: options.periodStart,
          periodEnd: options.periodEnd,
          label: "Pay stub - employer copy",
        }) +
        "</article>"
      );
    })
    .join("\n");

  const body =
    payable.length === 0
      ? '<p class="empty">No employees in this pay run have net pay above $0.00, so there are no checks to print.</p>'
      : pages;

  const html =
    "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\" />" +
    '<meta name="viewport" content="width=device-width, initial-scale=1" />' +
    '<meta name="robots" content="noindex" />' +
    "<title>Payroll checks - " +
    escapeHtml(options.company.name) +
    " - run " +
    escapeHtml(options.runId) +
    "</title><style>" +
    "*{box-sizing:border-box}body{margin:0;background:#eef1ee;font-family:Arial,Helvetica,sans-serif;color:#111}" +
    ".toolbar{position:sticky;top:0;display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:12px 16px;background:#1f4d3a;color:#fff}" +
    ".toolbar button{font:inherit;font-weight:600;border:0;border-radius:999px;padding:10px 18px;background:#fff;color:#1f4d3a;cursor:pointer}" +
    ".toolbar p{margin:0;font-size:13px}" +
    ".page{position:relative;width:8.5in;height:11in;margin:16px auto;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.15);overflow:hidden;page-break-after:always;break-after:page}" +
    ".check{position:absolute;top:0;left:0;width:8.5in;height:3.5in;padding:.35in .45in .3in;border-bottom:1px dashed #bbb}" +
    ".check-top{display:flex;justify-content:space-between;font-size:13px}.check-no{font-size:18px;font-weight:700}" +
    ".date-row{display:flex;justify-content:flex-end;gap:8px;margin-top:.15in;font-size:12px}" +
    ".line{border-bottom:1px solid #333;display:inline-block}.date{min-width:1.6in;text-align:center}" +
    ".pay-row{display:flex;align-items:flex-end;gap:10px;margin-top:.22in;font-size:12px}.pay-row .label{font-size:9px;line-height:1.1;width:.75in}" +
    ".payee{flex:1;font-size:15px;font-weight:600;padding-left:6px}" +
    ".amount-box{border:1px solid #333;padding:3px 8px;font-size:15px;font-weight:700;min-width:1.4in;text-align:right}" +
    ".words-row{display:flex;align-items:flex-end;gap:8px;margin-top:.2in}.words{flex:1;font-size:13px;padding-left:6px}.dollars{font-size:10px}" +
    ".check-bottom{display:flex;justify-content:space-between;align-items:flex-end;margin-top:.35in;font-size:10px}" +
    ".memo{display:flex;gap:6px;align-items:flex-end;width:3.4in}.memo .line{flex:1;font-size:11px}" +
    ".signature{display:flex;flex-direction:column;align-items:center;width:3in}.sig{width:100%;height:.25in}" +
    ".voucher{position:absolute;left:0;width:8.5in;height:3.75in;padding:.3in .5in;font-size:11px;border-bottom:1px dashed #bbb}" +
    ".voucher:nth-of-type(2){top:3.5in}.voucher:nth-of-type(3){top:7.25in;border-bottom:0}" +
    ".voucher-head{display:flex;justify-content:space-between;margin-bottom:6px}.right{text-align:right}" +
    "table{width:100%;border-collapse:collapse}th,td{padding:2px 6px;border-bottom:1px solid #ddd;text-align:left}" +
    ".num{text-align:right}tr.strong td{font-weight:700}.ytd{margin:6px 0 0;text-align:right}" +
    ".empty{max-width:640px;margin:40px auto;padding:20px;background:#fff;border-radius:12px}" +
    "@media print{body{background:#fff}.toolbar{display:none!important}.page{margin:0;box-shadow:none}@page{size:letter;margin:0}}" +
    "</style></head><body>" +
    '<div class="toolbar"><button type="button" onclick="window.print()">Print checks</button>' +
    "<p>" +
    escapeHtml(payable.length) +
    " check" +
    (payable.length === 1 ? "" : "s") +
    " for pay run #" +
    escapeHtml(options.runId) +
    (skipped > 0 ? " (" + escapeHtml(skipped) + " with $0.00 net pay skipped)" : "") +
    ". Print on standard top-check voucher stock at 100% scale (no \u201cfit to page\u201d). Sign each check before handing it out.</p></div>" +
    body +
    "</body></html>\n";

  return { html, checkCount: payable.length, skipped };
}
