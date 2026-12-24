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
  /** True when the hourly rate was derived from an annual salary (annual / 2,080 hours). */
  convertedFromSalary?: boolean;
};

export type EmployeeCsvColumnMapping = {
  /** Header text exactly as it appeared in the uploaded CSV. */
  source: string;
  /** Human label for the Blossom field it was mapped to. */
  target: string;
};

export type EmployeeCsvError = {
  rowNumber: number;
  message: string;
};

export type EmployeeCsvParseResult = {
  rows: ParsedEmployeeCsvRow[];
  errors: EmployeeCsvError[];
  /** Which uploaded columns were recognized, so the preview can show the mapping. */
  mappedColumns: EmployeeCsvColumnMapping[];
  /** Uploaded columns that were ignored. */
  ignoredColumns: string[];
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

type CsvField =
  | keyof Omit<ParsedEmployeeCsvRow, "rowNumber" | "convertedFromSalary">
  | "fullName"
  | "annualSalary"
  | "payType"
  | "status";

const HEADER_ALIASES: Record<string, CsvField> = {
  firstname: "firstName",
  first: "firstName",
  givenname: "firstName",
  employeefirstname: "firstName",
  legalfirstname: "firstName",
  lastname: "lastName",
  last: "lastName",
  surname: "lastName",
  familyname: "lastName",
  employeelastname: "lastName",
  legallastname: "lastName",
  employeename: "fullName",
  fullname: "fullName",
  name: "fullName",
  employee: "fullName",
  workername: "fullName",
  legalname: "fullName",
  email: "email",
  emailaddress: "email",
  workemail: "email",
  workemailaddress: "email",
  employeeemail: "email",
  primaryemail: "email",
  role: "role",
  title: "role",
  jobtitle: "role",
  position: "role",
  jobposition: "role",
  job: "role",
  department: "department",
  dept: "department",
  departmentname: "department",
  payrate: "payRate",
  hourlyrate: "payRate",
  rate: "payRate",
  hourlypay: "payRate",
  hourlywage: "payRate",
  wage: "payRate",
  payratehourly: "payRate",
  annualsalary: "annualSalary",
  salary: "annualSalary",
  yearlysalary: "annualSalary",
  annualpay: "annualSalary",
  annualwage: "annualSalary",
  annualwages: "annualSalary",
  salaryannual: "annualSalary",
  paytype: "payType",
  compensationtype: "payType",
  ratetype: "payType",
  paybasis: "payType",
  workertype: "workerType",
  classification: "workerType",
  type: "workerType",
  employmenttype: "workerType",
  workertypew21099: "workerType",
  phone: "phone",
  phonenumber: "phone",
  mobile: "phone",
  mobilephone: "phone",
  cellphone: "phone",
  workphone: "phone",
  hiredate: "hireDate",
  startdate: "hireDate",
  datehired: "hireDate",
  datestarted: "hireDate",
  originalhiredate: "hireDate",
  status: "status",
  employeestatus: "status",
  employmentstatus: "status",
};

const FIELD_LABELS: Record<CsvField, string> = {
  firstName: "First name",
  lastName: "Last name",
  fullName: "Full name (split into first and last)",
  email: "Email",
  role: "Role",
  department: "Department",
  payRate: "Hourly pay rate",
  annualSalary: "Annual salary (converted to hourly)",
  payType: "Pay type",
  workerType: "W-2 or 1099",
  phone: "Phone",
  hireDate: "Hire date",
  status: "Status (inactive rows are skipped)",
};

const INACTIVE_STATUSES = new Set([
  "inactive",
  "terminated",
  "former",
  "separated",
  "dismissed",
  "quit",
  "resigned",
  "deleted",
  "archived",
]);

/** Split "First Last", "First Middle Last", or "Last, First" into first and last name. */
export function splitFullName(value: string): { firstName: string; lastName: string } {
  const cleaned = value.trim().replace(/\s+/g, " ");
  if (!cleaned) return { firstName: "", lastName: "" };
  if (cleaned.includes(",")) {
    const [last, ...rest] = cleaned.split(",");
    return { firstName: rest.join(" ").trim(), lastName: last.trim() };
  }
  const parts = cleaned.split(" ");
  // A single-word name has no surname; keep the row importable with a placeholder.
  if (parts.length === 1) return { firstName: parts[0], lastName: "-" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

/** Accept YYYY-MM-DD, M/D/YYYY, M/D/YY, and M-D-YYYY; return YYYY-MM-DD or "". */
export function normalizeHireDate(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  const us = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  let year: number;
  let month: number;
  let day: number;
  if (iso) {
    [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else if (us) {
    year = Number(us[3]);
    if (us[3].length === 2) year += year >= 70 ? 1900 : 2000;
    [month, day] = [Number(us[1]), Number(us[2])];
  } else {
    return "";
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseMoney(value: string): number {
  const cleaned = value.replace(/[$,\s]/g, "").replace(/\/(hr|hour|yr|year)$/i, "");
  return cleaned === "" ? Number.NaN : Number(cleaned);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseEmployeeCsv(csvText: string, defaultHireDate: string): EmployeeCsvParseResult {
  const cleaned = csvText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    return { rows: [], errors: [{ rowNumber: 1, message: "CSV is empty." }], mappedColumns: [], ignoredColumns: [] };
  }
  const matrix = parseCsvLines(cleaned);
  if (matrix.length < 2) {
    return {
      rows: [],
      errors: [{ rowNumber: 1, message: "Include a header row and at least one employee row." }],
      mappedColumns: [],
      ignoredColumns: [],
    };
  }

  const headerMap = new Map<number, CsvField>();
  const mappedColumns: EmployeeCsvColumnMapping[] = [];
  const ignoredColumns: string[] = [];
  const usedFields = new Set<CsvField>();
  matrix[0].forEach((rawHeader, index) => {
    const mapped = HEADER_ALIASES[normalizeHeader(rawHeader)];
    // Keep the first column mapped to each field; later duplicates are ignored.
    if (mapped && !usedFields.has(mapped)) {
      headerMap.set(index, mapped);
      usedFields.add(mapped);
      mappedColumns.push({ source: rawHeader, target: FIELD_LABELS[mapped] });
    } else if (rawHeader.trim()) {
      ignoredColumns.push(rawHeader);
    }
  });

  const fields = new Set(headerMap.values());
  const hasSplitNames = fields.has("firstName") && fields.has("lastName");
  if (!hasSplitNames && !fields.has("fullName")) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message:
            "CSV header must include first and last name columns, or a full name column such as Employee Name.",
        },
      ],
      mappedColumns,
      ignoredColumns,
    };
  }

  const rows: ParsedEmployeeCsvRow[] = [];
  const errors: EmployeeCsvError[] = [];
  const seenEmails = new Set<string>();

  for (let i = 1; i < matrix.length; i += 1) {
    const rowNumber = i + 1;
    const rawRow = matrix[i];
    const record: Partial<Record<CsvField, string>> = {};
    headerMap.forEach((field, colIndex) => {
      record[field] = (rawRow[colIndex] ?? "").trim();
    });

    let firstName = record.firstName ?? "";
    let lastName = record.lastName ?? "";
    if ((!firstName || !lastName) && record.fullName) {
      const split = splitFullName(record.fullName);
      firstName = firstName || split.firstName;
      lastName = lastName || split.lastName;
    }
    const status = (record.status ?? "").toLowerCase().replace(/[^a-z]/g, "");
    if (status && INACTIVE_STATUSES.has(status)) {
      errors.push({ rowNumber, message: `Skipped: status is "${record.status}". Only active staff are imported.` });
      continue;
    }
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

    const payType = (record.payType ?? "").toLowerCase();
    const salaried = /salar|annual|yearly|exempt/.test(payType) && !/non.?exempt|hourly/.test(payType);
    const hourlyValue = parseMoney(record.payRate ?? "");
    const salaryValue = parseMoney(record.annualSalary ?? "");
    let payRate: number;
    let convertedFromSalary = false;
    if (record.annualSalary && Number.isFinite(salaryValue) && (salaried || !record.payRate || !Number.isFinite(hourlyValue))) {
      payRate = salaryValue / 2080;
      convertedFromSalary = true;
    } else if (record.payRate && salaried && hourlyValue > 500) {
      // A "Pay Rate" column on a salaried row holds the annual salary.
      payRate = hourlyValue / 2080;
      convertedFromSalary = true;
    } else if (!record.payRate && !record.annualSalary) {
      payRate = 15;
    } else {
      payRate = hourlyValue;
    }
    payRate = Math.round(payRate * 100) / 100;
    if (!Number.isFinite(payRate) || payRate <= 0 || payRate > 500) {
      errors.push({
        rowNumber,
        message: convertedFromSalary
          ? "Annual salary converts to an hourly rate outside $0.01 to $500.00."
          : "Pay rate must be between $0.01 and $500.00.",
      });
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

    const hireDate = normalizeHireDate(record.hireDate ?? "") || defaultHireDate;
    rows.push({
      rowNumber,
      firstName,
      lastName,
      email,
      role: record.role || "Team Member",
      department: record.department || "",
      payRate,
      convertedFromSalary,
      workerType,
      phone: record.phone || "",
      hireDate,
    });
  }

  return { rows, errors, mappedColumns, ignoredColumns };
}

export function buildEmployeeCsvTemplate(): string {
  return EMPLOYEE_CSV_TEMPLATE;
}

export function serializeEmployeeCsvRow(values: Array<string | number>): string {
  return values.map((value) => csvCell(value)).join(",");
}
