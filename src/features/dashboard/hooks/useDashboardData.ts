import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/providers/AuthProvider';
import { useHouseholdMemberDetails } from '@/features/households/hooks/useHouseholdMemberDetails';
import { accountsService } from '@/features/accounts/services/accounts.service';
import { savingPotsService } from '@/features/saving-pots/services/saving-pots.service';
import { useSavingPotAccountAssignments } from '@/features/saving-pots/hooks';
import type { DashboardAccount, DashboardPot, MemberDetails } from '@/features/dashboard/types';
import { useCategories } from '@/features/categories/hooks';

/** Accounts, pots, members and expense categories for wage flow. */
export function useDashboardData() {
  const { householdId } = useAuth();
  const membersQuery = useHouseholdMemberDetails();
  const accountsQuery = useQuery({
    queryKey: ['dashboard', 'accounts', householdId],
    queryFn: () => accountsService.getAccountsWithBalances(householdId!),
    enabled: !!householdId,
  });

  const savingPotsQuery = useQuery({
    queryKey: ['dashboard', 'saving-pots', householdId],
    queryFn: () => savingPotsService.getSavingPots(householdId!),
    enabled: !!householdId,
  });

  const savingPotAssignmentsQuery = useSavingPotAccountAssignments();

  const categoriesQuery = useCategories('expense');

  const accounts = (accountsQuery.data ?? []) as DashboardAccount[];
  const categories = (categoriesQuery.data ?? []) as any[];
  const savingPots = (savingPotsQuery.data ?? []) as DashboardPot[];
  const members = (membersQuery.data ?? []) as MemberDetails[];
  const memberMap = useMemo(() => {
    const map = new Map<string, MemberDetails>();
    for (const member of members) {
      map.set(member.userId, member);
    }
    return map;
  }, [members]);

  return { accounts, categories, memberMap, savingPotAssignmentsQuery, savingPots };
}
