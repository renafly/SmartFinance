const baseHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Max-Age": "86400",
};

function normalizeOrigin(value: string | null | undefined) {
  const candidate = value?.trim();
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) return null;
    return { origin: url.origin, loopback };
  } catch {
    return null;
  }
}

// Allows configured app origins (ALLOWED_APP_ORIGINS, SITE_URL) and loopback dev origins.
export function corsHeaders(req: Request, methods: string): Record<string, string> {
  const headers: Record<string, string> = { ...baseHeaders, "Access-Control-Allow-Methods": methods, Vary: "Origin" };
  const requested = normalizeOrigin(req.headers.get("Origin"));
  if (!requested) return headers;

  const allowed = new Set<string>();
  for (const value of [...(Deno.env.get("ALLOWED_APP_ORIGINS")?.split(",") ?? []), Deno.env.get("SITE_URL")]) {
    const normalized = normalizeOrigin(value);
    if (normalized) allowed.add(normalized.origin);
  }
  if (requested.loopback || allowed.has(requested.origin)) {
    headers["Access-Control-Allow-Origin"] = requested.origin;
  }
  return headers;
}
