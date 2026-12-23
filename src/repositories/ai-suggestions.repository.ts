import type { SupabaseClient } from "@supabase/supabase-js";

import type { RepoResult } from "@/repositories/base.repository";
import { supabase } from "@/shared/lib/supabase/client";
import type { Database } from "@/types/database.types";

/** Decisions on suggestions the transaction-intelligence function stored (origin = 'ai'). */
export class AiSuggestionsRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  /** Only a pending row can be decided; deciding it again changes nothing. */
  async decide(input: {
    source: "transaction" | "candidate";
    sourceId: string;
    kind: "category" | "description";
    status: "accepted" | "rejected";
    userId: string;
  }): Promise<RepoResult<null>> {
    const { error } = await this.client
      .from("transaction_suggestions")
      .update({ status: input.status, decided_by: input.userId, decided_at: new Date().toISOString() })
      .eq(input.source === "candidate" ? "candidate_id" : "transaction_id", input.sourceId)
      .eq("kind", input.kind)
      .eq("origin", "ai")
      .eq("status", "pending");
    return { data: null, error: error ?? null } as RepoResult<null>;
  }
}

export const aiSuggestionsRepository = new AiSuggestionsRepository(supabase);
