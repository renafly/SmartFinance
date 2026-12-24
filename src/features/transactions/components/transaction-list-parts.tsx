import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/data-surface';
import { translateCategoryName } from '@/features/categories/category-names';
import { radius } from '@/theme/radius';
import { useResponsiveMetrics } from '@/theme/responsive';
import { spacing } from '@/theme/spacing';
import { textStyles, typography } from '@/theme/typography';
import { useTheme } from '@/theme/ThemeProvider';

import { movementAmountColor, movementIconBackground } from '../utils/transaction-amount';

/** "Today" / "Yesterday" / "Mon 1 Dec" divider between date groups in the activity list. */
export function TransactionDateHeading({ label, total }: { label: string; total?: ReactNode }) {
  const { colors } = useTheme();
  const { isPhone, tableCellGap: gap } = useResponsiveMetrics();
  // Keeps the total under the Amount column: 5.2 = the four columns before it, 2.1 = the two after (transactions.tsx).
  const inColumn = total && !isPhone;
  return (
    <View style={[styles.dateHeading, total ? styles.dateHeadingWithTotal : null, inColumn ? { gap } : null]}>
      <Text accessibilityRole="header" style={[styles.dateHeadingLabel, { color: colors.textSecondary }, inColumn ? { flexGrow: 5.2, flexBasis: 3 * gap } : null]}>
        {label}
      </Text>
      {inColumn ? <View style={styles.dateHeadingAmount}>{total}</View> : total}
      {inColumn ? <View style={{ flexGrow: 2.1, flexBasis: gap }} /> : null}
    </View>
  );
}

type TransactionIdentityProps = {
  item: {
    title?: string | null;
    is_split?: boolean | null;
    category?: { name?: string | null; icon?: string | null } | null;
  };
  movementKind: Parameters<typeof movementAmountColor>[0];
  /** Number of split entries; only used when the item is split. */
  splitCount: number;
  splitExpanded: boolean;
  onToggleSplit: () => void;
};

/** Icon tile + title + category line (+ split toggle) for one activity row. */
export function TransactionIdentity({ item, movementKind, splitCount, splitExpanded, onToggleSplit }: TransactionIdentityProps) {
  const { colors } = useTheme();
  const { t } = useTranslation('common');

  return (
    <View style={styles.identity}>
      <View style={[styles.icon, { backgroundColor: movementIconBackground(movementKind, colors) }]}>
        <Ionicons
          name={
            // A transfer only falls back to the plain swap icon when it has
            // no category of its own -- e.g. a Monthly Budget allocation
            // tagged "Investments" shows that category's icon.
            (item.category?.icon ?? (movementKind === 'transfer' ? 'swap-horizontal-outline' : 'pricetag-outline')) as any
          }
          size={18}
          color={movementAmountColor(movementKind, colors)}
        />
      </View>
      <View style={styles.details}>
        <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
        <Text style={[styles.context, { color: colors.textSecondary }]}>
          {translateCategoryName(item.category?.name, t) ??
            (movementKind === 'transfer' ? t('transactions.filters.transfer') : t('transactions.uncategorized'))}
        </Text>
        {item.is_split ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(splitExpanded ? 'transactions.split.hideBreakdown' : 'transactions.split.viewBreakdown')}
            onPress={onToggleSplit}
            style={({ pressed }) => [styles.splitRow, pressed && { opacity: 0.85 }]}
          >
            <Badge label={t('transactions.split.badge')} tone="primary" />
            <Text style={[styles.context, { color: colors.textSecondary }]}>
              {t('transactions.split.entriesCount', { count: splitCount })}
            </Text>
            <Ionicons name={splitExpanded ? 'chevron-up' : 'chevron-down'} size={13} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dateHeading: {
    width: '100%',
    paddingHorizontal: spacing(3),
    paddingTop: spacing(3),
    paddingBottom: spacing(1.5),
  },
  dateHeadingWithTotal: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateHeadingAmount: {
    flexGrow: 1.35,
    flexBasis: 0,
    alignItems: 'flex-end',
  },
  dateHeadingLabel: {
    ...textStyles.caption,
    fontFamily: typography.fontFamily.semibold,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  icon: {
    width: spacing(9),
    height: spacing(9),
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: {
    flex: 1,
    gap: spacing(0.5),
  },
  title: {
    fontWeight: typography.fontWeight.bold,
  },
  context: {
    fontSize: typography.fontSize[12],
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1),
    alignSelf: 'flex-start',
    marginTop: spacing(0.5),
  },
});
