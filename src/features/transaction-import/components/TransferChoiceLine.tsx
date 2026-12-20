import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatDate } from '@/components/migrated-page';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/typography';

import type { ImportPreviewRow, TransferChoice } from '../types';

export type TransferChoiceProps = {
  /** The current decision; undefined while an own-transfer row still needs one. */
  choice: TransferChoice | undefined;
  /** The household's other accounts the other leg can be on. */
  accounts: { id: string; name: string }[];
  onChange: (choice: TransferChoice) => void;
};

/**
 * Under an import row: whether it becomes one leg of a transfer between own accounts, and
 * with what (an existing row to pair with, or the account where the other leg is created).
 * "Change" opens the options inline.
 */
export function TransferChoiceLine({ row, choice, accounts, onChange }: TransferChoiceProps & { row: ImportPreviewRow }) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const match = row.transferMatch;
  const name = (id: string) => accounts.find((account) => account.id === id)?.name ?? '?';

  if (row.status === 'transfer_counterpart' && match) {
    return (
      <Text style={[styles.text, { color: colors.textSecondary }]}>
        {t('statementImport.transfer.counterpartOf', { title: match.title, account: name(match.accountId) })}
      </Text>
    );
  }

  const summary = choice === undefined
    ? t('statementImport.transfer.needsAccount')
    : choice.kind === 'pair'
      ? t('statementImport.transfer.pairs', { account: name(choice.accountId), title: match?.title ?? '', date: formatDate(match?.date) })
      : choice.kind === 'new'
        ? t('statementImport.transfer.creates', { account: name(choice.accountId) })
        : match
          ? t('statementImport.transfer.possible', { account: name(match.accountId) })
          : t('statementImport.transfer.notTransfer');
  const tone = choice === undefined ? colors.warning : choice.kind === 'none' ? colors.textSecondary : colors.text;

  const option = (key: string, label: string, active: boolean, next: TransferChoice) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => {
        onChange(next);
        setOpen(false);
      }}
      style={[styles.chip, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : 'transparent' }]}
    >
      <Text style={[styles.chipText, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.line}>
        <Text style={[styles.text, { color: tone, flex: 1 }]}>{summary}</Text>
        <Pressable accessibilityRole="button" onPress={() => setOpen(!open)} hitSlop={8}>
          <Text style={[styles.text, { color: colors.primary }]}>
            {open ? t('statementImport.transfer.close') : t('statementImport.transfer.change')}
          </Text>
        </Pressable>
      </View>
      {open ? (
        <View style={styles.options}>
          {match?.transactionId
            ? option(
                'pair',
                t('statementImport.transfer.optionPair', { title: match.title, account: name(match.accountId) }),
                choice?.kind === 'pair',
                { kind: 'pair', transactionId: match.transactionId, accountId: match.accountId },
              )
            : null}
          {accounts.map((account) =>
            option(
              `new-${account.id}`,
              t('statementImport.transfer.optionNew', { account: account.name }),
              choice?.kind === 'new' && choice.accountId === account.id,
              { kind: 'new', accountId: account.id },
            ),
          )}
          {option('none', t('statementImport.transfer.optionNone'), choice?.kind === 'none', { kind: 'none' })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing(1) },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing(2) },
  text: { fontSize: typography.fontSize[13] },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1) },
  chip: { paddingHorizontal: spacing(2), paddingVertical: spacing(1), borderRadius: radius.md, borderWidth: 1 },
  chipText: { fontSize: typography.fontSize[13] },
});
