/** The shared demo account. ".invalid" can never receive mail, so nobody can take it over by email. */
export const DEMO_EMAIL = "demo@kintally.invalid";

export const AUTH_ACCESS_ALLOWLIST = [
  DEMO_EMAIL,
  "ines.salvado.dias@gmail.com",
  "renafly@gmail.com",
  "renatomigpereira@gmail.com",
] as const;

export function isDemoEmail(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === DEMO_EMAIL;
}

export function isAuthEmailAllowed(email: string | null | undefined): boolean {
  if (!email) return false;
  return AUTH_ACCESS_ALLOWLIST.includes(email.trim().toLowerCase() as (typeof AUTH_ACCESS_ALLOWLIST)[number]);
}
