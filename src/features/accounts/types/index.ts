import type { Database } from '@/types/database.types'

export type Account = Database['public']['Tables']['accounts']['Row']
export type NewAccount =
  Database['public']['Tables']['accounts']['Insert']
export type UpdateAccount =
  Database['public']['Tables']['accounts']['Update']

export type CreateAccountDTO = Pick<
  NewAccount,
  'household_id' | 'owner_profile_id' | 'name' | 'type' | 'currency' | 'initial_balance'
>

export type UpdateAccountDTO = Pick<
  UpdateAccount,
  'name' | 'type' | 'currency' | 'icon' | 'color' | 'initial_balance' | 'owner_profile_id' | 'category_id'
>

/** A row of useAccountsWithBalances: the account plus its computed balance. */
export type AccountWithBalance = Pick<
  Account,
  'id' | 'name' | 'type' | 'currency' | 'initial_balance' | 'owner_profile_id' | 'category_id' | 'is_archived'
> & { current_balance: number | null }
