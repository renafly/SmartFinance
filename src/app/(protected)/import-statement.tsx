import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GroupedAccountSelect } from '@/components/grouped-account-select';
import { Button, Card, Field, Page, Section, formatCurrency, formatDate } from '@/components/migrated-page';
import { CategoryPicker } from '@/components/category-picker';
import { accountLabels } from '@/features/accounts/account-labels';
import { useAccountsWithBalances } from '@/features/accounts/hooks/useAccounts';
import { useHouseholdMemberDetails } from '@/features/households/hooks';
import { useCategories } from '@/features/categories/hooks/useCategories';
import { fromCents } from '@/features/replenishments/algorithm/money';
import { CsvMappingCard } from '@/features/transaction-import/components/CsvMappingCard';
import { ImportPreviewRowItem } from '@/features/transaction-import/components/ImportPreviewRowItem';
import { importErrorCode, useStatementImport, type RowEdit } from '@/features/transaction-import/hooks/useStatementImport';
import { groupRowsForReview, summarizeSelection, validateImportSelection } from '@/features/transaction-import/statements/preview';
import { defaultSelectedRows, transferChoiceFor, type TransferChoices } from '@/features/transaction-import/transfer-choice';
import type { ImportPreview, TransferChoice } from '@/features/transaction-import/types';
import { useAuth } from '@/providers/AuthProvider';
import { transactionAutomationService } from '@/features/transactions/automation/service';
import type { LearnedRuleInput } from '@/features/transactions/automation/learned-rules';
import { AiSuggestionCard } from '@/features/transaction-intelligence/components/AiSuggestionCard';
import { useAiEnrichment } from '@/features/transaction-intelligence/hooks/useAiEnrichment';
import {
  isGenericTransactionTitle,
  stableAiItemId,
  type AiEnrichmentItem,
  type AiSuggestion,
} from '@/features/transaction-intelligence/service';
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
  const [result, setResult] = useState<{ batchId: string; imported: number; bankDescriptionsFailed?: boolean } | null>(null);
  const [undone, setUndone] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acceptedAiState, setAcceptedAiState] = useState<{
    preview: ImportPreview | null;
    bySourceRow: Record<number, AiSuggestion[]>;
  }>({ preview: null, bySourceRow: {} });
  const [dismissedAiState, setDismissedAiState] = useState<{
    preview: ImportPreview | null;
    keys: Set<string>;
  }>({ preview: null, keys: new Set() });
  const [editState, setEditState] = useState<{ preview: ImportPreview | null; byRow: Record<number, RowEdit> }>({
    preview: null,
    byRow: {},
  });
  const [editingRow, setEditingRow] = useState<number | null>(null);
  const rowEdits = editState.preview === preview ? editState.byRow : {};
  function editRow(sourceRow: number, change: RowEdit) {
    setEditState((current) => ({
      preview,
      byRow: {
        ...(current.preview === preview ? current.byRow : {}),
        [sourceRow]: { ...(current.preview === preview ? current.byRow[sourceRow] : undefined), ...change },
      },
    }));
  }

  const expenseCategories = useCategories('expense').data ?? [];
  const incomeCategories = useCategories('income').data ?? [];
  const aiCategories = useMemo(
    () => [
      ...expenseCategories.map((category) => ({ id: category.id, name: category.name, type: 'expense' as const })),
      ...incomeCategories.map((category) => ({ id: category.id, name: category.name, type: 'income' as const })),
    ],
    [expenseCategories, incomeCategories],
  );
  const aiItems = useMemo<AiEnrichmentItem[]>(() => {
    if (!preview || !statement) return [];
    const accountType = accounts.find((account: any) => account.id === statementImport.accountId)?.type ?? 'bank';
    return preview.rows.flatMap((row) => {
      if (!row.candidate || !['ready', 'own_transfer', 'probable_duplicate'].includes(row.status)) return [];
      return [{
        id: stableAiItemId(`${householdId}:${statementImport.accountId}:${statement.parserId}:${row.sourceRow}`),
        title: row.candidate.title,
        direction: row.candidate.type,
        amount: row.candidate.amount,
        date: row.candidate.transactionDate,
        accountType,
        categoryId: row.candidate.categoryId,
        genericTitle: isGenericTransactionTitle(row.candidate.title),
        ephemeral: true,
      }];
    });
  }, [accounts, householdId, preview, statement, statementImport.accountId]);
  const ai = useAiEnrichment({
    householdId,
    userId: profile?.id,
    items: aiItems,
    categories: aiCategories,
    enabled: !!preview && !statementImport.isAnalyzing,
  });
  const aiSourceRowById = useMemo(() => {
    const result = new Map<string, number>();
    for (const row of preview?.rows ?? []) {
      if (!row.candidate || !statement) continue;
      result.set(
        stableAiItemId(`${householdId}:${statementImport.accountId}:${statement.parserId}:${row.sourceRow}`),
        row.sourceRow,
      );
    }
    return result;
  }, [householdId, preview, statement, statementImport.accountId]);
  const aiSuggestionsBySourceRow = useMemo(() => {
    const grouped = new Map<number, AiSuggestion[]>();
    for (const suggestion of ai.suggestions) {
      const sourceRow = aiSourceRowById.get(suggestion.transactionId);
      if (sourceRow === undefined) continue;
      grouped.set(sourceRow, [...(grouped.get(sourceRow) ?? []), suggestion]);
    }
    return grouped;
  }, [ai.suggestions, aiSourceRowById]);
  const acceptedAiSuggestions = acceptedAiState.preview === preview ? acceptedAiState.bySourceRow : {};
  const dismissedAiSuggestions = dismissedAiState.preview === preview ? dismissedAiState.keys : new Set<string>();
  const categoryNameById = useMemo(
    () => new Map(aiCategories.map((category) => [category.id, category.name])),
    [aiCategories],
  );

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
      const confirmed = await statementImport.confirm({
        selectedRows,
        investmentAccountId: investmentAccountId || null,
        transferChoices,
        aiSuggestions: acceptedAiSuggestions,
        edits: rowEdits,
      });
      setResult(confirmed);
      learnAcceptedCategories();
    } catch (caught) {
      setActionError(importErrorCode(caught));
    }
  }

  // Remember accepted AI categories as rules so the same merchant needs no AI next time.
  function learnAcceptedCategories() {
    if (!householdId || !profile?.id || !preview || !statement) return;
    const inputs: LearnedRuleInput[] = [];
    for (const row of preview.rows) {
      if (!row.candidate || !selectedRows.has(row.sourceRow)) continue;
      const edited = rowEdits[row.sourceRow]?.categoryId;
      const categoryId = typeof edited === 'string'
        ? edited
        : edited === null
          ? undefined
          : (acceptedAiSuggestions[row.sourceRow] ?? []).find((suggestion) => suggestion.kind === 'category')?.payload.category_id;
      const originalTitle = statement.rows.find((source) => source.sourceRow === row.sourceRow)?.title;
      if (typeof categoryId !== 'string' || !originalTitle) continue;
      inputs.push({ title: originalTitle, type: row.candidate.type, categoryId });
    }
    void transactionAutomationService
      .learnCategoryRules(householdId, profile.id, inputs)
      .catch(() => undefined);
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
          {result.bankDescriptionsFailed && !undone ? (
            <Text accessibilityRole="alert" style={[styles.small, { color: colors.destructive }]}>
              {t('statementImport.bankDescriptionNotSaved')}
            </Text>
          ) : null}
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
            {statementImport.fileName ? (
              <Text style={mutedStyle}>{t('statementImport.file', { name: statementImport.fileName })}</Text>
            ) : null}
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
            {ai.isLoading ? <Text style={mutedStyle}>{t('transactionIntelligence.suggestions.loading')}</Text> : null}
            {ai.isError ? <Text accessibilityRole="alert" style={mutedStyle}>{t('transactionIntelligence.suggestions.unavailable')}</Text> : null}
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
                  {group.rows.map((row) => {
                    const accepted = acceptedAiSuggestions[row.sourceRow] ?? [];
                    const acceptedDescription = accepted.find((suggestion) => suggestion.kind === 'description');
                    const acceptedCategory = accepted.find((suggestion) => suggestion.kind === 'category');
                    const candidate = row.candidate ? { ...row.candidate } : null;
                    if (candidate && acceptedDescription) {
                      candidate.title = String(acceptedDescription.payload.description ?? candidate.title);
                    }
                    if (candidate && acceptedCategory && typeof acceptedCategory.payload.category_id === 'string') {
                      candidate.categoryId = acceptedCategory.payload.category_id;
                      candidate.categoryName = categoryNameById.get(candidate.categoryId) ?? null;
                    }
                    const rowEdit = rowEdits[row.sourceRow];
                    if (candidate && rowEdit?.title?.trim()) candidate.title = rowEdit.title.trim();
                    if (candidate && rowEdit && rowEdit.categoryId !== undefined) {
                      candidate.categoryId = rowEdit.categoryId;
                      candidate.categoryName = rowEdit.categoryId ? categoryNameById.get(rowEdit.categoryId) ?? null : null;
                    }
                    const displayedRow = candidate ? { ...row, candidate } : row;
                    const visibleSuggestions = (aiSuggestionsBySourceRow.get(row.sourceRow) ?? []).filter(
                      (suggestion) => !accepted.some((current) => current.kind === suggestion.kind)
                        && !dismissedAiSuggestions.has(`${row.sourceRow}:${suggestion.kind}`),
                    );
                    const originalTitle = statement?.rows.find((source) => source.sourceRow === row.sourceRow)?.title;
                    const titleChanged = !!candidate && !!originalTitle && candidate.title !== originalTitle;
                    const editing = editingRow === row.sourceRow && !!candidate;
                    const categoryOptions = candidate?.type === 'income' ? incomeCategories : expenseCategories;
                    return (
                      <View key={row.sourceRow}>
                        <ImportPreviewRowItem
                          row={displayedRow}
                          selected={selectedRows.has(row.sourceRow)}
                          onToggle={() => toggle(row.sourceRow)}
                          investmentAccountName={investmentAccountName}
                          transfer={{
                            choice: transferChoiceFor(row, transferChoices),
                            accounts: otherAccounts,
                            onChange: (choice) => chooseTransfer(row.sourceRow, choice),
                          }}
                        />
                        {titleChanged ? (
                          <Text style={[styles.small, mutedStyle]}>
                            {t('transactions.originalBankText')}: {originalTitle}
                          </Text>
                        ) : null}
                        {candidate ? (
                          <View style={styles.editRow}>
                            <Button
                              label={editing ? t('statementImport.edit.close') : t('statementImport.edit.open')}
                              variant="secondary"
                              icon={editing ? 'checkmark' : 'create-outline'}
                              onPress={() => setEditingRow(editing ? null : row.sourceRow)}
                            />
                          </View>
                        ) : null}
                        {editing && candidate ? (
                          <View style={styles.editPanel}>
                            <Field
                              label={t('statementImport.edit.name')}
                              value={rowEdit?.title ?? candidate.title}
                              onChangeText={(text) => editRow(row.sourceRow, { title: text })}
                            />
                            <CategoryPicker
                              label={t('statementImport.edit.category')}
                              placeholder={t('statementImport.edit.noCategory')}
                              clearLabel={t('statementImport.edit.noCategory')}
                              categories={categoryOptions as any[]}
                              selectedId={candidate.categoryId}
                              onChange={(id) => editRow(row.sourceRow, { categoryId: id })}
                            />
                            <Text style={[styles.small, mutedStyle]}>{t('statementImport.edit.keptAsOriginal')}</Text>
                          </View>
                        ) : null}
                        {visibleSuggestions.map((suggestion) => (
                          <AiSuggestionCard
                            key={`${row.sourceRow}:${suggestion.kind}`}
                            suggestion={suggestion}
                            categoryName={typeof suggestion.payload.category_id === 'string' ? categoryNameById.get(suggestion.payload.category_id) : null}
                            onAccept={() => setAcceptedAiState((current) => ({
                              preview,
                              bySourceRow: {
                                ...(current.preview === preview ? current.bySourceRow : {}),
                                [row.sourceRow]: [
                                  ...((current.preview === preview ? current.bySourceRow[row.sourceRow] : []) ?? [])
                                    .filter((entry) => entry.kind !== suggestion.kind),
                                  suggestion,
                                ],
                              },
                            }))}
                            onReject={() => setDismissedAiState((current) => ({
                              preview,
                              keys: new Set([
                                ...(current.preview === preview ? current.keys : []),
                                `${row.sourceRow}:${suggestion.kind}`,
                              ]),
                            }))}
                          />
                        ))}
                      </View>
                    );
                  })}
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
  editRow: { alignItems: 'flex-start', marginTop: spacing(2) },
  editPanel: { gap: spacing(3), marginTop: spacing(2) },
  error: { marginTop: spacing(3), fontSize: typography.fontSize[14] },
  heading: { fontSize: typography.fontSize[16], fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3), marginVertical: spacing(3) },
  stat: { minWidth: 140, flexGrow: 1 },
  statValue: { fontSize: typography.fontSize[16], fontWeight: '600', fontVariant: ['tabular-nums'] },
});
