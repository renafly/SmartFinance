import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatCurrency, formatDate } from '@/components/migrated-page';
import { displayCurrency } from '@/shared/lib/mask-currency';
import { usePrivacyStore } from '@/stores/privacyStore';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/typography';

import { hasTransferHint } from '../preview';
import type { ImportPreviewRow } from '../types';
import { TransferChoiceLine, type TransferChoiceProps } from './TransferChoiceLine';

const LOCKED = new Set<ImportPreviewRow['status']>(['exact_duplicate', 'reposition', 'invalid']);

type Props = {
  row: ImportPreviewRow;
  selected: boolean;
  onToggle: () => void;
  /** Name of the chosen investment account, shown on ETF rows. */
  investmentAccountName: string | null;
  /** Own-account transfer decision for this row; omit where the screen offers none. */
  transfer?: TransferChoiceProps;
};

/** One statement row in the import preview: checkbox, date, title, kind, amount, status and why. */
export function ImportPreviewRowItem({ row, selected, onToggle, investmentAccountName, transfer }: Props) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const candidate = row.candidate;
  const locked = LOCKED.has(row.status);
  const checked = selected && !locked;
  const status = t(`statementImport.status.${row.status}`);
  const amount = candidate ? displayCurrency(formatCurrency(candidate.amount), hideValues) : '';

  const transferAccountId = transfer?.choice && transfer.choice.kind !== 'none' ? transfer.choice.accountId : null;
  const asTransfer = !!candidate && (candidate.investment || !!transferAccountId);
  const account = candidate?.investment
    ? investmentAccountName ?? t('statementImport.kind.anInvestmentAccount')
    : transfer?.accounts.find((a) => a.id === transferAccountId)?.name ?? '';
  const kind = !candidate
    ? null
    : asTransfer
      ? t(candidate.type === 'income' ? 'statementImport.kind.transferFrom' : 'statementImport.kind.transferTo', { account })
      : t(candidate.type === 'income' ? 'statementImport.kind.income' : 'statementImport.kind.expense');
  // Transfers (investments included): neutral colour and no sign, so they never read as income or spending.
  const amountText = !candidate || asTransfer ? amount : `${candidate.type === 'income' ? '+' : '−'}${amount}`;
  const amountColor = !candidate || asTransfer
    ? colors.text
    : candidate.type === 'income' ? colors.financialPositive : colors.financialNegative;

  const reason = row.status === 'invalid'
    ? t('statementImport.invalidLine', { line: row.sourceRow, errors: row.errors.map((code) => t(`statementImport.rowErrors.${code}`, { defaultValue: code })).join(', ') })
    : row.status === 'reposition' && row.matchedReposition
    ? row.matchedReposition.runTitle
      ? t('statementImport.coveredByRun', { title: row.matchedReposition.runTitle })
      : t('statementImport.coveredOn', { date: formatDate(row.matchedReposition.confirmedAt) })
    : (row.status === 'probable_duplicate' || row.status === 'exact_duplicate') && row.matchedTransaction
      ? t('statementImport.matched', {
          title: row.matchedTransaction.title,
          date: formatDate(row.matchedTransaction.date),
          amount: displayCurrency(formatCurrency(row.matchedTransaction.amount), hideValues),
        })
      : null;
  const badgeTone = row.status === 'ready'
    ? { backgroundColor: colors.successSoft, color: colors.success }
    : locked
      ? { backgroundColor: colors.surfaceMuted, color: colors.textSecondary }
      : { backgroundColor: colors.warningSoft, color: colors.warning };

  return (
    <View style={[styles.row, { borderColor: colors.border }]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked, disabled: locked }}
        accessibilityLabel={t('statementImport.rowLabel', { title: candidate?.title ?? '', amount: amountText, status })}
        disabled={locked}
        onPress={onToggle}
        hitSlop={8}
        style={styles.checkbox}
      >
        <Ionicons
          name={checked ? 'checkbox' : 'square-outline'}
          size={22}
          color={locked ? colors.muted : checked ? colors.primary : colors.textSecondary}
        />
      </Pressable>
      <View style={styles.body}>
        <View style={styles.line}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{candidate?.title ?? '—'}</Text>
          <Text testID="import-row-amount" style={[styles.amount, { color: amountColor }]}>{amountText}</Text>
        </View>
        <View style={styles.metaLine}>
          {candidate ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{formatDate(candidate.transactionDate)}</Text> : null}
          {kind ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{kind}</Text> : null}
          {candidate?.categoryName && !asTransfer ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{candidate.categoryName}</Text> : null}
        </View>
        <View style={styles.line}>
          <Text style={[styles.badge, badgeTone]}>{status}</Text>
        </View>
        {reason ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{reason}</Text> : null}
        {transfer && candidate && !candidate.investment && !locked && (
          row.transferMatch || row.status === 'own_transfer' || row.status === 'transfer_counterpart'
          || (transfer.choice && transfer.choice.kind !== 'none') || hasTransferHint(candidate.title)
        ) ? (
          <TransferChoiceLine row={row} {...transfer} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing(3), paddingVertical: spacing(3), borderBottomWidth: StyleSheet.hairlineWidth },
  checkbox: { paddingTop: 2 },
  body: { flex: 1, gap: spacing(1) },
  line: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing(2) },
  title: { flex: 1, fontSize: typography.fontSize[15], fontWeight: '600' },
  amount: { fontSize: typography.fontSize[15], fontWeight: '600', fontVariant: ['tabular-nums'] },
  metaLine: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing(2) },
  meta: { fontSize: typography.fontSize[13] },
  badge: { fontSize: typography.fontSize[12], fontWeight: '600', paddingHorizontal: spacing(2), paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
});
