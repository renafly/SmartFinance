import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useHomeMoney } from '@/features/dashboard/components/home-block';
import { TILE } from '@/features/dashboard/components/transfers-card';
import { roundMoney } from '@/features/planned-items/utils';
import type { BudgetAccountLike } from '../types';
import type { PlanMovementLine } from '../monthly-plan';
import { planStyles } from './plan-fields';

const TYPE_ORDER = ['savings', 'investment', 'ppr', 'bank', 'cash', 'credit_card'];

type AccountTotal = { accountId: string; name: string; amount: number };
type TypeGroup = { type: string; amount: number; accounts: AccountTotal[] };
type OwnerGroup = { key: string; label: string; isShared: boolean; amount: number; types: TypeGroup[] };

/** Groups the month's transfers by who owns the receiving account, then by that account's type. Pure. */
export function groupMovedByOwnerAndType(
  movements: PlanMovementLine[],
  accountsById: Map<string, BudgetAccountLike>,
  ownerLabel: (ownerProfileId: string | null) => string,
): OwnerGroup[] {
  const owners = new Map<string, OwnerGroup>();
  for (const line of movements) {
    const account = accountsById.get(line.toAccountId);
    const ownerId = account?.owner_profile_id ?? null;
    const key = ownerId ?? '__shared__';
    const type = account?.type ?? 'bank';

    let owner = owners.get(key);
    if (!owner) {
      owner = { key, label: ownerLabel(ownerId), isShared: ownerId === null, amount: 0, types: [] };
      owners.set(key, owner);
    }
    owner.amount = roundMoney(owner.amount + line.amount);

    let group = owner.types.find((entry) => entry.type === type);
    if (!group) {
      group = { type, amount: 0, accounts: [] };
      owner.types.push(group);
    }
    group.amount = roundMoney(group.amount + line.amount);

    let accountTotal = group.accounts.find((entry) => entry.accountId === line.toAccountId);
    if (!accountTotal) {
      accountTotal = { accountId: line.toAccountId, name: account?.name ?? '', amount: 0 };
      group.accounts.push(accountTotal);
    }
    accountTotal.amount = roundMoney(accountTotal.amount + line.amount);
  }

  const result = [...owners.values()];
  for (const owner of result) {
    owner.types.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
    for (const group of owner.types) group.accounts.sort((a, b) => b.amount - a.amount);
  }
  // People first (alphabetical), shared accounts last.
  result.sort((a, b) => (a.isShared !== b.isShared ? (a.isShared ? 1 : -1) : a.label.localeCompare(b.label)));
  return result;
}

/**
 * What makes up the total moved, organised by the owner of the
 * account the money goes to, then by account type (Savings, Investment,
 * PPR, ...), with each receiving account underneath.
 */
export function MovedBreakdown({
  movements,
  accountsById,
  ownerLabel,
}: {
  movements: PlanMovementLine[];
  accountsById: Map<string, BudgetAccountLike>;
  ownerLabel: (ownerProfileId: string | null) => string;
}) {
  const { t } = useTranslation('common');
  const { money } = useHomeMoney();
  const owners = groupMovedByOwnerAndType(movements, accountsById, ownerLabel);

  return (
    <View style={planStyles.tiles}>
      {owners.map((owner) => (
        <View key={owner.key} style={[planStyles.tile, styles.owner]}>
          <View style={planStyles.line}>
            <View style={planStyles.copy}>
              <Text style={planStyles.strong} numberOfLines={1}>{owner.label}</Text>
            </View>
            <Text style={[planStyles.strong, planStyles.amount]}>{money(owner.amount)}</Text>
          </View>

          {owner.types.map((group) => (
            <View key={group.type} style={styles.group}>
              <View style={planStyles.line}>
                <Text style={planStyles.small}>{t(`budget.destinationGroups.${group.type}`, { defaultValue: group.type })}</Text>
                <Text style={[planStyles.small, planStyles.amount]}>{money(group.amount)}</Text>
              </View>
              {group.accounts.map((account) => (
                <View key={account.accountId} style={planStyles.line}>
                  <View style={planStyles.copy}>
                    <Text style={planStyles.muted} numberOfLines={1}>{account.name}</Text>
                  </View>
                  <Text style={[planStyles.muted, planStyles.amount]}>{money(account.amount)}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // outlined, so these totals don't read as more movements
  owner: { flexGrow: 1, flexBasis: 260, minWidth: 0, borderWidth: 1, borderColor: TILE },
  group: { gap: 2 },
});
