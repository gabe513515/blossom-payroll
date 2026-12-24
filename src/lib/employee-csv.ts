import { csvCell } from "./csv";

export type ParsedEmployeeCsvRow = {
  rowNumber: number;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  department: string;
  payRate: number;
  workerType: "w2" | "1099";
  phone: string;
  hireDate: string;
};

export type EmployeeCsvError = {
  rowNumber: number;
  message: string;
};

export type EmployeeCsvParseResult = {
  rows: ParsedEmployeeCsvRow[];
  errors: EmployeeCsvError[];
};

export const EMPLOYEE_CSV_TEMPLATE = [
  "first_name,last_name,email,role,department,pay_rate,worker_type,phone,hire_date",
  "Maria,Lopez,maria@example.com,Shift Lead,Operations,21.50,w2,432-555-0142,2026-01-15",
  "Devon,Brooks,devon@example.com,Field Technician,Field Service,28.00,1099,432-555-0199,2026-02-01",
].join("\n");

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const HEADER_ALIASES: Record<string, keyof Omit<ParsedEmployeeCsvRow, "rowNumber">> = {
  firstname: "firstName",
  first: "firstName",
  lastname: "lastName",
  last: "lastName",
  email: "email",
  emailaddress: "email",
  role: "role",
  title: "role",
  jobtitle: "role",
  department: "department",
  dept: "department",
  payrate: "payRate",
  hourlyrate: "payRate",
  rate: "payRate",
  workertype: "workerType",
  classification: "workerType",
  type: "workerType",
  phone: "phone",
  phonenumber: "phone",
  hiredate: "hireDate",
  startdate: "hireDate",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseEmployeeCsv(csvText: string, defaultHireDate: string): EmployeeCsvParseResult {
  const cleaned = csvText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    return { rows: [], errors: [{ rowNumber: 1, message: "CSV is empty." }] };
  }
  const matrix = parseCsvLines(cleaned);
  if (matrix.length < 2) {
    return {
      rows: [],
      errors: [{ rowNumber: 1, message: "Include a header row and at least one employee row." }],
    };
  }

  const headerMap = new Map<number, keyof Omit<ParsedEmployeeCsvRow, "rowNumber">>();
  matrix[0].forEach((rawHeader, index) => {
    const mapped = HEADER_ALIASES[normalizeHeader(rawHeader)];
    if (mapped) headerMap.set(index, mapped);
  });

  if (![...headerMap.values()].includes("firstName") || ![...headerMap.values()].includes("lastName")) {
    return {
      rows: [],
      errors: [{ rowNumber: 1, message: "CSV header must include first_name and last_name columns." }],
    };
  }

  const rows: ParsedEmployeeCsvRow[] = [];
  const errors: EmployeeCsvError[] = [];
  const seenEmails = new Set<string>();

  for (let i = 1; i < matrix.length; i += 1) {
    const rowNumber = i + 1;
    const rawRow = matrix[i];
    const record: Record<string, string> = {};
    headerMap.forEach((field, colIndex) => {
      record[field] = (rawRow[colIndex] ?? "").trim();
    });

    const firstName = record.firstName ?? "";
    const lastName = record.lastName ?? "";
    if (!firstName || !lastName) {
      errors.push({ rowNumber, message: "First name and last name are required." });
      continue;
    }

    const email = (record.email ?? "").toLowerCase();
    if (email && !EMAIL_RE.test(email)) {
      errors.push({ rowNumber, message: `Invalid email address: "${record.email}".` });
      continue;
    }
    if (email) {
      if (seenEmails.has(email)) {
        errors.push({ rowNumber, message: `Duplicate email in CSV: "${email}".` });
        continue;
      }
      seenEmails.add(email);
    }

    const rawRate = (record.payRate ?? "").replace(/[$,]/g, "");
    const payRate = rawRate === "" ? 15 : Number(rawRate);
    if (!Number.isFinite(payRate) || payRate <= 0 || payRate > 500) {
      errors.push({ rowNumber, message: "Pay rate must be between $0.01 and $500.00." });
      continue;
    }

    const rawType = (record.workerType ?? "w2").toLowerCase().replace(/[^a-z0-9]/g, "");
    let workerType: "w2" | "1099" = "w2";
    if (rawType === "1099" || rawType === "contractor" || rawType === "1099nec") {
      workerType = "1099";
    } else if (rawType !== "" && rawType !== "w2" && rawType !== "employee") {
      errors.push({ rowNumber, message: `Worker type must be w2 or 1099 (got "${record.workerType}").` });
      continue;
    }

    const hireDate = record.hireDate && DATE_RE.test(record.hireDate) ? record.hireDate : defaultHireDate;
    rows.push({
      rowNumber,
      firstName,
      lastName,
      email,
      role: record.role || "Team Member",
      department: record.department || "",
      payRate: Math.round(payRate * 100) / 100,
      workerType,
      phone: record.phone || "",
      hireDate,
    });
  }

  return { rows, errors };
}

export function buildEmployeeCsvTemplate(): string {
  return EMPLOYEE_CSV_TEMPLATE;
}

export function serializeEmployeeCsvRow(values: Array<string | number>): string {
  return values.map((value) => csvCell(value)).join(",");
}
