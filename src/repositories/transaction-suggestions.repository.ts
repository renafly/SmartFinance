import type { SupabaseClient } from "@supabase/supabase-js";

import type { RepoResult } from "@/repositories/base.repository";
import { supabase } from "@/shared/lib/supabase/client";
import type { Database } from "@/types/database.types";

type Client = SupabaseClient<Database>;
// transaction_suggestions is not in the generated Database types yet (see *_transaction_suggestions.sql).
const table = (client: Client, name: string) =>
  (client as unknown as { from: (tableName: string) => any }).from(name);

export type SuggestionKind = "replenishment" | "category" | "merchant" | "description" | "transfer_pair" | "type";

export type SuggestionDecision = {
  transactionId: string;
  key: string;
  status: "pending" | "accepted" | "rejected" | "superseded";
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

  /** Records the user's decision on a suggestion; deciding the same suggestion again updates it. */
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
    const { error } = await table(this.client, "transaction_suggestions").upsert(
      {
        household_id: input.householdId,
        transaction_id: input.transactionId,
        kind: input.kind,
        suggestion_key: input.key,
        payload: input.payload,
        confidence: input.confidence,
        origin: input.origin,
        status: input.status,
        decided_by: input.userId,
        decided_at: new Date().toISOString(),
      },
      { onConflict: "transaction_id,kind,suggestion_key" },
    );
    return error ? { data: null, error } : { data: null, error: null };
  }
}

export const transactionSuggestionsRepository = new TransactionSuggestionsRepository(supabase);
