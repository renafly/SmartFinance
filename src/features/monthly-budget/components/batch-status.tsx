import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BlockButton, useHomeMoney } from '@/features/dashboard/components/home-block';
import { TILE } from '@/features/dashboard/components/transfers-card';
import { useMonthlyBudgetBatchTransactions } from '@/features/planned-items/hooks';
import { darkColors } from '@/theme/colors';
import { planStyles } from './plan-fields';

export type BatchStatusProps = {
  monthLabel: string;
  /** The month's live batch id; null for a month created before batches existed. */
  batchId: string | null;
  transferCount: number;
  incomeCount: number;
  incomeTotal: number;
  accountLabel: (accountId: string) => string;
  isUndoing: boolean;
  onUndo: () => void;
};

/**
 * Expected movements once "Create all transfers" has run for the
 * month: what was created, a list of exactly those transactions (read by
 * transactions.monthly_budget_batch_id), and Undo.
 */
export function BatchStatus({ monthLabel, batchId, transferCount, incomeCount, incomeTotal, accountLabel, isUndoing, onUndo }: BatchStatusProps) {
  const { t } = useTranslation('common');
  const { money } = useHomeMoney();
  const [showList, setShowList] = useState(false);
  const transactionsQuery = useMonthlyBudgetBatchTransactions(batchId, showList);

  // Pair each transfer's two legs (same transfer_group_id) into "From → To".
  const rows = (() => {
    const list = transactionsQuery.data ?? [];
    const out: Array<{ key: string; title: string; text: string; amount: string }> = [];
    const byGroup = new Map<string, typeof list>();
    for (const tx of list) {
      if (tx.planned_item_transaction_role === 'income') {
        out.push({ key: tx.id, title: tx.title, text: `→ ${accountLabel(tx.account_id)}`, amount: `+${money(Number(tx.amount))}` });
      } else if (tx.transfer_group_id) {
        byGroup.set(tx.transfer_group_id, [...(byGroup.get(tx.transfer_group_id) ?? []), tx]);
      }
    }
    for (const [groupId, legs] of byGroup) {
      const source = legs.find((leg) => leg.planned_item_transaction_role === 'transfer_source');
      const destination = legs.find((leg) => leg.planned_item_transaction_role === 'transfer_destination');
      out.push({
        key: groupId,
        title: (source ?? destination)?.title ?? '',
        text: `${source ? accountLabel(source.account_id) : '?'} → ${destination ? accountLabel(destination.account_id) : '?'}`,
        amount: money(Number((source ?? destination)?.amount ?? 0)),
      });
    }
    return out;
  })();

  return (
    <>
      <View style={[planStyles.tile, { gap: 2, backgroundColor: darkColors.financialPositive }]}>
        <Text style={[planStyles.strong, planStyles.darkInk]}>{t('budget.plan.allCreated', { month: monthLabel })}</Text>
        <Text style={[planStyles.muted, planStyles.darkInk]}>{t('budget.plan.transfersCreated', { count: transferCount })}</Text>
        {incomeCount > 0 ? (
          <Text style={[planStyles.muted, planStyles.darkInk]}>{t('budget.plan.incomeCreated', { count: incomeCount, amount: money(incomeTotal) })}</Text>
        ) : null}
      </View>

      {showList ? (
        <>
          {transactionsQuery.isLoading ? <ActivityIndicator color={darkColors.foreground} /> : null}
          {transactionsQuery.isLoadingError ? (
            <>
              <Text style={planStyles.muted}>{t('budget.plan.transfersLoadFailed')}</Text>
              <View style={planStyles.actions}>
                <BlockButton label={t('dashboard.home.retry')} onPress={() => void transactionsQuery.refetch()} />
              </View>
            </>
          ) : null}
          {rows.map((row) => (
            <View key={row.key} style={[planStyles.tile, planStyles.line, { backgroundColor: TILE }]}>
              <View style={planStyles.copy}>
                <Text style={planStyles.strong} numberOfLines={1}>{row.title}</Text>
                <Text style={planStyles.small} numberOfLines={1}>{row.text}</Text>
              </View>
              <Text style={[planStyles.strong, planStyles.amount]}>{row.amount}</Text>
            </View>
          ))}
        </>
      ) : null}

      <View style={planStyles.actions}>
        {batchId ? (
          <BlockButton label={showList ? t('budget.plan.hideTransfers') : t('budget.plan.viewTransfers')} onPress={() => setShowList((current) => !current)} />
        ) : null}
        <BlockButton
          label={isUndoing ? t('budget.reverting') : batchId ? t('budget.plan.undoBatch') : t('budget.plan.resetMonth')}
          background={darkColors.financialNegative}
          color={darkColors.background}
          onPress={onUndo}
          disabled={isUndoing}
        />
      </View>
    </>
  );
}
