import { passwordAccountForSub } from "./accounts";
import { isSuperAdminEmail } from "./super-admin-emails";
import { twoFactorState } from "./two-factor";
import type { AppRole } from "./access";

export function mfaRequiredForRole(role: AppRole, email: string, emailVerified: boolean): boolean {
  if (process.env.NODE_ENV !== "production" && process.env.MFA_REQUIRED !== "1") return false;
  if (isSuperAdminEmail(email, emailVerified)) return true;
  return role === "admin" || role === "specialist";
}

export async function viewerHasMfa(sub: string): Promise<boolean> {
  if (!sub.startsWith("password:")) return false;
  const account = await passwordAccountForSub(sub);
  if (!account) return false;
  const state = await twoFactorState(account.id);
  return state.totpEnabled || state.emailEnabled;
}

export async function mfaEnrollmentRequired(input: {
  sub: string;
  role: AppRole;
  email: string;
  emailVerified: boolean;
}): Promise<boolean> {
  if (!mfaRequiredForRole(input.role, input.email, input.emailVerified)) return false;
  return !(await viewerHasMfa(input.sub));
}
