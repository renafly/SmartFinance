import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CategoryPicker, type CategoryPickerCategory } from '@/components/category-picker';
import { GroupedAccountSelect } from '@/components/grouped-account-select';
import { EmptyState } from '@/components/data-surface';
import { Button, Card, Page, Section } from '@/components/migrated-page';
import { SkeletonRows } from '@/components/skeleton';
import { useAccounts } from '@/features/accounts/hooks/useAccounts';
import { useCategories } from '@/features/categories/hooks/useCategories';
import { useHouseholdMemberDetails } from '@/features/households/hooks';
import { CaptureSetupCard } from '@/features/notification-capture/components/CaptureSetupCard';
import { useNotificationInbox } from '@/features/notification-capture/hooks/useNotificationInbox';
import { accountKey } from '@/features/notification-capture/candidates';
import { notificationParsers } from '@/features/notification-capture/registry';
import type { PendingCapture } from '@/features/notification-capture/types';
import { TagPicker } from '@/features/tags/components/tag-picker';
import { ImportPreviewRowItem } from '@/features/transaction-import/components/ImportPreviewRowItem';
import { importErrorCode } from '@/features/transaction-import/hooks/useStatementImport';
import { defaultSelectedRows, defaultTransferChoice } from '@/features/transaction-import/transfer-choice';
import type { TransferChoice } from '@/features/transaction-import/types';
import { AiSuggestionCard } from '@/features/transaction-intelligence/components/AiSuggestionCard';
import { useAiEnrichment } from '@/features/transaction-intelligence/hooks/useAiEnrichment';
import type { AiEnrichmentItem, AiSuggestion } from '@/features/transaction-intelligence/service';
import { useAuth } from '@/providers/AuthProvider';
import { useDialog } from '@/providers/ModalProvider';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/typography';

import { NotificationCapture } from '../../../modules/kintally-notification-capture/src';

const LOCKED = ['exact_duplicate', 'reposition', 'invalid'];

/** Review and confirm card payments captured from bank notifications (Android). */
export default function NotificationInboxScreen() {
  const { t } = useTranslation('common');
  if (Platform.OS !== 'android' || !NotificationCapture) {
    return (
      <Page title={t('notificationInbox.title')} subtitle={t('notificationInbox.subtitle')}>
        <EmptyState icon="phone-portrait-outline" title={t('notificationInbox.androidOnly')} />
      </Page>
    );
  }
  return <Inbox />;
}

