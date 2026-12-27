export type MigrationProviderFormat =
  | "auto"
  | "enterprise_workforce"
  | "cloud_smb"
  | "accounting_payroll"
  | "legacy_bureau"
  | "generic";

export type MigrationPresetInfo = {
  id: Exclude<MigrationProviderFormat, "auto">;
  label: string;
  description: string;
  sampleHeaders: string[];
};

export const MIGRATION_PRESETS: MigrationPresetInfo[] = [
  {
    id: "enterprise_workforce",
    label: "Enterprise Workforce Export",
    description: "Associate ID, Legal First/Last Name, Rate 1 Amount, YTD Gross, YTD Federal Tax",
    sampleHeaders: ["Associate ID", "Legal First Name", "Legal Last Name", "Work Email", "Job Title", "Home Department", "Rate 1 Amount", "YTD Gross", "YTD Federal Tax"],
  },
  {
    id: "cloud_smb",
    label: "Cloud SMB Payroll Export",
    description: "First name, Last name, Work email, Title, Compensation, YTD Gross Earnings",
    sampleHeaders: ["First name", "Last name", "Work email", "Title", "Department", "Compensation", "Worker Type", "Hire date", "YTD Gross Earnings"],
  },
  {
    id: "accounting_payroll",
    label: "Accounting Suite Payroll Export",
    description: "Employee, Email, Pay Rate, Pay Type, YTD Gross Wages, YTD Federal Withholding",
    sampleHeaders: ["Employee", "Email", "Title", "Department", "Pay Rate", "Pay Type", "Hire Date", "YTD Gross Wages", "YTD Federal Withholding"],
  },
  {
    id: "legacy_bureau",
    label: "Traditional Bureau Payroll Export",
    description: "Emp First Name, Emp Last Name, Email Address, Hourly Rate, YTD Gross Pay",
    sampleHeaders: ["Emp First Name", "Emp Last Name", "Email Address", "Position", "Dept", "Hourly Rate", "Status", "YTD Gross Pay", "YTD FIT"],
  },
  {
    id: "generic",
    label: "Generic / Standard CSV",
    description: "first_name, last_name, email, role, department, pay_rate, worker_type, ytd_gross",
    sampleHeaders: ["first_name", "last_name", "email", "role", "department", "pay_rate", "worker_type", "hire_date", "ytd_gross"],
  },
];

export type MigrationEmployeeRow = {
  rowNumber: number;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  department: string;
  payRate: number;
  convertedFromSalary: boolean;
  workerType: "w2" | "1099";
  phone: string;
  hireDate: string;
  ytdGross: number;
  ytdFederalTax: number;
  ytdSocialSecurity: number;
  ytdMedicare: number;
  ytdStateTax: number;
  duplicateReason?: string;
};

export type MigrationColumnMapping = {
  sourceHeader: string;
  mappedField: string;
};

export type MigrationParseError = {
  rowNumber: number;
  message: string;
};

export type MigrationParseResult = {
  detectedFormat: Exclude<MigrationProviderFormat, "auto">;
  rows: MigrationEmployeeRow[];
  duplicates: MigrationEmployeeRow[];
  errors: MigrationParseError[];
  mappedColumns: MigrationColumnMapping[];
  ignoredColumns: string[];
  totals: {
    validCount: number;
    duplicateCount: number;
    errorCount: number;
    totalYtdGross: number;
  };
};

/** Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) on untrusted CSV cells. */
export function sanitizeCsvCell(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return trimmed.replace(/^[=+\-@\t\r]+/, "").trim();
}

function parseCsvMatrix(text: string): string[][] {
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
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== "")) rows.push(row);
  return rows;
}

