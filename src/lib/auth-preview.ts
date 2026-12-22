/** Preview reset links and codes are for unit tests only. Never send them to a browser in production. */
export function allowAuthPreviewFallback(): boolean {
  return process.env.NODE_ENV === "test";
}

export const AUTH_EMAIL_UNAVAILABLE =
  "We couldn't send the email right now. Please try again or call 432-994-5563.";