// Exported for tests: the default export gates on Android + the native module.
export function Inbox() {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const dialog = useDialog();
  const { householdId, profile } = useAuth();
  const allAccounts = useAccounts().data ?? [];
  const members = (useHouseholdMemberDetails().data ?? []).filter((member) => member.status === 'accepted');
  // Personal accounts of other members are never offered (ownership is enforced in app flows).
  const accounts = useMemo(
    () => allAccounts.filter((account) => !account.owner_profile_id || account.owner_profile_id === profile?.id),
    [allAccounts, profile?.id],
  );
  const inbox = useNotificationInbox({ householdId: householdId ?? '', userId: profile?.id ?? '', accounts });
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  // Transfer decisions by notification id; absent means the row's default.
  const [transferChoices, setTransferChoices] = useState<Record<string, TransferChoice>>({});
  const [result, setResult] = useState<
    { batchId: string; imported: number; ids: string[]; taggedTransactionIds: string[]; tagsFailed: boolean; bankDescriptionsFailed: boolean; undone: boolean } | null
  >(null);
  const expenseCategories = useCategories('expense').data ?? [];
  const incomeCategories = useCategories('income').data ?? [];
  const [error, setError] = useState<string | null>(null);
  const [acceptedAiSuggestions, setAcceptedAiSuggestions] = useState<Record<string, AiSuggestion[]>>({});
  const [dismissedAiSuggestions, setDismissedAiSuggestions] = useState<Set<string>>(() => new Set());

  const aiCategories = useMemo(
    () => [
      ...expenseCategories.map((category) => ({ id: category.id, name: category.name, type: 'expense' as const })),
      ...incomeCategories.map((category) => ({ id: category.id, name: category.name, type: 'income' as const })),
    ],
    [expenseCategories, incomeCategories],
  );
  const aiItems = useMemo<AiEnrichmentItem[]>(
    () => inbox.inbox.groups.flatMap((group) => group.items.flatMap((item, index) => {
      const candidate = group.rows[index]?.candidate;
      if (!candidate) return [];
      const account = accounts.find((value) => value.id === group.accountId);
      return [{
        id: item.id,
        title: candidate.title,
        direction: candidate.type,
        amount: candidate.amount,
        date: candidate.transactionDate,
        accountType: account?.type ?? 'bank',
        categoryId: candidate.categoryId,
        manualCategoryOverride: item.categoryOverride !== undefined,
        genericTitle: !!item.genericTitle,
      }];
    })),
    [inbox.inbox.groups, accounts],
  );
  const ai = useAiEnrichment({
    householdId,
    userId: profile?.id,
    items: aiItems,
    categories: aiCategories,
    enabled: !inbox.isLoading,
  });
  const aiSuggestionsByItemId = useMemo(() => {
    const grouped = new Map<string, AiSuggestion[]>();
    for (const suggestion of ai.suggestions) {
      grouped.set(suggestion.transactionId, [...(grouped.get(suggestion.transactionId) ?? []), suggestion]);
    }
    return grouped;
  }, [ai.suggestions]);
  const categoryNameById = useMemo(
    () => new Map(aiCategories.map((category) => [category.id, category.name])),
    [aiCategories],
  );

  // Notification access is granted in Android Settings; re-read the log and status when the user comes back.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') inbox.sync();
    });
    return () => subscription.remove();
  }, [inbox.sync]);

  const muted = { color: colors.textSecondary };
  const accountName = (id: string) => accounts.find((account) => account.id === id)?.name ?? '';
  const labelFor = (key: string) => {
    const [pkg, ref] = key.split('#');
    const bank = notificationParsers.find((parser) => parser.packages.includes(pkg))?.label ?? pkg;
    return ref ? `${bank} …${ref}` : bank;
  };
  // One selector per bank + account digits seen, plus any bank-wide mapping already made.
  const mappingKeys = [...new Set([...Object.keys(inbox.accounts), ...inbox.pending.map(accountKey)])].sort();
  const errorText = (code: string) => t(`statementImport.errors.${code}`, { defaultValue: t('statementImport.errors.generic') });

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(importErrorCode(caught));
    }
  }

  return (
    <Page title={t('notificationInbox.title')} subtitle={t('notificationInbox.subtitle')}>
      <CaptureSetupCard
        capture={NotificationCapture!}
        consented={inbox.state.consentAt !== null}
        onConsent={inbox.consent}
        onTurnOff={inbox.turnOff}
        parsers={notificationParsers}
      />

      {inbox.state.consentAt !== null && mappingKeys.length > 0 ? (
        <Card>
          <Section title={t('notificationInbox.accountsTitle')} subtitle={t('notificationInbox.accountsHint')}>
            {mappingKeys.map((key) => (
              <GroupedAccountSelect
                key={key}
                label={labelFor(key)}
                accounts={accounts as any}
                members={members as any}
                value={inbox.accounts[key] ?? ''}
                placeholder={t('notificationInbox.accountPlaceholder')}
                onChange={(accountId: string) => void run(async () => {
                  await inbox.mapAccount(key, accountId);
                })}
                closeLabel={t('close', { defaultValue: 'Close' })}
                sharedLabel={t('dashboard.shared')}
              />
            ))}
            {inbox.inbox.unmapped.length > 0 ? (
              <Text style={[styles.small, muted]}>{t('notificationInbox.needsAccount', { count: inbox.inbox.unmapped.length })}</Text>
            ) : null}
          </Section>
        </Card>
      ) : null}

      {result ? (
        <Card>
          <Text style={[styles.heading, { color: colors.text }]}>
            {result.undone ? t('notificationInbox.undone') : t('notificationInbox.imported', { count: result.imported })}
          </Text>
          {result.tagsFailed && !result.undone ? (
            <Text accessibilityRole="alert" style={[styles.small, { color: colors.destructive }]}>{t('notificationInbox.tagsNotApplied')}</Text>
          ) : null}
          {result.bankDescriptionsFailed && !result.undone ? (
            <Text accessibilityRole="alert" style={[styles.small, { color: colors.destructive }]}>{t('notificationInbox.bankDescriptionNotSaved')}</Text>
          ) : null}
          <View style={styles.row}>
            {!result.undone ? (
              <Button
                variant="secondary"
                label={t('notificationInbox.undo')}
                disabled={inbox.isUndoing}
                onPress={() => void run(async () => {
                  await inbox.undo({ batchId: result.batchId, ids: result.ids, taggedTransactionIds: result.taggedTransactionIds });
                  setResult({ ...result, undone: true });
                })}
              />
            ) : null}
            <Button label={t('statementImport.viewTransactions')} onPress={() => router.push('/transactions')} />
          </View>
        </Card>
      ) : null}

      {error ? <Text accessibilityRole="alert" style={[styles.small, { color: colors.destructive }]}>{errorText(error)}</Text> : null}
      {ai.isLoading ? (
        <Text style={[styles.small, muted]}>{t('transactionIntelligence.suggestions.loading')}</Text>
      ) : null}
      {ai.isError ? (
        <Text accessibilityRole="alert" style={[styles.small, muted]}>{t('transactionIntelligence.suggestions.unavailable')}</Text>
      ) : null}

      {inbox.isLoading ? <SkeletonRows count={3} rowHeight={72} label={t('notificationInbox.title')} /> : null}

      {inbox.state.consentAt !== null && !inbox.isLoading && inbox.inbox.groups.length === 0 ? (
        <EmptyState icon="notifications-outline" title={t('notificationInbox.empty')} />
      ) : null}

      {inbox.inbox.groups.map((group) => {
        const isSelected = (index: number) => {
          const row = group.rows[index];
          return !LOCKED.includes(row.status) && (picked[group.items[index].id] ?? defaultSelectedRows([row]).size > 0);
        };
        const choiceFor = (index: number) => transferChoices[group.items[index].id] ?? defaultTransferChoice(group.rows[index]);
        const otherAccounts = accounts.filter((account) => account.id !== group.accountId).map((account) => ({ id: account.id, name: account.name }));
        const selectedIds = group.items.filter((_, index) => isSelected(index)).map((item) => item.id);
        // Rows that can never be imported (already imported, other currency) are cleared with the selection.
        const dismissIds = group.items.filter((_, index) => isSelected(index) || LOCKED.includes(group.rows[index].status)).map((item) => item.id);
        return (
          <Section key={group.accountId} title={accountName(group.accountId)}>
            <Card>
              {group.rows.map((row, index) => (
                    <View key={group.items[index].id}>
                      {(() => {
                        const item = group.items[index];
                        const accepted = acceptedAiSuggestions[item.id] ?? [];
                        const acceptedDescription = accepted.find((suggestion) => suggestion.kind === 'description');
                        const acceptedCategory = accepted.find((suggestion) => suggestion.kind === 'category');
                        const displayedRow = acceptedDescription && row.candidate
                          ? { ...row, candidate: { ...row.candidate, title: String(acceptedDescription.payload.description ?? row.candidate.title) } }
                          : row;
                        const visibleSuggestions = (aiSuggestionsByItemId.get(item.id) ?? []).filter(
                          (suggestion) => !accepted.some((current) => current.kind === suggestion.kind)
                            && !dismissedAiSuggestions.has(`${item.id}:${suggestion.kind}`),
                        );
                        return (
                          <>
                  <ImportPreviewRowItem
                        row={displayedRow}
                    selected={isSelected(index)}
                    onToggle={() => setPicked({ ...picked, [group.items[index].id]: !isSelected(index) })}
                    investmentAccountName={null}
                    transfer={{
                      choice: choiceFor(index),
                      accounts: otherAccounts,
                      onChange: (choice) => {
                        setTransferChoices({ ...transferChoices, [group.items[index].id]: choice });
                        // Deciding that a row is a transfer means importing it.
                        if (choice.kind !== 'none') setPicked({ ...picked, [group.items[index].id]: true });
                      },
                    }}
                  />
                  {!LOCKED.includes(row.status) ? (
                    <RowReview
                      item={group.items[index]}
                      categoryId={
                        typeof acceptedCategory?.payload.category_id === 'string'
                          ? acceptedCategory.payload.category_id
                          : row.candidate?.categoryId ?? null
                      }
                      categories={(group.items[index].direction === 'in' ? incomeCategories : expenseCategories) as CategoryPickerCategory[]}
                      onCategory={(categoryId) => void run(async () => { await inbox.setCategory(group.items[index].id, categoryId); })}
                      onTags={(tagIds) => void run(async () => { await inbox.setTags(group.items[index].id, tagIds); })}
                    />
                  ) : null}
                  {acceptedDescription ? (
                    <Text style={[styles.small, muted]}>
                      {t('transactions.originalBankText')}: {item.title}
                    </Text>
                  ) : null}
                  {visibleSuggestions.map((suggestion) => (
                    <AiSuggestionCard
                      key={`${item.id}:${suggestion.kind}`}
                      suggestion={suggestion}
                      categoryName={typeof suggestion.payload.category_id === 'string' ? categoryNameById.get(suggestion.payload.category_id) : null}
                      onAccept={() => setAcceptedAiSuggestions((current) => ({
                        ...current,
                        [item.id]: [...(current[item.id] ?? []).filter((entry) => entry.kind !== suggestion.kind), suggestion],
                      }))}
                      onReject={() => setDismissedAiSuggestions((current) => new Set(current).add(`${item.id}:${suggestion.kind}`))}
                    />
                  ))}
                  {row.errors.includes('currency_mismatch') ? (
                    <Text style={[styles.small, muted]}>
                      {group.items[index].amount} {group.items[index].currency} · {t('notificationInbox.currencyMismatch')}
                    </Text>
                  ) : null}
                      </>
                    );
                  })()}
                </View>
              ))}
              <View style={styles.row}>
                <Button
                  label={t('notificationInbox.confirm', { count: selectedIds.length })}
                  disabled={selectedIds.length === 0 || inbox.isConfirming}
                  onPress={() => void run(async () => {
                    const choices = new Map(
                      group.items.flatMap((item, index) => {
                        const choice = transferChoices[item.id];
                        return choice ? [[group.rows[index].sourceRow, choice] as const] : [];
                      }),
                    );
                    const aiSuggestions = Object.fromEntries(
                      group.items.flatMap((item) => acceptedAiSuggestions[item.id]?.length
                        ? [[item.id, acceptedAiSuggestions[item.id]] as const]
                        : []),
                    );
                    const done = await inbox.confirm({
                      accountId: group.accountId,
                      ids: selectedIds,
                      transferChoices: choices,
                      aiSuggestions,
                    });
                    setResult({ ...done, undone: false });
                  })}
                />
                <Button
                  variant="secondary"
                  label={t('notificationInbox.dismiss')}
                  disabled={dismissIds.length === 0}
                  // Dismissed captures are dropped for good (there is no undo), so confirm first.
                  onPress={() =>
                    void dialog
                      .confirm({
                        title: t('notificationInbox.dismissTitle'),
                        message: t('notificationInbox.dismissMessage', { count: dismissIds.length }),
                        confirmLabel: t('notificationInbox.dismiss'),
                        destructive: true,
                      })
                      .then((ok) => {
                        if (ok) inbox.dismiss(dismissIds);
                      })
                  }
                />
              </View>
            </Card>
          </Section>
        );
      })}
    </Page>
  );
}

