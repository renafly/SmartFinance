export const AUTH_ACCESS_ALLOWLIST = [
  "ines.salvado.dias@gmail.com",
  "renafly@gmail.com",
  "renatomigpereira@gmail.com",
] as const;

export function isAuthEmailAllowed(email: string | null | undefined): boolean {
  if (!email) return false;
  return AUTH_ACCESS_ALLOWLIST.includes(email.trim().toLowerCase() as (typeof AUTH_ACCESS_ALLOWLIST)[number]);
}