function normHeader(h: string): string {
  return h.replace(/^\uFEFF/, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

type CanonicalField =
  | "firstName"
  | "lastName"
  | "fullName"
  | "email"
  | "role"
  | "department"
  | "payRate"
  | "annualSalary"
  | "payType"
  | "workerType"
  | "phone"
  | "hireDate"
  | "status"
  | "ytdGross"
  | "ytdFederalTax"
  | "ytdSocialSecurity"
  | "ytdMedicare"
  | "ytdStateTax";

const ALIASES: Record<string, CanonicalField> = {
  // Names
  firstname: "firstName",
  first: "firstName",
  legalfirstname: "firstName",
  empfirstname: "firstName",
  employeefirstname: "firstName",
  givenname: "firstName",
  lastname: "lastName",
  last: "lastName",
  legallastname: "lastName",
  emplastname: "lastName",
  employeelastname: "lastName",
  surname: "lastName",
  fullname: "fullName",
  employeename: "fullName",
  employee: "fullName",
  name: "fullName",
  worker: "fullName",
  // Contact
  email: "email",
  emailaddress: "email",
  workemail: "email",
  personalemail: "email",
  phone: "phone",
  phonenumber: "phone",
  mobile: "phone",
  workphone: "phone",
  // Role & Dept
  role: "role",
  title: "role",
  jobtitle: "role",
  position: "role",
  department: "department",
  dept: "department",
  homedepartment: "department",
  homedepartmentdescription: "department",
  team: "department",
  // Pay
  payrate: "payRate",
  hourlyrate: "payRate",
  rate: "payRate",
  rate1amount: "payRate",
  baserate: "payRate",
  compensation: "payRate",
  compensationrate: "payRate",
  wage: "payRate",
  annualsalary: "annualSalary",
  salary: "annualSalary",
  annualpay: "annualSalary",
  paytype: "payType",
  paymethod: "payType",
  compensationtype: "payType",
  workertype: "workerType",
  employeetype: "workerType",
  taxtype: "workerType",
  classification: "workerType",
  // Dates & status
  hiredate: "hireDate",
  startdate: "hireDate",
  dateofhire: "hireDate",
  status: "status",
  employmentstatus: "status",
  // YTD
  ytdgross: "ytdGross",
  ytdgrosswages: "ytdGross",
  ytdgrossearnings: "ytdGross",
  ytdgrosspay: "ytdGross",
  grossytd: "ytdGross",
  priorytdgross: "ytdGross",
  ytdfederaltax: "ytdFederalTax",
  ytdfederalwithholding: "ytdFederalTax",
  ytdfit: "ytdFederalTax",
  federalwithholdingytd: "ytdFederalTax",
  ytdsocialsecurity: "ytdSocialSecurity",
  ytdsstax: "ytdSocialSecurity",
  ytdoasdi: "ytdSocialSecurity",
  ytdmedicare: "ytdMedicare",
  ytdmedicaretax: "ytdMedicare",
  ytdstatetax: "ytdStateTax",
  ytdstatewithholding: "ytdStateTax",
  ytdsit: "ytdStateTax",
};

export function detectMigrationFormat(headers: string[]): Exclude<MigrationProviderFormat, "auto"> {
  const set = new Set(headers.map(normHeader));
  if (set.has("associateid") || set.has("legalfirstname") || set.has("rate1amount")) {
    return "enterprise_workforce";
  }
  if (set.has("empfirstname") || set.has("emplastname") || set.has("ytdfit") || set.has("ytdgrosspay")) {
    return "legacy_bureau";
  }
  if (set.has("ytdgrossearnings") || (set.has("compensation") && set.has("workemail"))) {
    return "cloud_smb";
  }
  if (set.has("ytdgrosswages") || set.has("ytdfederalwithholding") || (set.has("employee") && set.has("payrate"))) {
    return "accounting_payroll";
  }
  return "generic";
}

function parseMoney(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function parseDate(raw: string, fallback: string): string {
  const clean = sanitizeCsvCell(raw);
  if (!clean) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const slash = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    const [, m, d, y] = slash;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return fallback;
}

function splitFullName(full: string): { firstName: string; lastName: string } {
  const clean = sanitizeCsvCell(full);
  if (clean.includes(",")) {
    const [last, first] = clean.split(",").map((s) => s.trim());
    return { firstName: first || "", lastName: last || "" };
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] || "", lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function parseMigrationCsv(
  csvText: string,
  options: {
    defaultHireDate: string;
    format?: MigrationProviderFormat;
    existingEmails?: Iterable<string>;
  },
): MigrationParseResult {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return {
      detectedFormat: options.format && options.format !== "auto" ? options.format : "generic",
      rows: [],
      duplicates: [],
      errors: [{ rowNumber: 1, message: "CSV must include a header row and at least one employee row." }],
      mappedColumns: [],
      ignoredColumns: [],
      totals: { validCount: 0, duplicateCount: 0, errorCount: 1, totalYtdGross: 0 },
    };
  }

  const rawHeaders = matrix[0];
  const detectedFormat =
    options.format && options.format !== "auto" ? options.format : detectMigrationFormat(rawHeaders);

  const indexByField = new Map<CanonicalField, number>();
  const mappedColumns: MigrationColumnMapping[] = [];
  const ignoredColumns: string[] = [];

  rawHeaders.forEach((header, idx) => {
    const field = ALIASES[normHeader(header)];
    if (field && !indexByField.has(field)) {
      indexByField.set(field, idx);
      mappedColumns.push({ sourceHeader: header, mappedField: field });
    } else if (header.trim()) {
      ignoredColumns.push(header.trim());
    }
  });

  const existingSet = new Set<string>();
  for (const e of options.existingEmails ?? []) {
    const normalized = e.trim().toLowerCase();
    if (normalized) existingSet.add(normalized);
  }
  const seenInFile = new Set<string>();

  const rows: MigrationEmployeeRow[] = [];
  const duplicates: MigrationEmployeeRow[] = [];
  const errors: MigrationParseError[] = [];

  const readField = (line: string[], field: CanonicalField): string => {
    const idx = indexByField.get(field);
    return idx == null ? "" : (line[idx] ?? "");
  };

  for (let i = 1; i < matrix.length; i += 1) {
    const line = matrix[i];
    const rowNumber = i + 1;

    const statusRaw = sanitizeCsvCell(readField(line, "status")).toLowerCase();
    if (statusRaw === "terminated" || statusRaw === "inactive") {
      errors.push({ rowNumber, message: `Skipped inactive/terminated row (${statusRaw}).` });
      continue;
    }

    let firstName = sanitizeCsvCell(readField(line, "firstName"));
    let lastName = sanitizeCsvCell(readField(line, "lastName"));
    if ((!firstName || !lastName) && readField(line, "fullName")) {
      const split = splitFullName(readField(line, "fullName"));
      if (!firstName) firstName = split.firstName;
      if (!lastName) lastName = split.lastName;
    }
    if (!firstName || !lastName) {
      errors.push({ rowNumber, message: "Missing first name or last name." });
      continue;
    }

    const emailRaw = sanitizeCsvCell(readField(line, "email")).toLowerCase();
    if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      errors.push({ rowNumber, message: `Invalid email address "${emailRaw}".` });
      continue;
    }

    const payTypeRaw = sanitizeCsvCell(readField(line, "payType")).toLowerCase();
    const salaryNum = parseMoney(readField(line, "annualSalary"));
    const rateNum = parseMoney(readField(line, "payRate"));

    let payRate = 0;
    let convertedFromSalary = false;
    if (salaryNum != null && salaryNum > 0) {
      payRate = Math.round((salaryNum / 2080) * 100) / 100;
      convertedFromSalary = true;
    } else if (rateNum != null && rateNum > 0) {
      if (payTypeRaw.includes("salary") || rateNum > 500) {
        payRate = Math.round((rateNum / 2080) * 100) / 100;
        convertedFromSalary = true;
      } else {
        payRate = rateNum;
      }
    } else {
      errors.push({ rowNumber, message: "Missing or invalid pay rate / annual salary." });
      continue;
    }

    const workerRaw = sanitizeCsvCell(readField(line, "workerType")).toLowerCase();
    const workerType: "w2" | "1099" =
      workerRaw.includes("1099") || workerRaw.includes("contractor") ? "1099" : "w2";

    const row: MigrationEmployeeRow = {
      rowNumber,
      firstName,
      lastName,
      email: emailRaw,
      role: sanitizeCsvCell(readField(line, "role")) || "Staff",
      department: sanitizeCsvCell(readField(line, "department")),
      payRate,
      convertedFromSalary,
      workerType,
      phone: sanitizeCsvCell(readField(line, "phone")),
      hireDate: parseDate(readField(line, "hireDate"), options.defaultHireDate),
      ytdGross: parseMoney(readField(line, "ytdGross")) ?? 0,
      ytdFederalTax: parseMoney(readField(line, "ytdFederalTax")) ?? 0,
      ytdSocialSecurity: parseMoney(readField(line, "ytdSocialSecurity")) ?? 0,
      ytdMedicare: parseMoney(readField(line, "ytdMedicare")) ?? 0,
      ytdStateTax: parseMoney(readField(line, "ytdStateTax")) ?? 0,
    };

    const dedupeKey = emailRaw || `${firstName.toLowerCase()}|${lastName.toLowerCase()}`;
    if (emailRaw && existingSet.has(emailRaw)) {
      row.duplicateReason = "Already exists in company directory";
      duplicates.push(row);
      continue;
    }
    if (seenInFile.has(dedupeKey)) {
      row.duplicateReason = "Duplicate row inside uploaded CSV";
      duplicates.push(row);
      continue;
    }
    seenInFile.add(dedupeKey);
    rows.push(row);
  }

  const totalYtdGross = Math.round(rows.reduce((s, r) => s + r.ytdGross, 0) * 100) / 100;
  return {
    detectedFormat,
    rows,
    duplicates,
    errors,
    mappedColumns,
    ignoredColumns,
    totals: {
      validCount: rows.length,
      duplicateCount: duplicates.length,
      errorCount: errors.length,
      totalYtdGross,
    },
  };
}
