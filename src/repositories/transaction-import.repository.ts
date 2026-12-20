import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/shared/lib/supabase/client';
import type { Database } from '@/types/database.types';
import type { RepoResult } from './base.repository';
import type { ExistingTransactionMatch, ImportTransactionCandidate, RepositionRunInput } from '@/features/transaction-import';

export type ImportBatchRow = {
  id: string; household_id: string; account_id: string; created_by: string;
  source_file_name: string; source_file_hash: string | null;
  status: 'preview' | 'completed' | 'rolled_back' | 'failed';
  total_rows: number; imported_rows: number; skipped_rows: number;
  mapping: Record<string, unknown>; created_at: string; completed_at: string | null; rolled_back_at: string | null;
};

type Client = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `to` arguments are inclusive calendar days (YYYY-MM-DD); timestamps later that day must still match. */
function nextDay(date: string): string {
  const value = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}
const table = (client: Client, name: string) => (client as unknown as { from: (tableName: string) => any }).from(name);
// The statement-import RPCs are not in the generated Database types yet.
const rpc = (client: Client, fn: string, args: object) => (client as unknown as { rpc: (f: string, a: object) => any }).rpc(fn, args);

export class TransactionImportRepository {
  constructor(private readonly client: Client) {}

  async createBatch(input: { householdId: string; accountId: string; createdBy: string; fileName: string; fileHash?: string; totalRows: number; mapping: Record<string, unknown> }): Promise<RepoResult<ImportBatchRow>> {
    const { data, error } = await table(this.client, 'transaction_import_batches').insert({ household_id: input.householdId, account_id: input.accountId, created_by: input.createdBy, source_file_name: input.fileName, source_file_hash: input.fileHash ?? null, total_rows: input.totalRows, mapping: input.mapping }).select('*').single();
    return error ? { data: null, error } : { data: data as ImportBatchRow, error: null };
  }

  /** Transactions a statement row could duplicate: on the account (transfer legs included) or moved off it by a replenishment. */
  async listDuplicateCandidates(householdId: string, accountId: string, from: string, to: string): Promise<RepoResult<ExistingTransactionMatch[]>> {
    // The id is interpolated into a PostgREST filter string, so only a UUID may get there.
    if (!UUID.test(accountId)) return { data: null, error: new Error('invalid_account_id') };
    const { data, error } = await table(this.client, 'transactions').select('id, account_id, original_account_id, title, amount, type, transaction_date, import_fingerprint').eq('household_id', householdId).or(`account_id.eq.${accountId},original_account_id.eq.${accountId}`).gte('transaction_date', from).lt('transaction_date', nextDay(to)).order('transaction_date', { ascending: false }).limit(2000);
    if (error) return { data: null, error };
    return { data: ((data ?? []) as any[]).map((row) => ({ id: row.id, accountId: row.account_id, originalAccountId: row.original_account_id, title: row.title, amount: Number(row.amount), type: row.type, transactionDate: row.transaction_date, importFingerprint: row.import_fingerprint })), error: null };
  }

  /**
   * Plain rows on the household's other accounts in the window: the possible other legs of an
   * own-account transfer (transfer legs, splits and reimbursement income can't be paired).
   */
  async listTransferCounterparts(householdId: string, accountId: string, from: string, to: string): Promise<RepoResult<ExistingTransactionMatch[]>> {
    const { data, error } = await table(this.client, 'transactions').select('id, account_id, title, amount, type, transaction_date').eq('household_id', householdId).neq('account_id', accountId).is('transfer_group_id', null).eq('is_split', false).is('reimbursement_id', null).gte('transaction_date', from).lt('transaction_date', nextDay(to)).order('transaction_date', { ascending: false }).limit(2000);
    if (error) return { data: null, error };
    return { data: ((data ?? []) as any[]).map((row) => ({ id: row.id, accountId: row.account_id, title: row.title, amount: Number(row.amount), type: row.type, transactionDate: row.transaction_date })), error: null };
  }

  /** Confirmed replenishments in the window that covered expenses on the account (for reposition matching). */
  async listRepositionRuns(householdId: string, accountId: string, from: string, to: string): Promise<RepoResult<RepositionRunInput[]>> {
    const { data, error } = await table(this.client, 'replenishment_runs')
      .select('id, title, confirmed_at, sources:replenishment_run_sources(pot_id, resolved_account_id, amount), transactions:replenishment_run_transactions(account_id, amount, new_sources)')
      .eq('household_id', householdId).eq('status', 'confirmed').gte('confirmed_at', from).lt('confirmed_at', nextDay(to))
      .eq('transactions.account_id', accountId);
    if (error) return { data: null, error };
    const runs = ((data ?? []) as any[]).filter((run) => (run.transactions ?? []).length > 0).map((run): RepositionRunInput => ({
      runId: run.id,
      runTitle: run.title ?? null,
      confirmedAt: run.confirmed_at,
      sources: (run.sources ?? []).map((source: any) => ({ pot_id: source.pot_id, resolved_account_id: source.resolved_account_id, amount: Number(source.amount) })),
      transactions: run.transactions.map((transaction: any) => ({
        account_id: transaction.account_id,
        amount: Number(transaction.amount),
        new_sources: transaction.new_sources ? transaction.new_sources.map((source: any) => ({ ...source, amount: Number(source.amount) })) : null,
      })),
    }));
    return { data: runs, error: null };
  }

  /** Imports the selected rows atomically; household, account and creator come from the batch, server-side. */
  async importRows(batchId: string, rows: ImportTransactionCandidate[], investmentAccountId: string | null): Promise<RepoResult<number>> {
    const { data, error } = await rpc(this.client, 'import_statement_batch', {
      p_batch_id: batchId,
      p_rows: rows.map((row) => ({ source_row: row.sourceRow, fingerprint: row.sourceFingerprint, title: row.title, notes: row.notes, amount: row.amount, type: row.type, transaction_date: row.transactionDate, category_id: row.categoryId, investment: row.investment, pair_transaction_id: row.pairTransactionId ?? null, counterpart_account_id: row.counterpartAccountId ?? null })),
      p_investment_account_id: investmentAccountId,
    });
    return error ? { data: null, error } : { data: Number(data), error: null };
  }

  /** Undoes a completed import; refused server-side (import_batch_modified) once anything was changed. */
  async rollbackBatch(batchId: string): Promise<RepoResult<number>> {
    const { data, error } = await rpc(this.client, 'rollback_import_batch', { p_batch_id: batchId });
    return error ? { data: null, error } : { data: Number(data), error: null };
  }

  async createReconciliation(input: { householdId: string; accountId: string; createdBy: string; statementDate: string; statementBalance: number; ledgerBalance: number; notes?: string }): Promise<RepoResult<Record<string, unknown>>> {
    const { data, error } = await table(this.client, 'account_reconciliations').insert({ household_id: input.householdId, account_id: input.accountId, created_by: input.createdBy, statement_date: input.statementDate, statement_balance: input.statementBalance, ledger_balance: input.ledgerBalance, difference: Number((input.statementBalance - input.ledgerBalance).toFixed(2)), notes: input.notes ?? null }).select('*').single();
    return error ? { data: null, error } : { data: data as Record<string, unknown>, error: null };
  }
}

export const transactionImportRepository = new TransactionImportRepository(supabase);
