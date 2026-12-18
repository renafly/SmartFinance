import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/shared/lib/supabase/client';
import type { Database } from '@/types/database.types';
import type { RepoResult } from './base.repository';

export type AccountValuationRow = { account_id: string; as_of: string; value: number | string };

type Client = SupabaseClient<Database>;
// account_valuations is not in the generated Database types yet (migration 20261218151341).
const table = (client: Client) => (client as unknown as { from: (tableName: string) => any }).from('account_valuations');

/** Market values of investment accounts by day; household-shared (RLS). */
export class AccountValuationsRepository {
  constructor(private readonly client: Client) {}

  async list(householdId: string): Promise<RepoResult<AccountValuationRow[]>> {
    const { data, error } = await table(this.client).select('account_id, as_of, value').eq('household_id', householdId);
    return error ? { data: null, error } : { data: (data ?? []) as AccountValuationRow[], error: null };
  }

  /** One value per account per day: saving again the same day replaces it. */
  async save(householdId: string, accountId: string, asOf: string, value: number): Promise<RepoResult<null>> {
    const { error } = await table(this.client).upsert(
      { household_id: householdId, account_id: accountId, as_of: asOf, value },
      { onConflict: 'account_id,as_of' },
    );
    return error ? { data: null, error } : { data: null, error: null };
  }
}

export const accountValuationsRepository = new AccountValuationsRepository(supabase);
