import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Pill } from '@/components/migrated-page';
import { SegmentedControl } from '@/components/segmented-control';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/typography';

import type { CsvMapping, CsvMappingRequest } from '../hooks/useStatementImport';

type Field = 'date' | 'title' | 'amount' | 'debit' | 'credit';
type MoneyMode = 'amount' | 'split';
type NumberFormat = 'comma' | 'dot';
type DateOrder = 'dmy' | 'mdy';

/** Asks which columns of an unknown CSV hold the date, description and money, and how numbers and dates are written. */
export function CsvMappingCard({ request, onSubmit, disabled }: { request: CsvMappingRequest; onSubmit: (mapping: CsvMapping) => void; disabled?: boolean }) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const { suggestion, headers, sample } = request;
  const [columns, setColumns] = useState<Partial<Record<Field, string>>>({
    date: suggestion.date, title: suggestion.title, amount: suggestion.amount, debit: suggestion.debit, credit: suggestion.credit,
  });
  const [moneyMode, setMoneyMode] = useState<MoneyMode>(!suggestion.amount && (suggestion.debit || suggestion.credit) ? 'split' : 'amount');
  const [numberFormat, setNumberFormat] = useState<NumberFormat>(() => (/\d,\d{2}$/.test(sample[suggestion.amount ?? suggestion.debit ?? suggestion.credit ?? ''] ?? '') ? 'comma' : 'dot'));
  const [dateOrder, setDateOrder] = useState<DateOrder>('dmy');

  const fields: Field[] = moneyMode === 'amount' ? ['date', 'title', 'amount'] : ['date', 'title', 'debit', 'credit'];
  const complete = !!columns.date && !!columns.title && (moneyMode === 'amount' ? !!columns.amount : !!columns.debit && !!columns.credit);

  function submit() {
    if (!complete) return;
    onSubmit({
      columns: moneyMode === 'amount'
        ? { date: columns.date!, title: columns.title!, amount: columns.amount! }
        : { date: columns.date!, title: columns.title!, debit: columns.debit!, credit: columns.credit! },
      locale: { locale: numberFormat === 'comma' ? 'pt-PT' : 'en-GB', dateOrder },
    });
  }

  return (
    <Card>
      <Text style={[styles.heading, { color: colors.text }]}>{t('statementImport.mapping.title')}</Text>
      <Text style={[styles.small, { color: colors.textSecondary }]}>{t('statementImport.mapping.intro')}</Text>
      <View style={styles.block}>
        <SegmentedControl
          accessibilityLabel={t('statementImport.mapping.moneyMode')}
          options={[{ value: 'amount', label: t('statementImport.mapping.oneAmount') }, { value: 'split', label: t('statementImport.mapping.debitCredit') }]}
          value={moneyMode}
          onChange={setMoneyMode}
        />
      </View>
      {fields.map((field) => (
        <View key={field} style={styles.block}>
          <Text style={[styles.label, { color: colors.text }]}>{t(`statementImport.mapping.fields.${field}`)}</Text>
          <View style={styles.pills}>
            {headers.map((header) => (
              <Pill key={header} label={header} active={columns[field] === header} onPress={() => setColumns({ ...columns, [field]: header })} />
            ))}
          </View>
          {columns[field] ? (
            <Text style={[styles.small, { color: colors.textSecondary }]}>
              {t('statementImport.mapping.example', { value: sample[columns[field]!] || '—' })}
            </Text>
          ) : null}
        </View>
      ))}
      <View style={styles.block}>
        <Text style={[styles.label, { color: colors.text }]}>{t('statementImport.mapping.numberFormat')}</Text>
        <SegmentedControl
          accessibilityLabel={t('statementImport.mapping.numberFormat')}
          options={[{ value: 'comma', label: '1.234,56' }, { value: 'dot', label: '1,234.56' }]}
          value={numberFormat}
          onChange={setNumberFormat}
        />
      </View>
      <View style={styles.block}>
        <Text style={[styles.label, { color: colors.text }]}>{t('statementImport.mapping.dateOrder')}</Text>
        <SegmentedControl
          accessibilityLabel={t('statementImport.mapping.dateOrder')}
          options={[{ value: 'dmy', label: t('statementImport.mapping.dmy') }, { value: 'mdy', label: t('statementImport.mapping.mdy') }]}
          value={dateOrder}
          onChange={setDateOrder}
        />
      </View>
      <View style={styles.block}>
        <Button label={t('statementImport.mapping.continue')} onPress={submit} disabled={!complete || disabled} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: typography.fontSize[16], fontWeight: '600' },
  label: { fontSize: typography.fontSize[14], fontWeight: '600', marginBottom: spacing(2) },
  small: { fontSize: typography.fontSize[13], marginTop: spacing(2) },
  block: { marginTop: spacing(4) },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
});
