import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BlockButton, HomeBlock, useHomeMoney } from '@/features/dashboard/components/home-block';
import { darkColors } from '@/theme/colors';
import { typography } from '@/theme/typography';
import type { BudgetAccountLike } from '../types';
import type { MonthlyPlanSummary } from '../monthly-plan';
import { groupImpactsByOwner } from '../ui-utils';
import { planStyles } from './plan-fields';

// The same in both themes, as Home's spending card.
const { financialNeutral: BLOCK, background: INK } = darkColors;
const TILE = 'rgba(255, 255, 255, 0.28)';

/**
 * "Balance after" -- per ACCOUNT, never one
 * global number: each account's real current balance, plus this month's
 * not-yet-created income into it, minus/plus the transfers out of/into it.
 * Accounts money leaves from (and income accounts) are always shown;
 * accounts that only receive money sit behind a toggle to keep it compact.
 * Accounts are grouped under their owner (accounts.owner_profile_id),
 * people first, shared accounts last -- display only, the numbers come
 * straight from `summary.impacts`.
 */
export function BalanceAfter({
  summary,
  accountsById,
  ownerLabel,
  children,
}: {
  summary: MonthlyPlanSummary;
  accountsById: Map<string, BudgetAccountLike>;
  /** Owner's display name for an owner_profile_id ("Shared" for null). */
  ownerLabel: (ownerProfileId: string | null) => string;
  /** What to do with the plan, under the balances. */
  children: ReactNode;
}) {
  const { t } = useTranslation('common');
  const { hideValues, money } = useHomeMoney();
  const [showReceiving, setShowReceiving] = useState(false);

  const primary = summary.impacts.filter((impact) => impact.isIncomeAccount || impact.outgoing > 0.004);
  const receiving = summary.impacts.filter((impact) => !impact.isIncomeAccount && impact.outgoing <= 0.004);
  // While values are hidden, colours and warnings would still say which accounts are short.
  const over = new Set(hideValues ? [] : summary.overAllocatedAccountIds);
  // Paying/income accounts first, receiving-only ones after, within each owner.
  const visible = showReceiving ? [...primary, ...receiving] : primary;
  const groups = groupImpactsByOwner(visible, accountsById, ownerLabel);
  const overAllocated = summary.incomeAccounts.filter((entry) => over.has(entry.accountId));

  return (
    <HomeBlock title={t('budget.plan.balanceAfter')} background={BLOCK} ink={INK} muted={INK}>
      {summary.impacts.length === 0 ? <Text style={[planStyles.muted, planStyles.darkInk]}>{t('budget.plan.balanceEmpty')}</Text> : null}
      <View style={planStyles.tiles}>
        {groups.flatMap((group) =>
          group.impacts.map((impact) => (
            <View
              key={impact.accountId}
              style={[
                planStyles.tile,
                styles.account,
                !hideValues && impact.after < -0.004 ? styles.negative : over.has(impact.accountId) && styles.over,
              ]}
            >
              <View>
                <Text style={[planStyles.strong, planStyles.darkInk]} numberOfLines={1}>{accountsById.get(impact.accountId)?.name ?? ''}</Text>
                <Text style={[planStyles.small, planStyles.darkInk]} numberOfLines={1}>{group.label}</Text>
              </View>
              <View>
                <Text style={styles.after} numberOfLines={1} adjustsFontSizeToFit>{money(impact.after)}</Text>
                <Text style={[planStyles.small, planStyles.darkInk]}>{t('budget.plan.balanceNow', { amount: money(impact.before) })}</Text>
              </View>
            </View>
          )),
        )}
      </View>
      {overAllocated.map((entry) => (
        <Text key={entry.accountId} style={[planStyles.strong, planStyles.darkInk, styles.warning]}>
          {t('budget.plan.overAllocated', { account: accountsById.get(entry.accountId)?.name ?? '', amount: money(-entry.remaining) })}
        </Text>
      ))}
      {receiving.length > 0 ? (
        <View style={planStyles.actions}>
          <BlockButton
            label={showReceiving ? t('budget.plan.hideReceiving') : t('budget.plan.showReceiving', { count: receiving.length })}
            background={TILE}
            color={INK}
            onPress={() => setShowReceiving((current) => !current)}
          />
        </View>
      ) : null}
      {children}
    </HomeBlock>
  );
}

const styles = StyleSheet.create({
  account: { flexGrow: 1, flexBasis: 260, minWidth: 0, backgroundColor: TILE },
  over: { backgroundColor: darkColors.financialAttention },
  negative: { backgroundColor: darkColors.financialNegative },
  after: { fontFamily: typography.fontFamily.semibold, fontSize: 28, lineHeight: 32, letterSpacing: -0.84, fontVariant: ['tabular-nums'], color: INK },
  warning: { alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 16, overflow: 'hidden', backgroundColor: darkColors.financialAttention },
});
