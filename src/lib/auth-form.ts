export const AUTH_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AUTH_FIELD_ORDER = ["industry", "name", "email", "password", "termsAccepted"] as const;

export type AuthFormInput = {
  signup: boolean;
  companyName: string;
  industry: string;
  name: string;
  email: string;
  password: string;
  termsAccepted: boolean;
};

export function validateAuthForm(input: AuthFormInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.signup && input.companyName.trim() && !input.industry) {
    errors.industry = "Please choose your company's industry.";
  }
  if (input.signup && !input.name.trim()) {
    errors.name = "Please enter your name.";
  }
  if (!input.email.trim() || !AUTH_EMAIL_PATTERN.test(input.email.trim())) {
    errors.email = "Please enter a valid email address.";
  }
  if (!input.password) {
    errors.password = "Please enter a password.";
  } else if (input.signup && input.password.length < 10) {
    errors.password = "Password must be at least 10 characters.";
  }
  if (input.signup && !input.termsAccepted) {
    errors.termsAccepted = "Please agree to the Terms of Service and Privacy Policy to continue.";
  }
  return errors;
}

export function validateNewPasswordForm(input: {
  password: string;
  termsAccepted?: boolean;
  requireTerms?: boolean;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.password) {
    errors.password = "Please enter a password.";
  } else if (input.password.length < 10) {
    errors.password = "Password must be at least 10 characters.";
  }
  if (input.requireTerms && !input.termsAccepted) {
    errors.termsAccepted = "Please agree to the Terms of Service and Privacy Policy to continue.";
  }
  return errors;
}

export function firstFieldErrorKey(
  errors: Record<string, string>,
  order: readonly string[] = AUTH_FIELD_ORDER,
): string | null {
  for (const key of order) {
    if (errors[key]) return key;
  }
  return Object.keys(errors)[0] ?? null;
}

export function firstFieldErrorMessage(
  errors: Record<string, string>,
  order: readonly string[] = AUTH_FIELD_ORDER,
): string {
  const key = firstFieldErrorKey(errors, order);
  return key ? errors[key] ?? "" : "";
}

export function passwordLengthHint(password: string): { text: string; ok: boolean } {
  return {
    text: `${password.length} / 10 characters minimum`,
    ok: password.length >= 10,
  };
}
