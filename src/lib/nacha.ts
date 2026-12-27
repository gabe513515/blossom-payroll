// Standard NACHA ACH file generator (PPD credits) for payroll direct deposit.
// Every record is exactly 94 characters; the file is padded with all-"9" lines
// so the total record count is a multiple of the blocking factor (10).

export type NachaEntry = {
  employeeId: number;
  name: string;
  routing: string;
  account: string;
  accountType: string;
  netPay: number;
};

export type NachaOrigin = {
  /** Company's bank routing number (ODFI), 9 digits. */
  bankRouting: string;
  /** Company's bank name, used as the Immediate Destination name. */
  bankName?: string;
  /** Company name, used as the Immediate Origin / batch company name. */
  companyName: string;
  /** Company EIN (9 digits, dash optional). */
  ein: string;
};

export type NachaSecCode = "PPD" | "CCD";

export type NachaResult = {
  content: string;
  entryCount: number;
  totalCents: number;
  debitCents: number;
  creditCents: number;
  balanced: boolean;
  secCode: NachaSecCode;
  skipped: { employeeId: number; name: string; reason: string }[];
};

export class NachaError extends Error {}

export const RECORD_LENGTH = 94;
const BLOCKING_FACTOR = 10;

/** ABA routing number check: 3(d1+d4+d7) + 7(d2+d5+d8) + (d3+d6+d9) must be divisible by 10. */
export function isValidAbaRouting(value: string): boolean {
  const digits = value.trim();
  if (!/^\d{9}$/.test(digits)) return false;
  const d = digits.split("").map(Number);
  const sum = 3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8]);
  return sum % 10 === 0;
}

export function normalizeEin(value: string): string {
  return value.replace(/[\s-]/g, "");
}

function ascii(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .toUpperCase();
}

function alpha(value: string, width: number): string {
  return ascii(value).slice(0, width).padEnd(width, " ");
}

function num(value: number, width: number): string {
  const text = String(Math.max(0, Math.trunc(value)));
  if (text.length > width) throw new NachaError("A value is too large for the NACHA file.");
  return text.padStart(width, "0");
}

function yymmdd(date: Date): string {
  const yy = String(date.getUTCFullYear()).slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return yy + mm + dd;
}

function hhmm(date: Date): string {
  return String(date.getUTCHours()).padStart(2, "0") + String(date.getUTCMinutes()).padStart(2, "0");
}

