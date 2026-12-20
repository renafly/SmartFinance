import type { SupabaseClient } from "@supabase/supabase-js";

import type { RepoResult } from "@/repositories/base.repository";
import { supabase } from "@/shared/lib/supabase/client";
import type { Database } from "@/types/database.types";

type Client = SupabaseClient<Database>;
// replenishment_allocations, transfer_routings and save_replenishment_links are not in the
// generated Database types yet (see supabase/migrations/*_replenishment_links.sql).
const table = (client: Client, name: string) =>
  (client as unknown as { from: (tableName: string) => any }).from(name);
const rpc = (client: Client, name: string, args: Record<string, unknown>) =>
  (client as unknown as { rpc: (fn: string, params: Record<string, unknown>) => any }).rpc(name, args);

/** Money from an incoming transfer leg that repays (part of) an expense. */
export type ReplenishmentAllocation = {
  id: string;
  inboundLegId: string;
  expenseId: string;
  expenseAccountId: string;
  amount: number;
};

/** Money that arrived via an incoming transfer leg and left again via an onward transfer. */
export type TransferRouting = {
  id: string;
  inboundLegId: string;
  outboundLegId: string;
  amount: number;
};

export type ReplenishmentLinks = {
  allocations: ReplenishmentAllocation[];
  routings: TransferRouting[];
};

export type ReplenishableUnit = {
  transactionId: string;
  accountId: string;
  unitAmount: number;
  reimbursedAmount: number;
  replenishableAmount: number;
};

/** The minimal transaction shape the link screens need. */
export type LinkTransaction = {
  id: string;
  title: string;
  amount: number;
  type: "income" | "expense";
  transactionDate: string;
  accountId: string;
  transferGroupId: string | null;
};

const LINK_TRANSACTION_SELECT = "id, title, amount, type, transaction_date, account_id, transfer_group_id";

function toLinkTransaction(row: any): LinkTransaction {
  return {
    id: row.id,
    title: row.title,
    amount: Number(row.amount),
    type: row.type,
    transactionDate: row.transaction_date,
    accountId: row.account_id,
    transferGroupId: row.transfer_group_id,
  };
}

function toAllocation(row: any): ReplenishmentAllocation {
  return {
    id: row.id,
    inboundLegId: row.inbound_leg_id,
    expenseId: row.expense_id,
    expenseAccountId: row.expense_account_id,
    amount: Number(row.amount),
  };
}

function toRouting(row: any): TransferRouting {
  return { id: row.id, inboundLegId: row.inbound_leg_id, outboundLegId: row.outbound_leg_id, amount: Number(row.amount) };
}

const inList = (ids: string[]) => `(${ids.join(",")})`;

/**
 * Replenishment links between real transfers and the expenses they repay
 * (docs/transaction-intelligence-replenishment-plan.md §4). Reads go through RLS;
 * the only write is save_replenishment_links, which validates every amount.
 */
export class ReplenishmentsRepository {
  constructor(private readonly client: Client) {}

  /** Links touching any of these incoming legs (as source) or expenses (as target). */
  async listLinks(input: { legIds: string[]; expenseIds: string[] }): Promise<RepoResult<ReplenishmentLinks>> {
    const { legIds, expenseIds } = input;
    if (legIds.length === 0 && expenseIds.length === 0) return { data: { allocations: [], routings: [] }, error: null };

    const allocationFilters = [
      legIds.length > 0 ? `inbound_leg_id.in.${inList(legIds)}` : null,
      expenseIds.length > 0 ? `expense_id.in.${inList(expenseIds)}` : null,
    ].filter(Boolean);
    const allocations = await table(this.client, "replenishment_allocations").select("*").or(allocationFilters.join(","));
    if (allocations.error) return { data: null, error: allocations.error };

    if (legIds.length === 0) return { data: { allocations: (allocations.data ?? []).map(toAllocation), routings: [] }, error: null };
    const routings = await table(this.client, "transfer_routings")
      .select("*")
      .or(`inbound_leg_id.in.${inList(legIds)},outbound_leg_id.in.${inList(legIds)}`);
    if (routings.error) return { data: null, error: routings.error };

    return {
      data: { allocations: (allocations.data ?? []).map(toAllocation), routings: (routings.data ?? []).map(toRouting) },
      error: null,
    };
  }

  /** Every link in the household, newest first (the Replenishments overview). */
  async listHouseholdLinks(householdId: string): Promise<RepoResult<ReplenishmentLinks>> {
    const [allocations, routings] = await Promise.all([
      table(this.client, "replenishment_allocations").select("*").eq("household_id", householdId).order("created_at", { ascending: false }),
      table(this.client, "transfer_routings").select("*").eq("household_id", householdId).order("created_at", { ascending: false }),
    ]);
    if (allocations.error) return { data: null, error: allocations.error };
    if (routings.error) return { data: null, error: routings.error };
    return {
      data: { allocations: (allocations.data ?? []).map(toAllocation), routings: (routings.data ?? []).map(toRouting) },
      error: null,
    };
  }

