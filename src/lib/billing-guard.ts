import { employeeCount, readCompanyBilling, stripeCheckoutReady } from "./billing";
import { planByTier } from "./plans";
import { HttpError } from "./validate";

export async function assertBillingAllowsStaff(companyId: number): Promise<void> {
  if (!stripeCheckoutReady()) return;
  const billing = await readCompanyBilling(companyId);
  const status = (billing.subscriptionStatus ?? "").toLowerCase();
  if (status !== "active" && status !== "trialing") {
    throw new HttpError(402, "Choose an active Blossom Payroll plan on the Billing page before adding staff or running payroll.");
  }
  const plan = billing.planTier ? planByTier(billing.planTier) : planByTier("starter");
  if (plan?.employeeLimit != null) {
    const count = await employeeCount(companyId);
    if (count >= plan.employeeLimit) {
      throw new HttpError(402, `${plan.name} includes up to ${plan.employeeLimit} employees. Upgrade on the Billing page to add more staff.`);
    }
  }
}

export async function assertBillingAllowsPayroll(companyId: number): Promise<void> {
  if (!stripeCheckoutReady()) return;
  const billing = await readCompanyBilling(companyId);
  const status = (billing.subscriptionStatus ?? "").toLowerCase();
  if (status !== "active" && status !== "trialing") {
    throw new HttpError(402, "Choose an active Blossom Payroll plan on the Billing page before running payroll.");
  }
}
