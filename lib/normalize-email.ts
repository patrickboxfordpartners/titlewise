/** Emails are matched case-insensitively and without surrounding spaces. */
export function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : ""
}
