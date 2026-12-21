import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GroupedAccountSelect } from '@/components/grouped-account-select';
import { Button, Card, Page, Section, formatCurrency, formatDate } from '@/components/migrated-page';
import { accountLabels } from '@/features/accounts/account-labels';
import { useAccountsWithBalances } from '@/features/accounts/hooks/useAccounts';
import { useHouseholdMemberDetails } from '@/features/households/hooks';
import { fromCents } from '@/features/replenishments/algorithm/money';
import { CsvMappingCard } from '@/features/transaction-import/components/CsvMappingCard';
import { ImportPreviewRowItem } from '@/features/transaction-import/components/ImportPreviewRowItem';
import { importErrorCode, useStatementImport } from '@/features/transaction-import/hooks/useStatementImport';
import { groupRowsForReview, summarizeSelection, validateImportSelection } from '@/features/transaction-import/statements/preview';
import { defaultSelectedRows, transferChoiceFor, type TransferChoices } from '@/features/transaction-import/transfer-choice';
import type { ImportPreview, TransferChoice } from '@/features/transaction-import/types';
import { useAuth } from '@/providers/AuthProvider';
import { displayCurrency } from '@/shared/lib/mask-currency';
import { usePrivacyStore } from '@/stores/privacyStore';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/typography';

const INVESTMENT_TYPES = ['investment', 'ppr'];

/** Ready rows start ticked, and own transfers whose other leg is already settled. */
const defaultSelection = (preview: ImportPreview | null) => defaultSelectedRows(preview?.rows ?? []);

async function readPdf(asset: DocumentPicker.DocumentPickerAsset): Promise<Blob> {
  if (asset.file) return asset.file;
  const response = await fetch(asset.uri);
  return response.blob();
}

async function readText(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
  if (asset.file && typeof asset.file.text === 'function') return asset.file.text();
  const response = await fetch(asset.uri);
  return response.text();
}

const isCsv = (asset: DocumentPicker.DocumentPickerAsset) => /\.csv$/i.test(asset.name) || asset.mimeType === 'text/csv';

