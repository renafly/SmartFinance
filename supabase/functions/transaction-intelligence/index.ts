import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import { z } from "npm:zod@4.4.3";
import {
  buildResponseSchema,
  buildUserPrompt,
  completionTokenLimit,
  frequentCategoryIds,
  type EnrichmentTask,
  isPrivateTransfer,
  normalizeForCache,
  numberCategories,
  PROMPT_VERSION,
  type PromptItem,
  readReply,
  type Suggestion,
  SYSTEM_PROMPT,
} from "../_shared/ai/enrichment.ts";
import { GroqProvider } from "../_shared/ai/groq.ts";
import { AiProviderError } from "../_shared/ai/provider.ts";
import { corsHeaders } from "../_shared/cors.ts";

const allowedMethods = "POST, OPTIONS";

const dayMs = 86400000;
const cacheTtlDays = 30;
// "Nothing to suggest" is remembered only briefly, so a weak answer gets another chance.
const emptyCacheTtlDays = 1;

function json(status: number, body: Record<string, unknown>, req: Request) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req, allowedMethods), "Content-Type": "application/json" },
  });
}

function positiveInt(value: string | undefined, fallback: number, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Apps from before prompt version 2 also send amount, date, account type and categories: ignored, never forwarded.
const taskSchema = z.enum(["category", "description"]);
const itemSchema = z.object({
  id: z.string().uuid(),
  candidateId: z.string().uuid().nullable().optional(),
  description: z.string().max(200),
  direction: z.enum(["income", "expense"]),
  tasks: z.array(taskSchema).max(2).optional(),
  ephemeral: z.boolean().optional(),
}).superRefine((item, context) => {
  if (item.candidateId && item.candidateId !== item.id) {
    context.addIssue({ code: "custom", message: "candidate id must match item id" });
  }
  if (item.candidateId && item.ephemeral) {
    context.addIssue({ code: "custom", message: "candidates cannot be ephemeral" });
  }
});

const bodySchema = z.object({
  householdId: z.string().uuid(),
  items: z.array(itemSchema).min(1).max(50),
  tasks: z.array(z.string()).max(5).optional(),
}).superRefine((body, context) => {
  if (new Set(body.items.map((item) => item.id)).size !== body.items.length) {
    context.addIssue({ code: "custom", message: "item ids must be unique" });
  }
});

const cachedItemSchema = z.array(z.object({
  kind: taskSchema,
  payload: z.record(z.string(), z.unknown()),
  confidence: z.enum(["high", "possible"]),
}));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req, allowedMethods) });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, req);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json(500, { error: "not_configured" }, req);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "unauthorized" }, req);
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json(401, { error: "unauthorized" }, req);
  const userId = userData.user.id;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(400, { error: "invalid_payload" }, req);
  const body = parsed.data;
  const admin = createClient(url, serviceKey);

  const { data: membership, error: membershipError } = await userClient.rpc("is_household_member", {
    p_household_id: body.householdId,
    p_user_id: userId,
  });
  if (membershipError) console.error("membership check failed", membershipError.message);
  if (!membership) return json(403, { error: "not_household_member" }, req);
  const { data: settings } = await admin
    .from("user_ai_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (!settings?.ai_enabled || !settings.consent_at) {
    return json(403, { error: "ai_disabled" }, req);
  }

  const transactionItems = body.items.filter((item) => !item.candidateId && !item.ephemeral);
  const candidateItems = body.items.filter((item) => item.candidateId);
  if (transactionItems.length > 0) {
    const { data: visibleTransactions, error } = await userClient
      .from("transactions")
      .select("id")
      .eq("household_id", body.householdId)
      .in("id", transactionItems.map((item) => item.id));
    if (error || visibleTransactions?.length !== transactionItems.length) {
      return json(403, { error: "transactions_not_visible" }, req);
    }
  }
  if (candidateItems.length > 0) {
    const { data: visibleCandidates, error } = await userClient
      .from("transaction_candidates")
      .select("id")
      .eq("household_id", body.householdId)
      .in("id", candidateItems.map((item) => item.candidateId!));
    if (error || visibleCandidates?.length !== candidateItems.length) {
      return json(403, { error: "candidates_not_visible" }, req);
    }
  }

  const { data: categoryRows, error: categoriesError } = await admin
    .from("categories")
    .select("id,name,type,parent_id")
    .eq("household_id", body.householdId)
    .eq("is_archived", false);
  if (categoriesError) return json(503, { error: "categories_unavailable" }, req);
  const categories = numberCategories(categoryRows ?? []);
  const categoryIds = new Set(categories.map((category) => category.id));

  const stored: Array<{
    transaction_id: string | null;
    candidate_id: string | null;
    kind: string;
    status: string;
    payload: Record<string, unknown>;
    confidence: string;
  }> = [];
  for (const [column, ids] of [
    ["transaction_id", transactionItems.map((item) => item.id)],
    ["candidate_id", candidateItems.map((item) => item.id)],
  ] as const) {
    if (ids.length === 0) continue;
    const { data, error } = await admin
      .from("transaction_suggestions")
      .select("transaction_id,candidate_id,kind,status,payload,confidence")
      .eq("household_id", body.householdId)
      .eq("origin", "ai")
      .in(column, ids);
    if (error) return json(503, { error: "suggestion_store_unavailable" }, req);
    stored.push(...(data ?? []));
  }

  // What is still worth asking. A rejected kind is never asked again; one already stored is returned
  // as it is, also when accepted: the app only asks while the transaction still lacks that value.
  const storedByItem = new Map<string, Suggestion[]>();
  const tasksByItem = new Map<string, EnrichmentTask[]>();
  for (const item of body.items) {
    const tasks = new Set<EnrichmentTask>();
    if (!isPrivateTransfer(item.description)) {
      for (const task of item.tasks ?? body.tasks ?? []) {
        if (task === "description" || (task === "category" && categories.length > 0)) tasks.add(task);
      }
    }
    const kept: Suggestion[] = [];
    for (const row of stored) {
      if ((row.candidate_id ?? row.transaction_id) !== item.id) continue;
      const kind = taskSchema.safeParse(row.kind).data;
      if (!kind || !tasks.has(kind)) continue;
      if (row.status === "rejected") {
        tasks.delete(kind);
      } else if (kind !== "category" || categoryIds.has(String(row.payload.category_id))) {
        tasks.delete(kind);
        kept.push({ kind, payload: row.payload, confidence: row.confidence === "high" ? "high" : "possible" });
      }
    }
    storedByItem.set(item.id, kept);
    tasksByItem.set(item.id, [...tasks].sort());
  }

  const model = Deno.env.get("AI_MODEL") ?? "openai/gpt-oss-120b";
  const categoriesHash = {
    income: await sha256(JSON.stringify(categories.filter((c) => c.type === "income").map((c) => [c.id, c.path]))),
    expense: await sha256(JSON.stringify(categories.filter((c) => c.type === "expense").map((c) => [c.id, c.path]))),
  };
  // Only what the model sees, so the same merchant on another day or amount is a cache hit.
  const openItems = body.items.filter((item) => tasksByItem.get(item.id)!.length > 0);
  const cacheKeys = new Map<string, string>();
  for (const item of openItems) {
    const tasks = tasksByItem.get(item.id)!;
    cacheKeys.set(item.id, await sha256(JSON.stringify({
      promptVersion: PROMPT_VERSION,
      model,
      description: normalizeForCache(item.description),
      direction: item.direction,
      tasks,
      categoriesHash: tasks.includes("category") ? categoriesHash[item.direction] : null,
    })));
  }

  const keyValues = [...new Set(cacheKeys.values())];
  const answersByKey = new Map<string, Suggestion[]>();
  if (keyValues.length > 0) {
    const { data } = await admin
      .from("transaction_intelligence_cache")
      .select("cache_key,response")
      .eq("household_id", body.householdId)
      .in("cache_key", keyValues)
      .gt("expires_at", new Date().toISOString());
    for (const row of data ?? []) {
      const cached = cachedItemSchema.safeParse(row.response);
      if (cached.success) answersByKey.set(row.cache_key, cached.data);
    }
  }

  // One prompt line per distinct key: repeated merchants are asked once.
  const promptItems: PromptItem[] = [];
  const keyByNumber = new Map<number, string>();
  const askedKeys = new Set<string>();
  for (const item of openItems) {
    const cacheKey = cacheKeys.get(item.id)!;
    if (answersByKey.has(cacheKey) || askedKeys.has(cacheKey)) continue;
    askedKeys.add(cacheKey);
    const n = promptItems.length + 1;
    keyByNumber.set(n, cacheKey);
    promptItems.push({ n, description: item.description, direction: item.direction, tasks: tasksByItem.get(item.id)! });
  }

  if (promptItems.length > 0) {
    const shared = settings.mode !== "byok";
    let apiKey: string | null = null;
    if (shared) {
      apiKey = Deno.env.get("GROQ_API_KEY") ?? null;
    } else {
      const { data: secret } = await admin.rpc("get_ai_vault_secret", { p_user_id: userId });
      apiKey = typeof secret === "string" ? secret : null;
      if (!apiKey) {
        await admin.from("user_ai_settings").update({ key_status: "invalid" }).eq("user_id", userId);
        return json(401, { error: "byok_invalid" }, req);
      }
    }
    if (!apiKey) return json(503, { error: "shared_key_missing" }, req);

    const { data: circuitOpen, error: circuitError } = await admin.rpc("ai_provider_circuit_open");
    if (circuitError) return json(503, { error: "provider_circuit_unavailable" }, req);
    if (circuitOpen) return json(503, { error: "provider_circuit_open" }, req);

    // Only a hint, so a failed read just leaves the marks out. Transfers are skipped: the app files those itself.
    // Not part of the cache key: a new habit should not discard every cached answer.
    let frequentIds = new Set<string>();
    if (promptItems.some((item) => item.tasks.includes("category"))) {
      const yearAgo = new Date(Date.now() - 365 * 86_400_000).toISOString();
      const { data: used } = await userClient
        .from("transactions")
        .select("category_id")
        .eq("household_id", body.householdId)
        .is("transfer_group_id", null)
        .not("category_id", "is", null)
        .gte("transaction_date", yearAgo)
        .order("transaction_date", { ascending: false })
        .limit(1000);
      frequentIds = frequentCategoryIds(used ?? []);
    }
    const user = buildUserPrompt(promptItems, categories, frequentIds);
    const maxCompletionTokens = completionTokenLimit(
      promptItems.length,
      positiveInt(Deno.env.get("AI_MAX_COMPLETION_TOKENS"), 4096, 8192),
    );
    const today = new Date().toISOString().slice(0, 10);
    const reservedTokens =
      Math.ceil(new TextEncoder().encode(SYSTEM_PROMPT + user).length / 3) + maxCompletionTokens;
    if (shared) {
      const { data: allowed, error } = await admin.rpc("reserve_ai_usage", {
        p_user_id: userId,
        p_day: today,
        p_max_requests: positiveInt(Deno.env.get("AI_SHARED_DAILY_REQUESTS"), 100, 100000),
        p_max_tokens: positiveInt(Deno.env.get("AI_SHARED_DAILY_TOKENS"), 200000, 100000000),
        p_reserved_tokens: reservedTokens,
      });
      if (error) return json(503, { error: "quota_unavailable" }, req);
      if (!allowed) return json(429, { error: "daily_quota" }, req);
    }
    const recordUsage = async (inputTokens: number, outputTokens: number) => {
      if (!shared) return;
      await admin.rpc("record_ai_usage", {
        p_user_id: userId,
        p_day: today,
        p_reserved_tokens: reservedTokens,
        p_input_tokens: inputTokens,
        p_output_tokens: outputTokens,
      });
    };
    const recordOutcome = async (success: boolean) => {
      await admin.rpc("record_ai_provider_outcome", {
        p_success: success,
        p_retryable_failure: !success,
        p_failure_threshold: positiveInt(Deno.env.get("AI_CIRCUIT_FAILURE_THRESHOLD"), 5, 100),
        p_cooldown_seconds: positiveInt(Deno.env.get("AI_CIRCUIT_COOLDOWN_SECONDS"), 60, 3600),
      });
    };
    // Counts and codes only: never descriptions, category names or ids.
    const startedAt = Date.now();
    const logContext = () => ({ fn: "transaction-intelligence", model, items: promptItems.length, ms: Date.now() - startedAt });

    let result;
    try {
      result = await new GroqProvider(apiKey).complete({
        model,
        system: SYSTEM_PROMPT,
        user,
        schema: buildResponseSchema(new Set(promptItems.flatMap((item) => item.tasks))),
        maxCompletionTokens,
      });
    } catch (error) {
      await recordUsage(0, 0);
      const failure = error instanceof AiProviderError ? error : new AiProviderError(500);
      console.error(JSON.stringify({ ...logContext(), status: failure.status, code: failure.code }));
      if (failure.status === 401 && !shared) {
        await admin.from("user_ai_settings").update({ key_status: "invalid" }).eq("user_id", userId);
        return json(401, { error: "byok_invalid" }, req);
      }
      // Reaching a rate limit is not an outage, so it does not open the circuit for everyone.
      if (failure.status === 429) {
        return json(429, { error: "provider_rate_limited", retry_after: failure.retryAfterSeconds ?? 15 }, req);
      }
      if (failure.status >= 500) {
        await recordOutcome(false);
        return json(502, { error: "provider_unavailable" }, req);
      }
      return json(422, { error: "invalid_provider_response" }, req);
    }

    await recordUsage(result.usage.inputTokens, result.usage.outputTokens);
    await recordOutcome(true);
    const answers = readReply(result.json, promptItems, categories);
    const log = { ...logContext(), ...result.usage, answered: answers?.size ?? 0 };
    if (!answers) {
      console.error(JSON.stringify({ ...log, code: "invalid_provider_response" }));
      return json(422, { error: "invalid_provider_response" }, req);
    }
    console.log(JSON.stringify(log));

    // Items the model skipped are not in `answers`, so they are not cached and can be asked again.
    const cacheRows = [...answers].map(([n, response]) => ({
      household_id: body.householdId,
      cache_key: keyByNumber.get(n)!,
      response,
      model,
      prompt_version: PROMPT_VERSION,
      expires_at: new Date(Date.now() + (response.length > 0 ? cacheTtlDays : emptyCacheTtlDays) * dayMs).toISOString(),
    }));
    for (const row of cacheRows) answersByKey.set(row.cache_key, row.response);
    if (cacheRows.length > 0) {
      const { error } = await admin.from("transaction_intelligence_cache").upsert(cacheRows, {
        onConflict: "household_id,cache_key",
      });
      if (error) console.error("suggestion cache write failed", error.message);
    }
  }

  const rows = openItems.filter((item) => !item.ephemeral).flatMap((item) =>
    (answersByKey.get(cacheKeys.get(item.id)!) ?? []).map((suggestion) => ({
      household_id: body.householdId,
      transaction_id: item.candidateId ? null : item.id,
      candidate_id: item.candidateId ?? null,
      kind: suggestion.kind,
      suggestion_key: `${suggestion.kind}:${item.id}`,
      payload: suggestion.payload,
      confidence: suggestion.confidence,
      origin: "ai",
      model,
      prompt_version: PROMPT_VERSION,
      created_by: userId,
    }))
  );
  // The RPC takes at most 50 rows, and an item can have two.
  for (let offset = 0; offset < rows.length; offset += 50) {
    const { error } = await admin.rpc("store_ai_transaction_suggestions", { p_rows: rows.slice(offset, offset + 50) });
    if (error) return json(503, { error: "suggestion_store_unavailable" }, req);
  }

  return json(200, {
    suggestions: body.items.flatMap((item) => {
      const cacheKey = cacheKeys.get(item.id);
      return [...storedByItem.get(item.id)!, ...((cacheKey && answersByKey.get(cacheKey)) || [])].map((suggestion) => ({
        transaction_id: item.id,
        candidate_id: item.candidateId ?? null,
        ...suggestion,
      }));
    }),
  }, req);
});
