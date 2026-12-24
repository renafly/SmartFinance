/** Postgres refuses to delete a row other rows still point to. */
const FOREIGN_KEY_VIOLATION = "23503";

/** Text for a failed account change. Supabase errors are plain objects, not Error instances. */
export function accountErrorMessage(error: unknown, t: (key: string) => string) {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (code === FOREIGN_KEY_VIOLATION) return t("accounts.inUseError");
  return typeof message === "string" && message ? message : t("unknownError");
}
