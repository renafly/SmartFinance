import { createClient } from "npm:@supabase/supabase-js@2.108.2";

const corsHeaders = {
  "Access-Control-Allow-Methods": "POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(status: number, body: Record<string, unknown>, req: Request) {
  const origin = req.headers.get("Origin");
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!["POST", "DELETE"].includes(req.method)) return json(405, { error: "method_not_allowed" }, req);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json(500, { error: "not_configured" }, req);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "unauthorized" }, req);
  const anon = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userError } = await anon.auth.getUser();
  if (userError || !userData.user) return json(401, { error: "unauthorized" }, req);
  const userId = userData.user.id;
  const admin = createClient(url, serviceKey);

  const body = await req.json().catch(() => null);
  if (body?.action === "delete") {
    await admin.rpc("delete_ai_vault_secret", { p_user_id: userId });
    await admin.from("user_ai_settings").upsert({
      user_id: userId,
      mode: "shared",
      key_last4: null,
      key_status: "revoked",
      ai_enabled: false,
      updated_at: new Date().toISOString(),
    });
    return json(200, { ok: true }, req);
  }

  const key = typeof body?.key === "string" ? body.key.trim() : "";
  if (!/^gsk_[A-Za-z0-9_-]{8,}$/.test(key)) return json(400, { error: "invalid_key" }, req);

  const validation = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (validation.status === 401) return json(401, { error: "byok_invalid" }, req);
  if (!validation.ok) return json(502, { error: "provider_unavailable" }, req);

  const { error: secretError } = await admin.rpc("set_ai_vault_secret", {
    p_key: key,
    p_user_id: userId,
  });
  if (secretError) return json(500, { error: "secret_storage_failed" }, req);

  await admin.from("user_ai_settings").upsert({
    user_id: userId,
    mode: "byok",
    key_last4: key.slice(-4),
    key_status: "valid",
    updated_at: new Date().toISOString(),
  });

  return json(200, { ok: true, key_last4: key.slice(-4) }, req);
});