  /** Replaces all links of one incoming transfer leg. */
  async saveLinks(input: {
    inboundLegId: string;
    allocations: { expenseId: string; amount: number }[];
    routings: { outboundLegId: string; amount: number }[];
  }): Promise<RepoResult<null>> {
    const { error } = await rpc(this.client, "save_replenishment_links", {
      p_inbound_leg_id: input.inboundLegId,
      p_allocations: input.allocations.map((a) => ({ expense_id: a.expenseId, amount: a.amount })),
      p_routings: input.routings.map((r) => ({ outbound_leg_id: r.outboundLegId, amount: r.amount })),
    });
    if (error) return { data: null, error };
    return { data: null, error: null };
  }

  /**
   * Per expense part (a whole non-split expense, or one account of a split one):
   * its amount, its reimbursed share and what is left to replenish. See
   * 20261127000200_save_transaction_funding.sql.
   */
  async getReplenishableUnits(householdId: string, transactionIds: string[]): Promise<RepoResult<ReplenishableUnit[]>> {
    if (transactionIds.length === 0) return { data: [], error: null };
    const { data, error } = await this.client.rpc("replenishable_units", {
      p_household_id: householdId,
      p_transaction_ids: transactionIds,
    });
    if (error) return { data: null, error };
    return {
      data: (data ?? []).map((row) => ({
        transactionId: row.transaction_id,
        accountId: row.account_id,
        unitAmount: Number(row.unit_amount),
        reimbursedAmount: Number(row.reimbursed_amount),
        replenishableAmount: Number(row.replenishable_amount),
      })),
      error: null,
    };
  }

  async listTransactions(ids: string[]): Promise<RepoResult<LinkTransaction[]>> {
    if (ids.length === 0) return { data: [], error: null };
    const { data, error } = await this.client.from("transactions").select(LINK_TRANSACTION_SELECT).in("id", ids);
    if (error) return { data: null, error };
    return { data: (data ?? []).map(toLinkTransaction), error: null };
  }

  /** Both legs of each transfer group. */
  async listTransferLegs(transferGroupIds: string[]): Promise<RepoResult<LinkTransaction[]>> {
    if (transferGroupIds.length === 0) return { data: [], error: null };
    const { data, error } = await this.client
      .from("transactions")
      .select(LINK_TRANSACTION_SELECT)
      .in("transfer_group_id", transferGroupIds);
    if (error) return { data: null, error };
    return { data: (data ?? []).map(toLinkTransaction), error: null };
  }

  /** Incoming transfer legs since a date, newest first: the money that could repay expenses. */
  async listRecentInboundLegs(householdId: string, since: string, limit = 25): Promise<RepoResult<LinkTransaction[]>> {
    const { data, error } = await this.client
      .from("transactions")
      .select(LINK_TRANSACTION_SELECT)
      .eq("household_id", householdId)
      .eq("type", "income")
      .not("transfer_group_id", "is", null)
      .gte("transaction_date", since)
      .order("transaction_date", { ascending: false })
      .limit(limit);
    if (error) return { data: null, error };
    return { data: (data ?? []).map(toLinkTransaction), error: null };
  }

  /**
   * Recent movements on one account that a link can use: incoming transfer legs,
   * outgoing transfer legs, or expenses paid (in whole or in part) from it.
   */
  async listOnAccount(input: {
    householdId: string;
    accountId: string;
    kind: "inbound" | "outbound" | "expense";
    limit?: number;
  }): Promise<RepoResult<LinkTransaction[]>> {
    const limit = input.limit ?? 60;
    let query = this.client
      .from("transactions")
      .select(LINK_TRANSACTION_SELECT)
      .eq("household_id", input.householdId)
      .eq("account_id", input.accountId)
      .eq("type", input.kind === "inbound" ? "income" : "expense");
    query = input.kind === "expense" ? query.is("transfer_group_id", null) : query.not("transfer_group_id", "is", null);
    const { data, error } = await query.order("transaction_date", { ascending: false }).limit(limit);
    if (error) return { data: null, error };
    const rows = (data ?? []).map(toLinkTransaction);
    if (input.kind !== "expense") return { data: rows, error: null };

    // Split expenses keep a representative account_id; their real accounts are allocation rows.
    const splits = await this.client
      .from("transaction_allocations")
      .select("transaction_id")
      .eq("household_id", input.householdId)
      .eq("account_id", input.accountId)
      .limit(limit);
    if (splits.error) return { data: null, error: splits.error };
    const missing = (splits.data ?? []).map((row) => row.transaction_id).filter((id) => !rows.some((r) => r.id === id));
    const extra = await this.listTransactions(missing);
    if (extra.error) return { data: null, error: extra.error };
    return { data: [...rows, ...(extra.data ?? [])], error: null };
  }
}

export const replenishmentsRepository = new ReplenishmentsRepository(supabase);
