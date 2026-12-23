import {
  BaseRepository,
  type RepoResult,
} from "@/repositories/base.repository";
import { supabase } from "@/shared/lib/supabase/client";
import type { Database } from "@/types/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

export type TransactionReimbursement =
  Database["public"]["Tables"]["transaction_reimbursements"]["Row"];
export type TransactionEffectiveAmount =
  Database["public"]["Views"]["transaction_effective_amounts"]["Row"];

/**
 * Third-party repayments toward one expense transaction (1:N), plus the
 * read-only `transaction_effective_amounts` view (original amount minus
 * reimbursements, can go negative). See
 * docs/recurring-end-conditions-reimbursements-bug-fab-plan.md §2 and
 * supabase/migrations/20260901000400_transaction_reimbursements.sql.
 *
 * Unlike transaction_allocations (which replaces the whole set through an
 * RPC that has to keep a sum invariant), reimbursement rows are
 * independent of one another -- there's no "must sum to X" constraint to
 * enforce atomically -- so plain RLS-scoped CRUD is enough here.
 */
export class TransactionReimbursementsRepository extends BaseRepository<"transaction_reimbursements"> {
  constructor(client: SupabaseClient<Database>) {
    super(client, "transaction_reimbursements");
  }

  async listForTransaction(
    transactionId: string,
  ): Promise<RepoResult<TransactionReimbursement[]>> {
    const { data, error } = await this.client
      .from("transaction_reimbursements")
      .select("*")
      .eq("transaction_id", transactionId)
      .order("created_at", { ascending: true });

    if (error) return { data: null, error };
    return { data: data ?? [], error: null };
  }

  /** Every reimbursement row in a household (only the fields needed to net
   * expenses) -- used by Wage Flow to show expenses net of what other people
   * paid back. Small table; one request. */
  async listForHousehold(
    householdId: string,
  ): Promise<RepoResult<Pick<TransactionReimbursement, "transaction_id" | "amount" | "account_id" | "source_type">[]>> {
    const { data, error } = await this.client
      .from("transaction_reimbursements")
      .select("transaction_id, amount, account_id, source_type")
      .eq("household_id", householdId);

    if (error) return { data: null, error };
    return { data: data ?? [], error: null };
  }

  /**
   * Bulk effective-amounts lookup for a household, so a transactions list
   * can decorate every row (original amount struck through, effective
   * amount, over-reimbursed badge) without one request per row. Only rows
   * that actually have a reimbursement are useful to the caller, so
   * amount-unaffected rows (reimbursed_total = 0) are filtered out
   * server-side.
   */
  async listEffectiveAmountsForHousehold(
    householdId: string,
  ): Promise<RepoResult<TransactionEffectiveAmount[]>> {
    // the API returns at most 1,000 rows per request (max_rows)
    const pageSize = 1000;
    const rows: TransactionEffectiveAmount[] = [];

    for (let from = 0; ; from += pageSize) {
      const { data, error } = await this.client
        .from("transaction_effective_amounts")
        .select("*")
        .eq("household_id", householdId)
        .neq("reimbursed_total", 0)
        .order("transaction_id")
        .range(from, from + pageSize - 1);

      if (error) return { data: null, error };
      rows.push(...(data ?? []));
      if ((data ?? []).length < pageSize) return { data: rows, error: null };
    }
  }

  /**
   * For an income transaction that was generated from a reimbursement
   * (transactions.reimbursement_id, see
   * 20260929000000_reimbursement_income_transactions.sql): the
   * reimbursement and the title of the expense it repaid. Null for any
   * other transaction.
   */
  async findIncomeLink(
    transactionId: string,
  ): Promise<RepoResult<{ reimbursement: TransactionReimbursement; expenseTitle: string | null } | null>> {
    const { data: tx, error: txError } = await this.client
      .from("transactions")
      .select("reimbursement_id")
      .eq("id", transactionId)
      .maybeSingle();
    if (txError) return { data: null, error: txError };
    if (!tx?.reimbursement_id) return { data: null, error: null };

    const { data: reimbursement, error } = await this.client
      .from("transaction_reimbursements")
      .select("*")
      .eq("id", tx.reimbursement_id)
      .maybeSingle();
    if (error) return { data: null, error };
    if (!reimbursement) return { data: null, error: null };

    const { data: expense, error: expenseError } = await this.client
      .from("transactions")
      .select("title")
      .eq("id", reimbursement.transaction_id)
      .maybeSingle();
    if (expenseError) return { data: null, error: expenseError };

    return { data: { reimbursement, expenseTitle: expense?.title ?? null }, error: null };
  }

  async getEffectiveAmount(
    transactionId: string,
  ): Promise<RepoResult<TransactionEffectiveAmount | null>> {
    const { data, error } = await this.client
      .from("transaction_effective_amounts")
      .select("*")
      .eq("transaction_id", transactionId)
      .maybeSingle();

    if (error) return { data: null, error };
    return { data: data ?? null, error: null };
  }
}
