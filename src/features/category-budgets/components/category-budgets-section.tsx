import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Section } from '@/components/migrated-page';
import { EmptyState } from '@/components/data-surface';
import { SkeletonRows } from '@/components/skeleton';
import { useTheme } from '@/theme/ThemeProvider';
import { useResponsiveMetrics } from '@/theme/responsive';
import { type CategoryPickerCategory } from '@/components/category-picker';
import { typography } from '@/theme/typography';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { usePlannedItemMatches, usePlannedItems, usePlannedItemsPreview } from '@/features/planned-items/hooks';
import { useAllTransactions } from '@/features/transactions/hooks/useTransactions';
import { useHouseholdEffectiveAmounts } from '@/features/transactions/hooks/useTransactionReimbursements';
import { useTransactionAllocationsForTransactions } from '@/features/transactions/hooks/useTransactionAllocations';
import { useHouseholdLinks } from '@/features/replenishments/hooks/useReplenishmentLinks';
import { getLinkedTransferGroupIds } from '@/features/replenishments/linked-transfer-groups';
import { useToast } from '@/providers/ToastProvider';
import { useAuth } from '@/providers/AuthProvider';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';

import { useCategoryBudgets, useDeleteCategoryBudget } from '../hooks/useCategoryBudgets';
import { buildCategoryBudgetViewModel, type CategoryBudgetAccountLike } from '../services/category-budget-view-model';
import { type PotAllocationLike } from '../services/pot-exclusion';
import { CategoryBudgetRow } from './category-budget-row';
import { DeleteCategoryBudgetDialog } from './delete-category-budget-dialog';

export type CategoryBudgetsSectionProps = {
  /** "YYYY-MM" */
  month: string;
  categories: CategoryPickerCategory[];
  accounts: CategoryBudgetAccountLike[];
  /** Wired to each row's edit (pencil) icon; prefills the "set a category
   * limit" form (AddCategoryBudgetForm, rendered by the parent screen in
   * its own card alongside RecurringExpensesCard) with that category and
   * its current limit. */
  onEditLimit: (categoryId: string, currentAmount: number) => void;
  /** Called after a category was removed from Category Budgets, so the parent can clear the "set a limit" form if it was prefilled with that category. */
  onDeleted?: (categoryId: string) => void;
  /** True while the household's accounts are still loading -- only bank-account money counts (see pot-exclusion.ts), so totals wait for the account types instead of briefly showing zero. */
  accountsLoading?: boolean;
};

/** First/last calendar date of `month` ("YYYY-MM"), same local-date convention categoryBrowserPeriodRange (category-browser-data.ts) uses for its own period totals -- kept consistent with that existing feature rather than inventing a second month-bounds convention. */
function monthDateRange(month: string): { from: string; to: string } {
  const [year, monthNumber] = month.split('-').map(Number);
  const from = getLocalCalendarDate(new Date(year, (monthNumber ?? 1) - 1, 1));
  const to = getLocalCalendarDate(new Date(year, monthNumber ?? 1, 0));
  return { from, to };
}

