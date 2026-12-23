import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useAccounts } from '@/features/accounts/hooks';
import { useAccountLabels } from '@/features/accounts/hooks/useAccountLabels';
import { useHouseholdSuggestions } from '@/features/replenishments/hooks/useReplenishmentSuggestions';
import { replenishmentService } from '@/features/replenishments/services/replenishment.service';
import { useAllTransactions } from '@/features/transactions/hooks/useTransactions';
import { getLocalCalendarDate, parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { useAuth } from '@/providers/AuthProvider';

import {
  buildRepayment,
  latestTransfers,
  movedThisMonth,
  repaymentGroupIds,
  type HomeTransfer,
  type Repayment,
  type RepaymentStep,
} from '../home-transfers';

export type HomeTransfersData = {
  today: string;
  moved: number;
  repayment: (Omit<Repayment, 'steps'> & { steps: (RepaymentStep & { account: string })[] }) | null;
  suggestion: { amount: number; title: string; account: string; date: string } | null;
  latest: { groupId: string; from: string; to: string; amount: number; date: string }[];
  isEmpty: boolean;
};

async function loadLinks(householdId: string) {
  const links = await replenishmentService.listHouseholdLinks(householdId);
  const ids = new Set<string>();
  links.allocations.forEach((a) => ids.add(a.inboundLegId).add(a.expenseId));
  links.routings.forEach((r) => ids.add(r.inboundLegId).add(r.outboundLegId));
  const rows = await replenishmentService.listTransactions([...ids]);
  const groups = new Set(rows.map((row) => row.transferGroupId).filter((id): id is string => !!id));
  const legs = await replenishmentService.listTransferLegs([...groups]);
  const units = await replenishmentService.getReplenishableUnits(householdId, [
    ...new Set(links.allocations.map((a) => a.expenseId)),
  ]);
  const replenishable = new Map<string, number>();
  for (const unit of units.values()) {
    replenishable.set(unit.transactionId, (replenishable.get(unit.transactionId) ?? 0) + unit.replenishableAmount);
  }
  return { links, transactions: new Map([...rows, ...legs].map((row) => [row.id, row])), replenishable };
}

/** The Transfers section. The suggested link joins once it has loaded: it never blocks. */
export function useHomeTransfers(): { data: HomeTransfersData | null; queries: UseQueryResult[] } {
  const { t } = useTranslation('common');
  const { householdId } = useAuth();
  const today = getLocalCalendarDate();
  const now = parseLocalCalendarDate(today)!;
  const transactionsQuery = useAllTransactions({ from: getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)) });
  const linksQuery = useQuery({
    queryKey: ['replenishments', 'home', householdId],
    enabled: !!householdId,
    queryFn: () => loadLinks(householdId!),
  });
  const accountsQuery = useAccounts();
  const suggestionsQuery = useHouseholdSuggestions(householdId);
  const labels = useAccountLabels();

  const queries: UseQueryResult[] = [transactionsQuery, linksQuery, accountsQuery];
  if (!transactionsQuery.data || !linksQuery.data || !accountsQuery.data) return { data: null, queries };

  const name = (accountId: string | null) =>
    (accountId && labels.get(accountId)) || t('dashboard.home.transfers.otherAccount');

  const groups = new Map<string, HomeTransfer>();
  for (const row of transactionsQuery.data) {
    const groupId = row.transfer_group_id;
    if (!groupId) continue;
    const transfer = groups.get(groupId) ?? {
      groupId,
      from: null,
      to: null,
      amount: Number(row.amount),
      date: row.transaction_date.slice(0, 10),
    };
    if (row.type === 'expense') transfer.from = row.account_id;
    else transfer.to = row.account_id;
    groups.set(groupId, transfer);
  }
  const transfers = [...groups.values()];

  const { links, transactions, replenishable } = linksQuery.data;
  const routings = links.routings.flatMap((routing) => {
    const from = transactions.get(routing.inboundLegId)?.transferGroupId;
    const to = transactions.get(routing.outboundLegId)?.transferGroupId;
    return from && to ? [{ from, to, amount: routing.amount }] : [];
  });

  const input = { links, transactions, replenishable };
  const repayment = buildRepayment(input);

  const first = suggestionsQuery.data?.[0];
  const allocation = first?.suggestion.allocations[0];
  const expense = allocation && first.expenses.get(allocation.expenseId);
  const suggestion = expense
    ? { amount: allocation.amount, title: expense.title, account: name(first.leg.accountId), date: first.leg.transactionDate.slice(0, 10) }
    : null;

  const shown = repaymentGroupIds(input);
  if (suggestion && first?.leg.transferGroupId) shown.add(first.leg.transferGroupId);

  const data: HomeTransfersData = {
    today,
    moved: movedThisMonth(transfers, routings, today),
    repayment: repayment && { ...repayment, steps: repayment.steps.map((step) => ({ ...step, account: name(step.accountId) })) },
    suggestion,
    latest: latestTransfers(
      transfers.filter((transfer) => transfer.date <= today),
      shown,
    ).map((transfer) => ({ ...transfer, from: name(transfer.from), to: name(transfer.to) })),
    isEmpty: transfers.length === 0 && !repayment && !suggestion,
  };
  return { data, queries };
}
