import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { Amount } from '@/components/amount';
import { DialogBackdrop } from '@/components/dialog-backdrop';
import { Button, Card, Field, Section, formatDate } from '@/components/migrated-page';
import { useToast } from '@/providers/ToastProvider';
import { accountErrorMessage } from '@/features/accounts/account-errors';
import { useAccountValuations, useSaveAccountValuation } from '@/features/accounts/hooks/useAccountValuations';
import { INVESTMENT_ACCOUNT_TYPES, investmentPerformance } from '@/features/accounts/investment-performance';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { parseAmountInput } from '@/features/transactions/utils/transaction-draft';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';

type InvestmentAccount = { id: string; name: string; type: string; is_archived?: boolean | null; current_balance?: number | null; balance?: number | null };

/** Investment accounts: money put in, the latest recorded value and the return. */
export function InvestmentsCard({ accounts }: { accounts: readonly InvestmentAccount[] }) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const { show } = useToast();
  const valuations = useAccountValuations().data ?? [];
  const saveValuation = useSaveAccountValuation();
  const [editing, setEditing] = useState<InvestmentAccount | null>(null);
  const [valueText, setValueText] = useState('');

  const investments = accounts.filter((account) => INVESTMENT_ACCOUNT_TYPES.includes(account.type) && !account.is_archived);
  if (investments.length === 0) return null;

  const parsedValue = parseAmountInput(valueText);
  const canSave = Number.isFinite(parsedValue) && parsedValue >= 0 && !saveValuation.isPending;

  async function save() {
    if (!editing || !canSave) return;
    try {
      // shortcut: a value is always recorded for today; add a date field if past values need entering.
      await saveValuation.mutateAsync({ accountId: editing.id, asOf: getLocalCalendarDate(), value: parsedValue });
      show(t('investments.saved'));
      setEditing(null);
    } catch (error) {
      show(accountErrorMessage(error, t));
    }
  }

  return (
    <Card>
      <Section title={t('investments.title')} subtitle={t('investments.subtitle')}>
        {investments.map((account) => {
          const result = investmentPerformance(
            Number(account.current_balance ?? account.balance ?? 0),
            valuations.filter((row) => row.account_id === account.id),
          );
          return (
            <View key={account.id} style={[styles.row, { borderColor: colors.border }]}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                {account.name}
              </Text>
              <View style={styles.figures}>
                <View style={styles.figure}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>{t('investments.putIn')}</Text>
                  <Amount value={result.contributed} />
                </View>
                <View style={styles.figure}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>
                    {result.asOf ? t('investments.valueAsOf', { date: formatDate(result.asOf) }) : t('investments.value')}
                  </Text>
                  {result.value === null ? (
                    <Text style={[styles.label, { color: colors.textSecondary }]}>{t('investments.noValue')}</Text>
                  ) : (
                    <Amount value={result.value} tone="invested" />
                  )}
                </View>
                <View style={styles.figure}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>{t('investments.return')}</Text>
                  {result.gain === null ? (
                    <Text style={[styles.label, { color: colors.textSecondary }]}>—</Text>
                  ) : (
                    <Amount value={result.gain} tone={result.gain < 0 ? 'expense' : 'income'} />
                  )}
                </View>
              </View>
              <Button
                variant="secondary"
                label={t('investments.updateValue')}
                onPress={() => {
                  setValueText(result.value === null ? '' : String(result.value));
                  setEditing(account);
                }}
              />
            </View>
          );
        })}
      </Section>

      <DialogBackdrop visible={editing !== null} onClose={() => setEditing(null)}>
        <View style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityViewIsModal>
          <Text style={[styles.dialogTitle, { color: colors.text }]}>{editing?.name}</Text>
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
            <Button variant="secondary" label={t('cancel')} onPress={() => setEditing(null)} />
            <Button label={saveValuation.isPending ? t('saving') : t('investments.saveValue')} onPress={() => void save()} disabled={!canSave} />
          </View>
        </View>
      </DialogBackdrop>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing(2), paddingVertical: spacing(3), borderBottomWidth: StyleSheet.hairlineWidth },
  name: { fontSize: 15, fontWeight: '600' },
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(5) },
  figure: { gap: spacing(1), minWidth: 96 },
  label: { fontSize: 13 },
  dialog: { width: '100%', maxWidth: 420, padding: spacing(5), gap: spacing(3), borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  dialogTitle: { fontSize: 17, fontWeight: '600' },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing(2) },
});
