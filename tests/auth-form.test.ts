import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  firstFieldErrorKey,
  firstFieldErrorMessage,
  passwordLengthHint,
  validateAuthForm,
  validateNewPasswordForm,
} from "../src/lib/auth-form";

const validSignup = {
  signup: true,
  companyName: "Blossom Cafe",
  industry: "restaurant",
  name: "Ada Owner",
  email: "ada@example.com",
  password: "correct-horse",
  termsAccepted: true,
};

describe("signup and signin client validation", () => {
  it("requires industry when a company name is filled, plus name, email, password, and Terms", () => {
    const errors = validateAuthForm({
      signup: true,
      companyName: "Blossom Cafe",
      industry: "",
      name: "",
      email: "",
      password: "",
      termsAccepted: false,
    });
    assert.equal(errors.industry, "Please choose your company's industry.");
    assert.equal(errors.name, "Please enter your name.");
    assert.equal(errors.email, "Please enter a valid email address.");
    assert.equal(errors.password, "Please enter a password.");
    assert.equal(errors.termsAccepted, "Please agree to the Terms of Service and Privacy Policy to continue.");
    assert.equal(firstFieldErrorKey(errors), "industry");
    assert.equal(firstFieldErrorMessage(errors), "Please choose your company's industry.");
  });

  it("rejects invalid emails and short signup passwords", () => {
    const errors = validateAuthForm({
      ...validSignup,
      email: "not-an-email",
      password: "short",
    });
    assert.equal(errors.email, "Please enter a valid email address.");
    assert.equal(errors.password, "Password must be at least 10 characters.");
  });

  it("lets a complete signup through and only requires email and password on sign-in", () => {
    assert.deepEqual(validateAuthForm(validSignup), {});
    assert.deepEqual(
      validateAuthForm({
        signup: false,
        companyName: "",
        industry: "",
        name: "",
        email: "ada@example.com",
        password: "short",
        termsAccepted: false,
      }),
      {},
    );
    const signinErrors = validateAuthForm({
      signup: false,
      companyName: "",
      industry: "",
      name: "",
      email: "ada@example.com",
      password: "",
      termsAccepted: false,
    });
    assert.equal(signinErrors.password, "Please enter a password.");
  });

  it("shows a live password length hint and validates reset or onboarding passwords", () => {
    assert.deepEqual(passwordLengthHint("abc"), { text: "3 / 10 characters minimum", ok: false });
    assert.deepEqual(passwordLengthHint("abcdefghij"), { text: "10 / 10 characters minimum", ok: true });
    assert.equal(validateNewPasswordForm({ password: "short" }).password, "Password must be at least 10 characters.");
    assert.equal(
      validateNewPasswordForm({ password: "correct-horse", requireTerms: true, termsAccepted: false }).termsAccepted,
      "Please agree to the Terms of Service and Privacy Policy to continue.",
    );
    assert.deepEqual(validateNewPasswordForm({ password: "correct-horse", requireTerms: true, termsAccepted: true }), {});
  });
});

describe("auth form error visibility", () => {
  it("keeps SignInScreen, reset-password, and onboarding account forms from silently blocking submit", () => {
    const signIn = readFileSync(new URL("../src/components/SignInScreen.tsx", import.meta.url), "utf8");
    const reset = readFileSync(new URL("../src/app/reset-password/page.tsx", import.meta.url), "utf8");
    const onboarding = readFileSync(new URL("../src/app/onboarding/[token]/page.tsx", import.meta.url), "utf8");

    for (const source of [signIn, reset, onboarding]) {
      assert.match(source, /noValidate/);
      assert.match(source, /role="alert"|AuthErrorAlert/);
      assert.match(source, /scrollIntoView\(\{\s*behavior: "smooth",\s*block: "center",?\s*\}\)/);
    }

    assert.match(signIn, /validateAuthForm/);
    assert.match(signIn, /fieldErrors/);
    assert.match(signIn, /text-xs font-medium text-red-600 mt-1|FieldError/);
    assert.match(signIn, /border-red-500 ring-1 ring-red-500|controlClass/);
    assert.match(signIn, /X \/ 10 characters minimum|passwordLengthHint/);
    assert.match(signIn, /Please agree to the Terms of Service and Privacy Policy to continue|validateAuthForm/);
    assert.doesNotMatch(signIn, /\{error \? <p className="mt-4 text-sm text-alert">\{error\}<\/p> : null\}/);

    const alertIndex = signIn.indexOf("<AuthErrorAlert");
    const submitIndex = signIn.indexOf('signup ? (saving ? "Setting up…" : employeePortal || !companyName.trim() ? "Create Employee Login" : "Add Company & Create Login")');
    assert.ok(alertIndex > 0 && submitIndex > alertIndex, "SignInScreen should render the red alert above the submit button");

    const resetAlert = reset.indexOf("<AuthErrorAlert");
    const resetSubmit = reset.indexOf("Save new password");
    assert.ok(resetAlert > 0 && resetSubmit > resetAlert, "Reset password should render the red alert above the submit button");

    const onboardingAlert = onboarding.indexOf("<AuthErrorAlert");
    const onboardingSubmit = onboarding.indexOf("Save password and continue");
    assert.ok(onboardingAlert > 0 && onboardingSubmit > onboardingAlert, "Onboarding should render the red alert above the password submit button");
  });
});