function isoToUtc(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function assertRecord(line: string): string {
  if (line.length !== RECORD_LENGTH) {
    throw new NachaError(`NACHA record has ${line.length} characters instead of ${RECORD_LENGTH}.`);
  }
  return line;
}

export function buildNachaFile(options: {
  origin: NachaOrigin;
  entries: NachaEntry[];
  /** Effective entry date (payday), YYYY-MM-DD. */
  effectiveDate: string;
  createdAt?: Date;
  fileIdModifier?: string;
  secCode?: NachaSecCode;
  balancedOffset?: boolean;
  companyAccount?: string;
  companyAccountType?: "checking" | "savings";
}): NachaResult {
  const createdAt = options.createdAt ?? new Date();
  const routing = options.origin.bankRouting.trim();
  if (!isValidAbaRouting(routing)) {
    throw new NachaError("Your company's bank routing number must be a valid 9-digit ABA routing number.");
  }
  const ein = normalizeEin(options.origin.ein);
  if (!/^\d{9}$/.test(ein)) {
    throw new NachaError("Your company's EIN must be 9 digits.");
  }
  const companyName = options.origin.companyName.trim() || "COMPANY";
  const bankName = (options.origin.bankName ?? "").trim() || "COMPANY BANK";
  const odfi8 = routing.slice(0, 8);
  const companyId = `1${ein}`;

  const skipped: NachaResult["skipped"] = [];
  const included: { entry: NachaEntry; cents: number; routing: string; account: string }[] = [];
  for (const entry of options.entries) {
    const entryRouting = entry.routing.trim();
    const account = entry.account.trim();
    const cents = Math.round(entry.netPay * 100);
    if (cents <= 0) {
      skipped.push({ employeeId: entry.employeeId, name: entry.name, reason: "no net pay" });
      continue;
    }
    if (!entryRouting || !account) {
      skipped.push({ employeeId: entry.employeeId, name: entry.name, reason: "no direct deposit details" });
      continue;
    }
    if (!isValidAbaRouting(entryRouting) || !/^[A-Za-z0-9]{1,17}$/.test(account)) {
      skipped.push({ employeeId: entry.employeeId, name: entry.name, reason: "invalid direct deposit details" });
      continue;
    }
    included.push({ entry, cents, routing: entryRouting, account });
  }
  if (included.length === 0) {
    throw new NachaError(
      "No employees in this pay run have direct deposit bank details on file yet. Add each employee's routing and account number on their profile under People, then download the bank ACH file again.",
    );
  }

  const fileModifier = (options.fileIdModifier ?? "A").slice(0, 1).toUpperCase();
  const lines: string[] = [];

  // File Header Record (1)
  lines.push(
    assertRecord(
      "1" +
        "01" +
        " " + routing +
        companyId.padEnd(10, " ") +
        yymmdd(createdAt) +
        hhmm(createdAt) +
        fileModifier +
        "094" +
        "10" +
        "1" +
        alpha(bankName, 23) +
        alpha(companyName, 23) +
        alpha("", 8),
    ),
  );

  const effective = isoToUtc(options.effectiveDate);
  const secCode: NachaSecCode = options.secCode === "CCD" ? "CCD" : "PPD";
  const balancedOffset = Boolean(options.balancedOffset);
  const serviceClassCode = balancedOffset ? "200" : "220";

  // Batch Header Record (5): 200 = mixed debits & credits (balanced), 220 = credits only
  lines.push(
    assertRecord(
      "5" +
        serviceClassCode +
        alpha(companyName, 16) +
        alpha("", 20) +
        companyId +
        secCode +
        alpha("PAYROLL", 10) +
        yymmdd(effective) +
        yymmdd(effective) +
        "   " +
        "1" +
        odfi8 +
        num(1, 7),
    ),
  );

  let hashSum = 0;
  let creditCents = 0;
  let debitCents = 0;
  let totalEntries = 0;

  included.forEach((item, index) => {
    const savings = item.entry.accountType.trim().toLowerCase() === "savings";
    hashSum += Number(item.routing.slice(0, 8));
    creditCents += item.cents;
    totalEntries += 1;
    // Entry Detail Record (6): 22 = checking credit, 32 = savings credit
    lines.push(
      assertRecord(
        "6" +
          (savings ? "32" : "22") +
          item.routing.slice(0, 8) +
          item.routing.slice(8, 9) +
          item.account.padEnd(17, " ") +
          num(item.cents, 10) +
          alpha(String(item.entry.employeeId), 15) +
          alpha(item.entry.name, 22) +
          "  " +
          "0" +
          odfi8 +
          num(index + 1, 7),
      ),
    );
  });

  if (balancedOffset) {
    const offsetAccount = (options.companyAccount ?? "000000000").replace(/[^A-Za-z0-9]/g, "").slice(0, 17) || "000000000";
    const offsetTxCode = options.companyAccountType === "savings" ? "37" : "27";
    hashSum += Number(routing.slice(0, 8));
    debitCents = creditCents;
    totalEntries += 1;
    lines.push(
      assertRecord(
        "6" +
          offsetTxCode +
          routing.slice(0, 8) +
          routing.slice(8, 9) +
          offsetAccount.padEnd(17, " ") +
          num(debitCents, 10) +
          alpha("OFFSET", 15) +
          alpha(companyName, 22) +
          "  " +
          "0" +
          odfi8 +
          num(totalEntries, 7),
      ),
    );
  }

  const entryHash = String(hashSum).slice(-10).padStart(10, "0");

  // Batch Control Record (8)
  lines.push(
    assertRecord(
      "8" +
        serviceClassCode +
        num(totalEntries, 6) +
        entryHash +
        num(debitCents, 12) +
        num(creditCents, 12) +
        companyId +
        alpha("", 19) +
        alpha("", 6) +
        odfi8 +
        num(1, 7),
    ),
  );

  // File Control Record (9)
  const recordsBeforePadding = lines.length + 1;
  const blockCount = Math.ceil(recordsBeforePadding / BLOCKING_FACTOR);
  lines.push(
    assertRecord(
      "9" +
        num(1, 6) +
        num(blockCount, 6) +
        num(totalEntries, 8) +
        entryHash +
        num(debitCents, 12) +
        num(creditCents, 12) +
        alpha("", 39),
    ),
  );

  while (lines.length % BLOCKING_FACTOR !== 0) {
    lines.push("9".repeat(RECORD_LENGTH));
  }

  return {
    content: lines.join("\r\n") + "\r\n",
    entryCount: included.length,
    totalCents: creditCents,
    debitCents,
    creditCents,
    balanced: balancedOffset ? debitCents === creditCents : true,
    secCode,
    skipped,
  };
}
