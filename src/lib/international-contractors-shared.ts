export const SUPPORTED_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "MXN", "AUD"] as const;
export type PayoutCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const W8_FORM_TYPES = ["W-8BEN", "W-8BEN-E"] as const;
export type W8FormType = (typeof W8_FORM_TYPES)[number];

/** Illustrative reference FX rates to USD (overrideable per invoice for exact bank/treasury rate). */
export const DEFAULT_FX_TO_USD: Record<PayoutCurrency, number> = {
  USD: 1.0,
  EUR: 1.08,
  GBP: 1.27,
  CAD: 0.73,
  MXN: 0.058,
  AUD: 0.65,
};

export type InternationalContractorRecord = {
  id: number;
  companyId: number;
  fullName: string;
  entityName: string;
  email: string;
  countryCode: string;
  taxResidencyCountry: string;
  formType: W8FormType;
  foreignTinMasked: string;
  treatyCountry: string;
  treatyArticle: string;
  withholdingRate: number;
  payoutCurrency: PayoutCurrency;
  swiftBicMasked: string;
  ibanOrAccountMasked: string;
  w8SignedBy: string;
  w8SignedAt: string | null;
  w8ExpiresOn: string | null;
  status: "active" | "inactive";
};

export type InternationalInvoiceRecord = {
  id: number;
  companyId: number;
  contractorId: number;
  contractorName: string;
  invoiceNumber: string;
  description: string;
  servicePeriodStart: string | null;
  servicePeriodEnd: string | null;
  currency: PayoutCurrency;
  amountForeign: number;
  fxRateToUsd: number;
  amountUsd: number;
  status: "submitted" | "approved" | "paid" | "rejected";
  submittedAt: string;
  approvedBy: string;
  approvedAt: string | null;
  paidAt: string | null;
};
