import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router, useLocalSearchParams } from 'expo-router';

import { Button, Page, Card } from '@/components/migrated-page';
import { DialogBackdrop } from '@/components/dialog-backdrop';
import { MonthSlide } from '@/components/month-slide';
import { MonthSwitcher } from '@/components/month-switcher';
import { useToast } from '@/providers/ToastProvider';
import { useAccounts, useAccountsWithBalances } from '@/features/accounts/hooks';
import { useCategories } from '@/features/categories/hooks';
import { useHouseholdMemberDetails } from '@/features/households/hooks';
import { RecurringExpensesCard } from '@/features/category-budgets/components/recurring-expenses-card';
import { CategoryBudgetsSection } from '@/features/category-budgets/components/category-budgets-section';
import { AddCategoryBudgetForm } from '@/features/category-budgets/components/add-category-budget-form';
import { useSetCategoryBudget } from '@/features/category-budgets/hooks/useCategoryBudgets';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import type { BudgetAccountLike, BudgetMemberLike } from '@/features/monthly-budget/types';

function monthKey(value: string) {
  return value.slice(0, 7);
}

/**
 * Category Budgets -- its own drawer entry (previously a card embedded in
 * the Monthly Budget screen; extracted out per the user's request).
 *
 * Recurring-expense management here is NOT the existing PlannedItemsSection
 * (that stays on the Monthly Budget screen, for the general
 * income/allocation/multi-destination case) -- the user explicitly asked
 * for something new, purpose-built for this screen: a purely plain-expense
 * quick manager (see recurring-expenses-card.tsx's doc comment for the
 * exact scope decision), reusing planned_items underneath either way.
 *
 * All budget-vs-spend calculation/data-fetching lives in
 * CategoryBudgetsSection/category-budget-view-model.ts -- this screen
 * only owns the month picker and the queries (categories, accounts,
 * members) the two sections need as props. react-query dedupes every one
 * of these cache keys against whatever budget.tsx or any other mounted
 * screen already fetched.
 */
export default function CategoryBudgetsScreen() {
  const { t } = useTranslation('common');

  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const normalizedMonth = useMemo(() => monthKey(month), [month]);

  const categoriesQuery = useCategories('expense');
  const accountsQuery = useAccounts();
  const accountBalancesQuery = useAccountsWithBalances();
  // Same account list shape budget.tsx hands its planned-item/movement
  // pickers: the household's account rows (incl. owner_profile_id, type,
  // is_archived) with the live current_balance from account_balances merged
  // in, so the source-account picker below shows real balances instead of 0.
  const accounts = useMemo<BudgetAccountLike[]>(() => {
    const balancesById = new Map((accountBalancesQuery.data ?? []).map((account) => [account.id, Number(account.current_balance ?? 0)]));
    return (accountsQuery.data ?? []).map((account) => ({ ...account, current_balance: balancesById.get(account.id) ?? 0 }));
  }, [accountBalancesQuery.data, accountsQuery.data]);
  const membersQuery = useHouseholdMemberDetails();
  const members = ((membersQuery.data ?? []) as BudgetMemberLike[]).filter((member) => member.status === 'accepted');

  // "Set a category limit" state lives here (rather than inside
  // CategoryBudgetsSection) so it can be shared between the quick-add form
  // -- rendered in its own card next to RecurringExpensesCard below -- and
  // CategoryBudgetsSection's per-row edit (pencil) icon, which prefills the
  // same fields from a different card/column.
  const { show: showToast } = useToast();
  const setBudget = useSetCategoryBudget();
  const [limitCategoryId, setLimitCategoryId] = useState<string | null>(null);
  const [limitAmount, setLimitAmount] = useState('');
  // DS v2: the "set a limit" form opens on demand instead of permanently
  // taking half the screen.
  const [limitDialogOpen, setLimitDialogOpen] = useState(false);

  // `?adjust=<categoryId>&amount=<n>`: Home asks for a limit to be changed.
  // Adjusted during render (not in an effect), once per request.
  const { adjust, amount } = useLocalSearchParams<{ adjust?: string; amount?: string }>();
  const request = adjust ? `${adjust}:${amount ?? ''}` : undefined;
  const [handledRequest, setHandledRequest] = useState<string | undefined>(undefined);
  if (handledRequest !== request) {
    setHandledRequest(request);
    if (adjust) {
      // Home shows this month's limits, whichever month was left open here
      setMonth(getLocalCalendarDate().slice(0, 7));
      setLimitCategoryId(adjust);
      setLimitAmount(amount && Number.isFinite(Number(amount)) ? amount : '');
      setLimitDialogOpen(true);
    }
  }

  function closeLimitDialog() {
    setLimitDialogOpen(false);
    // so that the same request can open it again
    if (adjust) router.setParams({ adjust: undefined, amount: undefined });
  }

  function openNewLimit() {
    setLimitCategoryId(null);
    setLimitAmount('');
    setLimitDialogOpen(true);
  }

  function handleEditLimit(categoryId: string, currentAmount: number) {
    setLimitCategoryId(categoryId);
    setLimitAmount(String(currentAmount));
    setLimitDialogOpen(true);
  }

  function handleBudgetDeleted(categoryId: string) {
    if (limitCategoryId === categoryId) {
      setLimitCategoryId(null);
      setLimitAmount('');
    }
  }

  async function handleSaveLimit() {
    if (!limitCategoryId || !limitAmount) return;
    try {
      await setBudget.mutateAsync({ categoryId: limitCategoryId, amount: limitAmount, effectiveMonth: normalizedMonth });
      setLimitCategoryId(null);
      setLimitAmount('');
      closeLimitDialog();
      showToast(t('budget.categoryBudgets.limitSavedToast'));
    } catch {
      showToast(t('budget.categoryBudgets.limitSaveErrorToast'));
    }
  }

  return (
    <Page
      title={t('drawer.categoryBudgets')}
      subtitle={t('budget.categoryBudgets.subtitle')}
      actions={
        <>
          <MonthSwitcher label={t('budget.month')} value={month} onChange={setMonth} />
          <Button icon="add" label={t('budget.categoryBudgets.setLimitTitle')} onPress={openNewLimit} />
        </>
      }
    >

      <Card>
        <RecurringExpensesCard
          accounts={accounts}
          accountsLoading={accountsQuery.isLoading}
          members={members}
          categories={categoriesQuery.data ?? []}
        />
      </Card>

      <MonthSlide month={normalizedMonth}>
        <Card>
          <CategoryBudgetsSection
            month={normalizedMonth}
            categories={categoriesQuery.data ?? []}
            accounts={accountsQuery.data ?? []}
            onEditLimit={handleEditLimit}
            onDeleted={handleBudgetDeleted}
            accountsLoading={accountsQuery.isLoading}
          />
        </Card>
      </MonthSlide>
      <DialogBackdrop visible={limitDialogOpen} onClose={closeLimitDialog}>
        <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' } as any}>
          <Card>
            <AddCategoryBudgetForm
              categories={categoriesQuery.data ?? []}
              categoryId={limitCategoryId}
              amount={limitAmount}
              onCategoryChange={setLimitCategoryId}
              onAmountChange={setLimitAmount}
              onSave={handleSaveLimit}
              isSaving={setBudget.isPending}
            />
            <Button label={t('cancel')} variant="ghost" onPress={closeLimitDialog} />
          </Card>
        </View>
      </DialogBackdrop>
    </Page>
  );
}
