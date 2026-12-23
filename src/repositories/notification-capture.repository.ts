import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/shared/lib/supabase/client';
import type { Database } from '@/types/database.types';
import type { RepoResult } from './base.repository';
import type { CandidateInsert, CandidateRow } from '@/features/notification-capture/sync';

export type AccountMappingRow = { package_name: string; account_ref: string; account_id: string };

type Client = SupabaseClient<Database>;
// notification_account_mappings is not in the generated Database types yet.
const table = (client: Client, name: string) => (client as unknown as { from: (tableName: string) => any }).from(name);

/** Automatic tracking: the signed-in person's bank app (+ last 4 digits) → account mappings. RLS limits rows to their own. */
export class NotificationCaptureRepository {
  constructor(private readonly client: Client) {}

  async listMappings(householdId: string): Promise<RepoResult<AccountMappingRow[]>> {
    const { data, error } = await table(this.client, 'notification_account_mappings')
      .select('package_name, account_ref, account_id')
      .eq('household_id', householdId);
    return error ? { data: null, error } : { data: (data ?? []) as AccountMappingRow[], error: null };
  }

  /** `key` is `<package>#<last4>` or `<package>` (whole bank app). */
  async upsertMapping(householdId: string, key: string, accountId: string): Promise<RepoResult<null>> {
    const [packageName, accountRef = ''] = key.split('#');
    const { error } = await table(this.client, 'notification_account_mappings').upsert(
      { household_id: householdId, package_name: packageName, account_ref: accountRef, account_id: accountId },
      { onConflict: 'household_id,profile_id,package_name,account_ref' },
    );
    return error ? { data: null, error } : { data: null, error: null };
  }

  /** Re-uploading the same capture is a no-op (unique household + capturer + capture id). */
  async uploadCandidates(rows: CandidateInsert[]): Promise<RepoResult<null>> {
    const { error } = await table(this.client, 'transaction_candidates')
      .upsert(rows, { onConflict: 'household_id,created_by,capture_id', ignoreDuplicates: true });
    return error ? { data: null, error } : { data: null, error: null };
  }

  /** Pending candidates the caller may act on (RLS: own captures, plus the household's that have an account). */
  async listPendingCandidates(householdId: string): Promise<RepoResult<CandidateRow[]>> {
    const { data, error } = await table(this.client, 'transaction_candidates')
      .select('*').eq('household_id', householdId).eq('status', 'pending').order('posted_at', { ascending: true });
    return error ? { data: null, error } : { data: (data ?? []) as CandidateRow[], error: null };
  }

  /** Files this person's still-unmapped pending items under a new mapping (`key` as in upsertMapping). */
  async assignAccount(householdId: string, createdBy: string, key: string, accountId: string): Promise<RepoResult<null>> {
    const [packageName, accountRef] = key.split('#');
    let query = table(this.client, 'transaction_candidates').update({ account_id: accountId })
      .eq('household_id', householdId).eq('created_by', createdBy).eq('package_name', packageName)
      .eq('status', 'pending').is('account_id', null);
    if (accountRef) query = query.eq('account_ref', accountRef);
    const { error } = await query;
    return error ? { data: null, error } : { data: null, error: null };
  }

  /** Review choices on one row; the captured fields themselves are locked by a trigger. */
  async updateCandidate(
    id: string,
    patch: Partial<Pick<CandidateRow, 'description' | 'category_id' | 'category_cleared' | 'tag_ids'>>,
  ): Promise<RepoResult<null>> {
    const { error } = await table(this.client, 'transaction_candidates').update(patch).eq('id', id);
    return error ? { data: null, error } : { data: null, error: null };
  }

  /** The transactions an import batch created, with the source row each came from. */
  async listBatchTransactions(batchId: string): Promise<RepoResult<{ id: string; import_source_row: number }[]>> {
    const { data, error } = await this.client.from('transactions').select('id, import_source_row').eq('import_batch_id', batchId);
    return error ? { data: null, error } : { data: (data ?? []) as { id: string; import_source_row: number }[], error: null };
  }

  async setCandidateStatus(ids: string[], status: CandidateRow['status'], importBatchId: string | null = null): Promise<RepoResult<null>> {
    const { error } = await table(this.client, 'transaction_candidates').update({ status, import_batch_id: importBatchId }).in('id', ids);
    return error ? { data: null, error } : { data: null, error: null };
  }
}

export const notificationCaptureRepository = new NotificationCaptureRepository(supabase);
