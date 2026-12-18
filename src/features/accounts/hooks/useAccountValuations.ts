import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/providers/AuthProvider';
import { accountValuationsRepository } from '@/repositories/account-valuations.repository';

export function useAccountValuations() {
  const { householdId } = useAuth();
  return useQuery({
    queryKey: ['account-valuations', householdId],
    enabled: !!householdId,
    queryFn: async () => {
      const { data, error } = await accountValuationsRepository.list(householdId!);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useSaveAccountValuation() {
  const { householdId } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ accountId, asOf, value }: { accountId: string; asOf: string; value: number }) => {
      const { error } = await accountValuationsRepository.save(householdId!, accountId, asOf, value);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['account-valuations', householdId] }),
  });
}
