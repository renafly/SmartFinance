import type { SupabaseClient } from "@supabase/supabase-js";

import type { RepoResult } from "@/repositories/base.repository";
import { supabase } from "@/shared/lib/supabase/client";
import type { Database } from "@/types/database.types";

type Client = SupabaseClient<Database>;
// transaction_suggestions is not in the generated Database types yet (see *_transaction_suggestions.sql).
const table = (client: Client, name: string) =>
  (client as unknown as { from: (tableName: string) => any }).from(name);

export type SuggestionKind = "replenishment" | "routing" | "category" | "merchant" | "description" | "transfer_pair" | "type";

export type SuggestionDecision = {
  transactionId: string;
  key: string;
  status: "pending" | "accepted" | "rejected" | "superseded";
};

export type PendingRoutingSuggestion = {
  transactionId: string;
  key: string;
  payload: Record<string, unknown>;
  confidence: "high" | "possible" | "unrelated";
};

/** Suggestions made about transactions and what the user decided (plan §4.3). */
export class TransactionSuggestionsRepository {
  constructor(private readonly client: Client) {}

  async listDecisions(transactionIds: string[], kind: SuggestionKind): Promise<RepoResult<SuggestionDecision[]>> {
    if (transactionIds.length === 0) return { data: [], error: null };
    const { data, error } = await table(this.client, "transaction_suggestions")
      .select("transaction_id, suggestion_key, status")
      .eq("kind", kind)
      .in("transaction_id", transactionIds);
    if (error) return { data: null, error };
    return {
      data: ((data ?? []) as any[]).map((row) => ({ transactionId: row.transaction_id, key: row.suggestion_key, status: row.status })),
      error: null,
    };
  }

  async listPendingRoutingSuggestions(householdId: string): Promise<RepoResult<PendingRoutingSuggestion[]>> {
    const { data, error } = await table(this.client, "transaction_suggestions")
      .select("transaction_id, suggestion_key, payload, confidence")
      .eq("household_id", householdId)
      .eq("kind", "routing")
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    if (error) return { data: null, error };
    return {
      data: ((data ?? []) as any[]).flatMap((row) =>
        row.transaction_id && row.payload && typeof row.payload === "object"
          ? [{
              transactionId: row.transaction_id,
              key: row.suggestion_key,
              payload: row.payload as Record<string, unknown>,
              confidence: row.confidence,
            }]
          : [],
      ),
      error: null,
    };
  }

  /**
   * Records the user's decision on a suggestion. The database only accepts new rows as pending and
   * lets a member decide a pending row once, so the row is created (if missing) and then decided.
   */
  async recordDecision(input: {
    householdId: string;
    transactionId: string;
    kind: SuggestionKind;
    key: string;
    payload: Record<string, unknown>;
    confidence: "high" | "possible" | "unrelated";
    origin: "rule" | "history" | "deterministic" | "ai";
    status: "accepted" | "rejected";
    userId: string;
  }): Promise<RepoResult<null>> {
    const created = await table(this.client, "transaction_suggestions").upsert(
      {
        household_id: input.householdId,
        transaction_id: input.transactionId,
        kind: input.kind,
        suggestion_key: input.key,
        payload: input.payload,
        confidence: input.confidence,
        origin: input.origin,
      },
      { onConflict: "transaction_id,kind,suggestion_key", ignoreDuplicates: true },
    );
    if (created.error) return { data: null, error: created.error };

    const { data, error } = await table(this.client, "transaction_suggestions")
      .update({ status: input.status, decided_by: input.userId, decided_at: new Date().toISOString() })
      .eq("transaction_id", input.transactionId)
      .eq("kind", input.kind)
      .eq("suggestion_key", input.key)
      .eq("status", "pending")
      .select("id");
    if (error) return { data: null, error };
    // An update that matches no row is not an error for the database, but nothing was saved.
    if (!data?.length) return { data: null, error: new Error("Suggestion was already decided.") };
    return { data: null, error: null };
  }
}

export const transactionSuggestionsRepository = new TransactionSuggestionsRepository(supabase);
