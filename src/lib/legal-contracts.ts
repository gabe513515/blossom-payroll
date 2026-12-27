export const COUNSEL_REVIEW_NOTICE =
  "Counsel-review notice: these agreements are operational templates for Blossom Payroll customers. They are not a substitute for advice from your attorney. Have qualified counsel review them before you rely on them.";

export const DPA_VERSION = "2026-12-27-dpa";
export const ACH_AUTH_VERSION = "2026-12-27-ach";
export const GLBA_WISP_VERSION = "2026-12-27-wisp";

export const DPA_TEXT = `${COUNSEL_REVIEW_NOTICE}

Data Processing Agreement
Blossom Payroll processes payroll, timekeeping, tax, and HR records solely to provide the service. Customer is the controller of employee personal data. Blossom processes that data on documented instructions, uses subprocessors only as needed to host, email, or (when enabled) run Check payroll, encrypts sensitive fields, and deletes or returns records after the retention window.`;

export const ACH_AUTH_TEXT = `${COUNSEL_REVIEW_NOTICE}

Payroll Processing & ACH Debit Authorization Agreement
Customer authorizes Blossom Payroll and its banking partners, including Check when connected, to originate ACH credits to employees and ACH debits from the designated employer account for payroll, taxes, and garnishments. Customer represents that it has employee authorizations on file and will fund payroll on the scheduled debit date.`;

export const GLBA_WISP_TEXT = `${COUNSEL_REVIEW_NOTICE}

FTC GLBA Safeguards Rule — Written Information Security Program disclosure
Blossom Payroll maintains administrative, technical, and physical safeguards for customer financial information: access control, encryption of bank and tax identifiers, audit logging, vendor oversight, incident response, and employee confidentiality. This disclosure describes the program; it is not a certification.`;