/** Imports a bank statement (bank-specific PDF/CSV parsers, or any CSV through a column mapping) into one account, with a reviewable preview and undo. */
export default function ImportStatementScreen() {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const { householdId, profile } = useAuth();
  const accounts = useAccountsWithBalances().data ?? [];
  const members = (useHouseholdMemberDetails().data ?? []).filter((member) => member.status === 'accepted');
  const statementImport = useStatementImport({ householdId: householdId ?? '', userId: profile?.id ?? '' });
  const { preview, statement } = statementImport;

  const [accountId, setAccountId] = useState('');
  // The last picked CSV, re-read when the user maps its columns.
  const [pendingCsv, setPendingCsv] = useState<{ text: string; fileName: string } | null>(null);
  const [investmentAccountId, setInvestmentAccountId] = useState('');
  // The selection belongs to one preview; a new preview starts from its default selection.
  const [selection, setSelection] = useState<{ preview: ImportPreview | null; rows: Set<number> }>({ preview: null, rows: new Set() });
  // Transfer decisions the reviewer made, for the same preview.
  const [choices, setChoices] = useState<{ preview: ImportPreview | null; map: TransferChoices }>({ preview: null, map: new Map() });
  const [result, setResult] = useState<{ batchId: string; imported: number } | null>(null);
  const [undone, setUndone] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const selectedRows = useMemo(
    () => (selection.preview === preview ? selection.rows : defaultSelection(preview)),
    [selection, preview],
  );
  const transferChoices = useMemo(() => (choices.preview === preview ? choices.map : new Map()) as TransferChoices, [choices, preview]);
  const otherAccounts = useMemo(() => {
    const labels = accountLabels(accounts as any[], (ownerId) =>
      members.find((member) => member.userId === ownerId)?.fullName?.trim() || t('dashboard.shared'),
      (type) => t(`accounts.types.${type}`));
    return (accounts as any[]).filter((account) => account.id !== statementImport.accountId).map((account) => ({ id: account.id as string, name: labels.get(account.id) ?? account.name }));
  }, [accounts, members, statementImport.accountId, t]);

  const money = (value: number) => displayCurrency(formatCurrency(value), hideValues);
  const errorText = (code: string) => t(`statementImport.errors.${code}`, { defaultValue: t('statementImport.errors.generic') });
  const investmentAccounts = accounts.filter((account: any) => INVESTMENT_TYPES.includes(account.type) && account.id !== statementImport.accountId);
  const investmentAccountName = (accounts as any[]).find((account) => account.id === investmentAccountId)?.name ?? null;
  const summary = useMemo(() => (preview ? summarizeSelection(preview.rows, selectedRows, transferChoices) : null), [preview, selectedRows, transferChoices]);
  const check = preview && statementImport.accountId
    ? validateImportSelection({ rows: preview.rows, selectedRows, investmentAccountId: investmentAccountId || null, statementAccountId: statementImport.accountId, transferChoices })
    : null;
  const hasSelectedInvestment = !!preview?.rows.some((row) => row.candidate?.investment && selectedRows.has(row.sourceRow));

  async function chooseFile() {
    setActionError(null);
    const picked = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'], copyToCacheDirectory: true, multiple: false });
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset) return;
    setResult(null);
    setUndone(false);
    try {
      if (isCsv(asset)) {
        const text = await readText(asset);
        setPendingCsv({ text, fileName: asset.name });
        await statementImport.analyze({ csv: text, fileName: asset.name, accountId });
      } else {
        setPendingCsv(null);
        await statementImport.analyze({ file: await readPdf(asset), fileName: asset.name, accountId });
      }
    } catch (caught) {
      setActionError(importErrorCode(caught));
    }
  }

  async function confirmImport() {
    setActionError(null);
    try {
      setResult(await statementImport.confirm({ selectedRows, investmentAccountId: investmentAccountId || null, transferChoices }));
    } catch (caught) {
      setActionError(importErrorCode(caught));
    }
  }

  async function undoImport() {
    if (!result) return;
    setActionError(null);
    try {
      await statementImport.undo(result.batchId);
      setUndone(true);
    } catch (caught) {
      setActionError(importErrorCode(caught));
    }
  }

  function chooseTransfer(sourceRow: number, choice: TransferChoice) {
    setChoices({ preview, map: new Map(transferChoices).set(sourceRow, choice) });
    // Deciding that a row is a transfer means importing it.
    if (choice.kind !== 'none' && !selectedRows.has(sourceRow)) setSelection({ preview, rows: new Set(selectedRows).add(sourceRow) });
  }

  function toggle(sourceRow: number) {
    const next = new Set(selectedRows);
    if (next.has(sourceRow)) next.delete(sourceRow);
    else next.add(sourceRow);
    setSelection({ preview, rows: next });
  }

  const errorCode = actionError ?? statementImport.error;
  const textStyle = { color: colors.text };
  const mutedStyle = { color: colors.textSecondary };

  return (
    <Page title={t('statementImport.title')} subtitle={t('statementImport.subtitle')}>
      <Card>
        <GroupedAccountSelect
          label={t('statementImport.account')}
          accounts={accounts as any}
          members={members as any}
          value={accountId}
          placeholder={t('statementImport.accountPlaceholder')}
          onChange={setAccountId}
          closeLabel={t('close', { defaultValue: 'Close' })}
          sharedLabel={t('dashboard.shared')}
        />
        <View style={styles.actions}>
          <Button label={t('statementImport.chooseFile')} icon="document-attach-outline" onPress={() => void chooseFile()} disabled={!accountId || statementImport.isAnalyzing} />
        </View>
        <Text style={[styles.small, mutedStyle]}>{t('statementImport.supported')}</Text>
        {statementImport.isAnalyzing ? (
          <View style={styles.inline}>
            <ActivityIndicator color={colors.primary} />
            <Text style={mutedStyle}>{t('statementImport.analyzing')}</Text>
          </View>
        ) : null}
        {errorCode ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>{errorText(errorCode)}</Text> : null}
      </Card>

      {statementImport.csvMappingRequest && pendingCsv && !result ? (
        <CsvMappingCard
          key={pendingCsv.fileName}
          request={statementImport.csvMappingRequest}
          disabled={statementImport.isAnalyzing}
          onSubmit={(mapping) => void statementImport.analyze({ csv: pendingCsv.text, mapping, fileName: pendingCsv.fileName, accountId })}
        />
      ) : null}

      {result ? (
        <Card>
          <Text style={[styles.heading, textStyle]}>
            {undone ? t('statementImport.undone') : t('statementImport.imported', { count: result.imported })}
          </Text>
          <View style={styles.actions}>
            {!undone ? <Button variant="secondary" label={t('statementImport.undo')} onPress={() => void undoImport()} disabled={statementImport.isUndoing} /> : null}
            <Button label={t('statementImport.viewTransactions')} onPress={() => router.push('/transactions')} />
          </View>
        </Card>
      ) : null}

      {preview && statement && summary && !result ? (
        <>
          <Card>
            <Text style={[styles.heading, textStyle]}>
              {t('statementImport.overview', { bank: statement.bankName, start: formatDate(statement.periodStart), end: formatDate(statement.periodEnd) })}
            </Text>
            <View style={styles.grid}>
              {statement.openingBalance !== null ? <Stat label={t('statementImport.opening')} value={money(statement.openingBalance)} /> : null}
              {statement.closingBalance !== null ? <Stat label={t('statementImport.closing')} value={money(statement.closingBalance)} /> : null}
              <Stat label={t('statementImport.income')} value={money(fromCents(summary.incomeCents))} />
              <Stat label={t('statementImport.expenses')} value={money(fromCents(summary.expenseCents))} />
              <Stat label={t('statementImport.investments')} value={money(fromCents(summary.investmentCents))} />
              {summary.transferCents !== 0 ? <Stat label={t('statementImport.transfers')} value={money(fromCents(summary.transferCents))} /> : null}
              <Stat label={t('statementImport.net')} value={money(fromCents(summary.netCents))} />
            </View>
            <Text style={mutedStyle}>{t('statementImport.selectedCount', { selected: summary.selected, total: summary.total })}</Text>
            <Text style={[styles.small, mutedStyle]}>
              {(Object.keys(preview.counts) as (keyof typeof preview.counts)[])
                .filter((status) => preview.counts[status] > 0)
                .map((status) => `${t(`statementImport.status.${status}`)}: ${preview.counts[status]}`)
                .join(' · ')}
            </Text>
          </Card>

          {hasSelectedInvestment && investmentAccounts.length === 0 ? (
            <Card>
              <Text style={mutedStyle}>{t('statementImport.noInvestmentAccounts')}</Text>
              <View style={styles.actions}>
                <Button variant="secondary" label={t('drawer.accounts')} onPress={() => router.push('/accounts')} />
              </View>
            </Card>
          ) : null}

          {hasSelectedInvestment && investmentAccounts.length > 0 ? (
            <Card>
              <GroupedAccountSelect
                label={t('statementImport.investmentAccount')}
                accounts={investmentAccounts as any}
                members={members as any}
                value={investmentAccountId}
                placeholder={t('statementImport.investmentPlaceholder')}
                hint={t('statementImport.investmentHint')}
                onChange={setInvestmentAccountId}
                closeLabel={t('close', { defaultValue: 'Close' })}
                sharedLabel={t('dashboard.shared')}
              />
            </Card>
          ) : null}

          <Section title={t('statementImport.selectedCount', { selected: summary.selected, total: summary.total })}>
            <Card>
              {groupRowsForReview(preview.rows).map((group) => (
                <View key={group.status}>
                  <Text accessibilityRole="header" style={[mutedStyle, styles.groupHeading]}>
                    {t(`statementImport.status.${group.status}`)} · {group.rows.length}
                  </Text>
                  {group.rows.map((row) => (
                    <ImportPreviewRowItem
                      key={row.sourceRow}
                      row={row}
                      selected={selectedRows.has(row.sourceRow)}
                      onToggle={() => toggle(row.sourceRow)}
                      investmentAccountName={investmentAccountName}
                      transfer={{
                        choice: transferChoiceFor(row, transferChoices),
                        accounts: otherAccounts,
                        onChange: (choice) => chooseTransfer(row.sourceRow, choice),
                      }}
                    />
                  ))}
                </View>
              ))}
            </Card>
          </Section>

          <Card>
            {check && !check.ok ? <Text style={mutedStyle}>{t(`statementImport.reasons.${check.reason}`)}</Text> : null}
            <View style={styles.actions}>
              <Button
                label={t('statementImport.confirm', { count: summary.selected })}
                onPress={() => void confirmImport()}
                disabled={!check?.ok || statementImport.isImporting}
              />
            </View>
          </Card>
        </>
      ) : null}
    </Page>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stat}>
      <Text style={[styles.small, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  groupHeading: { fontWeight: '600', marginTop: 12, marginBottom: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2), marginTop: spacing(3) },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing(2), marginTop: spacing(3) },
  small: { fontSize: typography.fontSize[13], marginTop: spacing(2) },
  error: { marginTop: spacing(3), fontSize: typography.fontSize[14] },
  heading: { fontSize: typography.fontSize[16], fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3), marginVertical: spacing(3) },
  stat: { minWidth: 140, flexGrow: 1 },
  statValue: { fontSize: typography.fontSize[16], fontWeight: '600', fontVariant: ['tabular-nums'] },
});
