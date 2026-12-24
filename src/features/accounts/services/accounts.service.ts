import { accountsRepository } from '@/repositories/accounts.repository'
import type { CreateAccountDTO, UpdateAccountDTO } from '@/features/accounts/types'

type CreateAccountInput = CreateAccountDTO

type UpdateAccountInput = {
  id: string
  data: UpdateAccountDTO
}

type AccountIdInput = {
  id: string
}

export class AccountsService {
  async getAccounts(householdId: string) {
    const result = await accountsRepository.listForHousehold(householdId)

    if (result.error) throw result.error

    return result.data
  }

  async getAccountsWithBalances(householdId: string) {
    const [balancesResult, accountsResult] = await Promise.all([
      accountsRepository.listWithBalances(householdId),
      accountsRepository.listForHousehold(householdId, true),
    ])

    if (balancesResult.error) throw balancesResult.error
    if (accountsResult.error) throw accountsResult.error

    // The account_balances view lacks these columns, so they come from the table.
    const rowById = new Map((accountsResult.data ?? []).map((account) => [account.id, account]))

    return (balancesResult.data ?? []).map((account) => {
      // account_balances is a view, so Postgrest types every column
      // (including id) as nullable even though the underlying join can
      // never actually produce a null id here.
      const row = account.id ? rowById.get(account.id) : undefined
      return {
        ...account,
        owner_profile_id: row?.owner_profile_id ?? null,
        // Category for money moved into this account (Monthly Budget movements).
        category_id: row?.category_id ?? null,
        // Stable per-account ordering key, used to give each account a consistent colour shade.
        created_at: row?.created_at ?? null,
        is_archived: row?.is_archived ?? false,
      }
    })
  }

  async createAccount(data: CreateAccountInput) {
    if (!data.name.trim()) {
      throw new Error('Account name is required.')
    }

    if (data.initial_balance !== undefined && data.initial_balance < 0) {
      throw new Error('Initial balance cannot be negative.')
    }

    const result = await accountsRepository.create(data)

    if (result.error) throw result.error

    return result.data
  }

  async updateAccount({ id, data }: UpdateAccountInput) {
    if (data.name !== undefined && !data.name.trim()) {
      throw new Error('Account name is required.')
    }

    const result = await accountsRepository.update(id, data)

    if (result.error) throw result.error

    return result.data
  }

  async archiveAccount({ id }: AccountIdInput) {
    const result = await accountsRepository.archive(id)

    if (result.error) throw result.error

    return result.data
  }

  async unarchiveAccount({ id }: AccountIdInput) {
    const result = await accountsRepository.unarchive(id)

    if (result.error) throw result.error

    return result.data
  }

  async deleteAccount(id: string) {
    const result = await accountsRepository.delete(id)

    if (result.error) throw result.error

    return result.data
  }
}

export const accountsService = new AccountsService()
