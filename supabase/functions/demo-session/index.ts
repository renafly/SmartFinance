import { createClient, type Session } from "npm:@supabase/supabase-js@2.108.2";
import { corsHeaders } from "../_shared/cors.ts";

// Signs a visitor in to the shared demo account (see 20261226100000_demo_account.sql).
// There is no password: the server creates a sign-in link for the demo address
// and uses it itself, so no secret reaches the app and no mail is sent.
const DEMO_EMAIL = "demo@kintally.invalid";
const DEMO_HOUSEHOLD_ID = "de300000-0000-4000-8000-000000000001";
const allowedMethods = "POST, OPTIONS";
const MAX_ATTEMPTS = 5;

function json(status: number, body: Record<string, unknown>, req: Request) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req, allowedMethods), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req, allowedMethods) });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, req);

  const unavailable = (step: string, code: string | undefined) => {
    console.error("demo-session failed", { step, code: code ?? "unknown" });
    return json(503, { error: "demo_unavailable" }, req);
  };

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return unavailable("config", "not_configured");

  const auth = { persistSession: false, autoRefreshToken: false };
  const admin = createClient(url, serviceKey, { auth });

  const { error: createError } = await admin.auth.admin.createUser({ email: DEMO_EMAIL, email_confirm: true });
  if (createError && createError.code !== "email_exists") return unavailable("create_user", createError.code);

  // Each new link cancels the previous one, so visitors arriving together have to retry.
  let session: Session | null = null;
  let visitor = createClient(url, anonKey, { auth });
  let lastCode: string | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS && !session; attempt++) {
    if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 200));
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: DEMO_EMAIL });
    if (linkError) return unavailable("create_link", linkError.code);
    visitor = createClient(url, anonKey, { auth });
    const { data, error } = await visitor.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "email" });
    if (error && error.code !== "otp_expired") return unavailable("sign_in", error.code);
    lastCode = error?.code;
    session = data.session;
  }
  if (!session) return unavailable("sign_in", lastCode);

  // First use ever, or a visitor deleted the household.
  const { data: household, error: householdError } = await visitor
    .from("households").select("id").eq("id", DEMO_HOUSEHOLD_ID).is("deleted_at", null).maybeSingle();
  if (householdError) return unavailable("read_household", householdError.code);
  if (!household) {
    const { error: resetError } = await visitor.rpc("reset_demo_account");
    if (resetError) return unavailable("reset", resetError.code);
  }

  return json(200, { access_token: session.access_token, refresh_token: session.refresh_token }, req);
});
