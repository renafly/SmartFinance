import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'

import { accountsService } from '../services/accounts.service'
import { useAuth } from '@/providers/AuthProvider'

export function useAccounts() {
  const { householdId, isLoading } = useAuth()

  return useQuery({
    queryKey: ['accounts', householdId],
    queryFn: () => accountsService.getAccounts(householdId!),
    enabled: !!householdId && !isLoading,
  })
}

/** Accounts new money can go into: useAccountsWithBalances() also returns the archived ones. */
export function useActiveAccountsWithBalances() {
  const { data: active } = useAccounts()
  const { data: withBalances } = useAccountsWithBalances()

  return useMemo(() => {
    const activeIds = new Set((active ?? []).map((account) => account.id))
    return (withBalances ?? []).filter((account) => account.id && activeIds.has(account.id))
  }, [active, withBalances])
}

export function useAccountsWithBalances() {
  const { householdId, isLoading } = useAuth()

  return useQuery({
    queryKey: ['accounts-with-balances', householdId],
    queryFn: () => accountsService.getAccountsWithBalances(householdId!),
    enabled: !!householdId && !isLoading,
  })
}

