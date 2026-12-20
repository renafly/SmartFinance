import type { SupabaseClient } from "@supabase/supabase-js";

import type { RepoResult } from "@/repositories/base.repository";
import { supabase } from "@/shared/lib/supabase/client";
import type { Database } from "@/types/database.types";

type Client = SupabaseClient<Database>;
// pair_as_transfer / unpair_transfer are not in the generated Database types yet (see *_transfer_pairing.sql).
const rpc = (client: Client, name: string, args: Record<string, unknown>) =>
  (client as unknown as { rpc: (fn: string, params: Record<string, unknown>) => any }).rpc(name, args);

export type PairCounterpart = {
  id: string;
  accountId: string;
  title: string;
  transactionDate: string;
  categoryId: string | null;
};

/** Turning plain rows already in Activity into transfer legs, and back (plan §7.2). */
export class TransferPairingRepository {
  constructor(private readonly client: Client) {}

  /** Opposite plain rows of the same amount on the household's other accounts, within ±7 days. */
  async listCounterparts(input: {
    householdId: string;
    accountId: string;
    type: "income" | "expense";
    amount: number;
    date: string;
  }): Promise<RepoResult<PairCounterpart[]>> {
    const shift = (days: number) => {
      const value = new Date(`${input.date.slice(0, 10)}T00:00:00Z`);
      value.setUTCDate(value.getUTCDate() + days);
      return value.toISOString().slice(0, 10);
    };
    const { data, error } = await this.client
      .from("transactions")
      .select("id, account_id, title, transaction_date, category_id")
      .eq("household_id", input.householdId)
      .neq("account_id", input.accountId)
      .eq("type", input.type === "income" ? "expense" : "income")
      .eq("amount", input.amount)
      .is("transfer_group_id", null)
      .eq("is_split", false)
      .is("reimbursement_id", null)
      .gte("transaction_date", shift(-7))
      .lt("transaction_date", shift(8))
      .order("transaction_date", { ascending: false })
      .limit(20);
    if (error) return { data: null, error };
    return {
      data: (data ?? []).map((row) => ({
        id: row.id,
        accountId: row.account_id,
        title: row.title,
        transactionDate: row.transaction_date,
        categoryId: row.category_id,
      })),
      error: null,
    };
  }

  /** Returns the new transfer group id. Exactly one of counterpartId / counterpartAccountId. */
  async pair(input: { transactionId: string; counterpartId?: string | null; counterpartAccountId?: string | null }): Promise<RepoResult<string>> {
    const { data, error } = await rpc(this.client, "pair_as_transfer", {
      p_transaction_id: input.transactionId,
      p_counterpart_id: input.counterpartId ?? null,
      p_counterpart_account_id: input.counterpartAccountId ?? null,
    });
    return error ? { data: null, error } : { data: data as string, error: null };
  }

  /**
   * Undo of a pairing: both legs become plain rows again with their previous categories;
   * a leg the pairing created (createdLegId) is deleted.
   */
  async undoPair(input: {
    transferGroupId: string;
    categories: { id: string; categoryId: string | null }[];
    createdLegId?: string | null;
  }): Promise<RepoResult<null>> {
    const unpaired = await rpc(this.client, "unpair_transfer", { p_transfer_group_id: input.transferGroupId });
    if (unpaired.error) return { data: null, error: unpaired.error };
    if (input.createdLegId) {
      const { error } = await this.client.from("transactions").delete().eq("id", input.createdLegId);
      if (error) return { data: null, error };
    }
    for (const row of input.categories) {
      if (!row.categoryId) continue;
      const { error } = await this.client.from("transactions").update({ category_id: row.categoryId }).eq("id", row.id);
      if (error) return { data: null, error };
    }
    return { data: null, error: null };
  }

  async listLegIds(transferGroupId: string): Promise<RepoResult<string[]>> {
    const { data, error } = await this.client.from("transactions").select("id").eq("transfer_group_id", transferGroupId);
    if (error) return { data: null, error };
    return { data: (data ?? []).map((row) => row.id), error: null };
  }
}

export const transferPairingRepository = new TransferPairingRepository(supabase);
