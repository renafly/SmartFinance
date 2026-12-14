// Turns an uploaded PDF into positioned text items. Bank-agnostic on purpose:
// parsing a statement happens on the client (src/features/transaction-import/statements).
// The file is only held in memory for this request and is never stored or logged.
import { getDocumentProxy } from "npm:unpdf@3.1.0";
import { createClient } from "npm:@supabase/supabase-js@2.108.2";

const MAX_BYTES = 10 * 1024 * 1024;

type PdfTextItem = { page: number; x: number; y: number; w: number; str: string };

const baseCorsHeaders = {
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Max-Age": "86400",
};

function normalizeHttpOrigin(value: string | null | undefined) {
  const candidate = value?.trim();
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    const isLocalhost = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalhost)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = normalizeHttpOrigin(req.headers.get("Origin"));
  const allowed = new Set<string>();
  for (const value of Deno.env.get("ALLOWED_APP_ORIGINS")?.split(",") ?? []) {
    const normalized = normalizeHttpOrigin(value);
    if (normalized) allowed.add(normalized);
  }
  const site = normalizeHttpOrigin(Deno.env.get("SITE_URL"));
  if (site) allowed.add(site);
  if (origin && allowed.has(origin)) return { ...baseCorsHeaders, "Access-Control-Allow-Origin": origin, Vary: "Origin" };
  return baseCorsHeaders;
}

function json(status: number, body: Record<string, unknown>, cors: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

/** Reads the body with a hard cap; returns null as soon as it grows past MAX_BYTES. */
async function readBounded(body: ReadableStream<Uint8Array>): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function extractItems(bytes: Uint8Array): Promise<{ pageCount: number; items: PdfTextItem[] }> {
  const pdf = await getDocumentProxy(bytes);
  const items: PdfTextItem[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const height = page.getViewport({ scale: 1 }).height;
    const content = await page.getTextContent();
    for (const item of content.items) {
      if (!("str" in item) || item.str.trim() === "") continue;
      items.push({
        page: pageNumber,
        x: Math.round(item.transform[4] * 10) / 10,
        y: Math.round((height - item.transform[5]) * 10) / 10,
        w: Math.round(item.width * 10) / 10,
        str: item.str,
      });
    }
  }
  return { pageCount: pdf.numPages, items };
}

Deno.serve(async (req) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, cors);

  // verify_jwt is off (config.toml) so CORS preflights reach this function; authenticate here instead.
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !supabaseAnonKey) return json(500, { error: "not_configured" }, cors);
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "unauthorized" }, cors);
  const { data: userData, error: userError } = await createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  }).auth.getUser();
  if (userError || !userData.user) return json(401, { error: "unauthorized" }, cors);

  const contentType = req.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/pdf") return json(400, { error: "unsupported_media_type" }, cors);

  const declared = Number(req.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) return json(413, { error: "file_too_large" }, cors);
  if (!req.body) return json(400, { error: "empty_body" }, cors);

  const bytes = await readBounded(req.body);
  if (!bytes) return json(413, { error: "file_too_large" }, cors);
  if (bytes.byteLength === 0) return json(400, { error: "empty_body" }, cors);

  try {
    return json(200, await extractItems(bytes), cors);
  } catch {
    return json(422, { error: "pdf_unreadable" }, cors);
  }
});
