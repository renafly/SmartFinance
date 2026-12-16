import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/shared/lib/supabase/client';
import type { Database } from '@/types/database.types';
import type { RepoResult } from './base.repository';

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
}

export const notificationCaptureRepository = new NotificationCaptureRepository(supabase);