/** Category (pre-filled with the suggestion) and, collapsed by default, tags for one row. Saved on the server row. */
function RowReview({ item, categoryId, categories, onCategory, onTags }: {
  item: PendingCapture;
  categoryId: string | null;
  categories: CategoryPickerCategory[];
  onCategory: (categoryId: string | null) => void;
  onTags: (tagIds: string[]) => void;
}) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const tagIds = item.tagIds ?? [];
  const [showTags, setShowTags] = useState(tagIds.length > 0);
  return (
    <View style={styles.review}>
      <CategoryPicker
        label={t('notificationInbox.category')}
        placeholder={t('notificationInbox.noCategory')}
        clearLabel={t('notificationInbox.noCategory')}
        categories={categories}
        selectedId={categoryId}
        onChange={onCategory}
      />
      {showTags ? (
        <TagPicker selectedIds={tagIds} onChange={onTags} />
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setShowTags(true)}>
          <Text style={[styles.small, { color: colors.primary }]}>{t('notificationInbox.addTags')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  review: { gap: spacing(2), marginTop: spacing(2), marginBottom: spacing(3) },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2), marginTop: spacing(3) },
  small: { fontSize: typography.fontSize[13], marginTop: spacing(2) },
  heading: { fontSize: typography.fontSize[16], fontWeight: '600' },
});
