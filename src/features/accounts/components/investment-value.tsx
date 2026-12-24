import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { Amount } from '@/components/amount';
import { DialogBackdrop } from '@/components/dialog-backdrop';
import { Button, Field, formatDate } from '@/components/migrated-page';
import { useToast } from '@/providers/ToastProvider';
import { accountErrorMessage } from '@/features/accounts/account-errors';
import { useAccountValuations, useSaveAccountValuation } from '@/features/accounts/hooks/useAccountValuations';
import { investmentPerformance } from '@/features/accounts/investment-performance';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { parseAmountInput } from '@/features/transactions/utils/transaction-draft';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';

type InvestmentAccount = { id: string; name: string; current_balance: number | null };

/** One investment account: money put in, the latest recorded value and the return. */
export function InvestmentValue({ account }: { account: InvestmentAccount }) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const { show } = useToast();
  const valuations = useAccountValuations().data ?? [];
  const saveValuation = useSaveAccountValuation();
  const [editing, setEditing] = useState(false);
  const [valueText, setValueText] = useState('');
  const result = investmentPerformance(
    Number(account.current_balance ?? 0),
    valuations.filter((row) => row.account_id === account.id),
  );

  const parsedValue = parseAmountInput(valueText);
  const canSave = Number.isFinite(parsedValue) && parsedValue >= 0 && !saveValuation.isPending;

  async function save() {
    if (!canSave) return;
    try {
      // shortcut: a value is always recorded for today; add a date field if past values need entering.
      await saveValuation.mutateAsync({ accountId: account.id, asOf: getLocalCalendarDate(), value: parsedValue });
      show(t('investments.saved'));
      setEditing(false);
    } catch (error) {
      show(accountErrorMessage(error, t));
    }
  }

  const label = [styles.label, { color: colors.textSecondary }];

  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <Text style={label}>{t('investments.putIn')}</Text>
        <Amount value={result.contributed} />
      </View>
      <View style={styles.row}>
        <Text style={label}>
          {result.asOf ? t('investments.valueAsOf', { date: formatDate(result.asOf) }) : t('investments.value')}
        </Text>
        {result.value === null ? <Text style={label}>{t('investments.noValue')}</Text> : <Amount value={result.value} tone="invested" />}
      </View>
      {result.gain === null ? null : (
        <View style={styles.row}>
          <Text style={label}>{t('investments.return')}</Text>
          <Amount value={result.gain} tone={result.gain < 0 ? 'expense' : 'income'} />
        </View>
      )}
      <Button
        variant="secondary"
        label={t('investments.updateValue')}
        onPress={() => {
          setValueText(result.value === null ? '' : String(result.value));
          setEditing(true);
        }}
      />

      <DialogBackdrop visible={editing} onClose={() => setEditing(false)}>
        <View style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityViewIsModal>
          <Text style={[styles.dialogTitle, { color: colors.text }]}>{account.name}</Text>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{t('investments.valueHint')}</Text>
          <Field
            label={t('investments.currentValue')}
            value={valueText}
            onChangeText={setValueText}
            keyboardType="decimal-pad"
            placeholder="0.00"
            autoFocus
          />
          <View style={styles.dialogActions}>
            <Button variant="secondary" label={t('cancel')} onPress={() => setEditing(false)} />
            <Button label={saveValuation.isPending ? t('saving') : t('investments.saveValue')} onPress={() => void save()} disabled={!canSave} />
          </View>
        </View>
      </DialogBackdrop>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing(2.5) },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing(2) },
  label: { fontSize: 13 },
  dialog: { width: '100%', maxWidth: 420, padding: spacing(5), gap: spacing(3), borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  dialogTitle: { fontSize: 17, fontWeight: '600' },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing(2) },
});