// householdId/createdBy are NOT props here -- useCategoryBudgets and
// useSetCategoryBudget both pull them from useAuth() internally (same
// convention as useConfirmPlannedItemMonth etc.), so there is nothing for
// this component to thread through.
export function CategoryBudgetsSection({ month, categories, accounts, onEditLimit, onDeleted, accountsLoading = false }: CategoryBudgetsSectionProps) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const { show: showToast } = useToast();

  // Remove-a-category flow: trash icon on a row -> confirmation dialog ->
  // delete that category's category_budgets rows (nothing else).
  const deleteBudget = useDeleteCategoryBudget();
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    const { id } = pendingDelete;
    try {
      await deleteBudget.mutateAsync(id);
      setPendingDelete(null);
      onDeleted?.(id);
      showToast(t('budget.categoryBudgets.deletedToast'));
    } catch {
      showToast(t('budget.categoryBudgets.deleteErrorToast'));
    }
  }

  const { from, to } = useMemo(() => monthDateRange(month), [month]);
  // useAllTransactions (not useTransactions) -- pages through every row
  // rather than truncating at PostgREST's default page size, same reason
  // categories.tsx's own category-browser totals use it (see
  // categoryBrowserPeriodRange): a budget figure the user relies on must
  // never silently under-count a high-volume month.
  const transactionsQuery = useAllTransactions({ from, to });
  // Spent-so-far is net of reimbursements, the same basis as Monthly Budget
  // (monthly_summary / monthly_category_spending). Only transactions that
  // actually have a reimbursement are in this map.
  const { householdId } = useAuth();
  const replenishmentLinksQuery = useHouseholdLinks(householdId);
  const linkedTransferGroupIds = useMemo(
    () => replenishmentLinksQuery.data
      ? getLinkedTransferGroupIds(replenishmentLinksQuery.data.links, replenishmentLinksQuery.data.transactions)
      : new Set<string>(),
    [replenishmentLinksQuery.data],
  );
  const effectiveAmountsQuery = useHouseholdEffectiveAmounts(householdId);
  const effectiveAmountById = useMemo(
    () =>
      new Map(
        (effectiveAmountsQuery.data ?? [])
          .filter((row) => row.transaction_id)
          .map((row) => [row.transaction_id as string, Number(row.effective_amount ?? 0)]),
      ),
    [effectiveAmountsQuery.data],
  );
  const budgetsQuery = useCategoryBudgets(month);

  // Only bank-account money counts (see pot-exclusion.ts). Split expenses
  // need their funding breakdown so only the bank-funded slices count.
  const splitExpenseIds = useMemo(
    () => (transactionsQuery.data ?? []).filter((transaction) => transaction.type === 'expense' && transaction.is_split).map((transaction) => transaction.id),
    [transactionsQuery.data],
  );
  const allocationsQuery = useTransactionAllocationsForTransactions(splitExpenseIds);
  const allocationsByTransactionId = useMemo(() => {
    const map = new Map<string, PotAllocationLike[]>();
    for (const row of allocationsQuery.data ?? []) {
      const list = map.get(row.transaction_id) ?? [];
      list.push({
        sourceType: row.source_type === 'pot' ? 'pot' : 'account',
        accountId: row.account_id,
        potId: row.pot_id,
        amount: Number(row.amount ?? 0),
      });
      map.set(row.transaction_id, list);
    }
    return map;
  }, [allocationsQuery.data]);
  const potInputsLoading = accountsLoading || allocationsQuery.isLoading;
  const transferLinksReady = !replenishmentLinksQuery.isFetching && !replenishmentLinksQuery.isError;
  const previewQuery = usePlannedItemsPreview(month);
  const itemsQuery = usePlannedItems();

  // Card grid: 1 column on phone, up to 4 on a big screen -- same named
  // breakpoints (theme/responsive.ts) the rest of the app sizes off of,
  // rather than a bespoke width check for just this screen. Rows default
  // collapsed once there's more than one per row (see CategoryBudgetRow's
  // defaultExpanded) so a wide screen shows compact cards side by side
  // instead of several fully-expanded ones, which is what made this list
  // hard to follow before.
  const responsive = useResponsiveMetrics();
  const columns = responsive.size === 'xl' ? 4 : responsive.size === 'lg' ? 3 : responsive.size === 'md' ? 2 : 1;
  const cardFlexBasis = columns === 4 ? '23%' : columns === 3 ? '31%' : columns === 2 ? '48%' : '100%';

  const plannedItemNameById = useMemo(() => new Map((itemsQuery.data ?? []).map((item) => [item.id, item.name])), [itemsQuery.data]);

  // Reverse lookup (transactionId -> occurrenceId) for occurrences paid via
  // "link an existing transaction" (match_planned_item_occurrence) --
  // mirrors PlannedItemsSection's own relevantOccurrenceIds/matchByOccurrenceId
  // pattern (see planned-items-section.tsx) so the transaction list can flag
  // "currently linked" the same way Monthly Budget's own estimate-matching
  // UI already does. An occurrence paid via "mark as paid -> create
  // transaction" instead needs no lookup here -- that transaction carries
  // its own planned_item_occurrence_id column directly (see the map below).
  const relevantOccurrenceIds = useMemo(
    () => (previewQuery.data?.occurrences ?? []).map((resolved) => resolved.occurrence.id).filter((id): id is string => !!id),
    [previewQuery.data],
  );
  const { matchByOccurrenceId } = usePlannedItemMatches(relevantOccurrenceIds);
  const matchedOccurrenceIdByTransactionId = useMemo(() => {
    const map = new Map<string, string>();
    for (const match of matchByOccurrenceId.values()) {
      map.set(match.transactionId, match.occurrenceId);
    }
    return map;
  }, [matchByOccurrenceId]);

  const transactions = useMemo(
    () =>
      (transactionsQuery.data ?? []).map((transaction) => {
        // A transaction this app generated directly (confirm_planned_item_
        // occurrence/confirm_planned_item_month) carries its own occurrence
        // id; one linked afterward to a pre-existing transaction only shows
        // up in the matches lookup instead. A transaction is never both.
        const linkedOccurrenceId = transaction.planned_item_occurrence_id ?? matchedOccurrenceIdByTransactionId.get(transaction.id) ?? null;
        return {
          id: transaction.id,
          type: transaction.type,
          amount:
            transaction.type === 'expense'
              ? (effectiveAmountById.get(transaction.id) ?? transaction.amount)
              : transaction.amount,
          accountId: transaction.account_id,
          title: transaction.title,
          transactionDate: transaction.transaction_date,
          accountName: transaction.account?.name ?? '',
          categoryId: transaction.category_id,
          transferGroupId: transaction.transfer_group_id,
          linkedOccurrenceId,
          isAutoCreatedTransaction: !!transaction.planned_item_occurrence_id,
          potId: transaction.pot_id ?? null,
          allocations: allocationsByTransactionId.get(transaction.id) ?? null,
        };
      }),
    [transactionsQuery.data, matchedOccurrenceIdByTransactionId, effectiveAmountById, allocationsByTransactionId],
  );

  const viewModelCategories = useMemo(
    () => categories.map((category) => ({ id: category.id, name: category.name, parentId: category.parent_id ?? null })),
    [categories],
  );

  const viewModel = useMemo(
    () =>
      previewQuery.data && !potInputsLoading && transferLinksReady
        ? buildCategoryBudgetViewModel({
            month,
            categories: viewModelCategories,
            budgets: budgetsQuery.data ?? [],
            transactions,
            accounts,
            resolved: previewQuery.data,
            plannedItemNameById,
            linkedTransferGroupIds,
          })
        : null,
    [month, viewModelCategories, budgetsQuery.data, transactions, accounts, previewQuery.data, plannedItemNameById, linkedTransferGroupIds, potInputsLoading, transferLinksReady],
  );

  const entries = viewModel?.entries ?? [];
  const isLoading = !viewModel && !replenishmentLinksQuery.isError;

  return (
    <Section title={t('budget.categoryBudgets.title')} subtitle={t('budget.categoryBudgets.subtitle')} collapsible defaultCollapsed={false}>
      {isLoading ? (
        <SkeletonRows count={2} rowHeight={120} />
      ) : replenishmentLinksQuery.isError ? (
        <Text accessibilityRole="alert" style={{ color: colors.destructive }}>
          {t('budget.categoryBudgets.replenishmentLinksUnavailable')}
        </Text>
      ) : entries.length === 0 ? (
        <EmptyState icon="pie-chart-outline" title={t('budget.categoryBudgets.emptyTitle')} description={t('budget.categoryBudgets.empty')} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3) } as any}>
          {entries.map((entry) => (
            <View
              key={entry.categoryId}
              style={{
                flexBasis: cardFlexBasis,
                flexGrow: 1,
                minWidth: 260,
                padding: spacing(3),
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
              } as any}
            >
              <CategoryBudgetRow
                entry={entry}
                month={month}
                defaultExpanded={columns === 1}
                onEditLimit={onEditLimit}
                onDelete={(categoryId, categoryName) => setPendingDelete({ id: categoryId, name: categoryName })}
              />
            </View>
          ))}
        </View>
      )}
      <DeleteCategoryBudgetDialog
        category={pendingDelete}
        deleting={deleteBudget.isPending}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </Section>
  );
}
