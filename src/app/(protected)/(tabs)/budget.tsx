import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useDialog } from '@/providers/ModalProvider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';

import { router } from 'expo-router';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { Page, Button } from '@/components/migrated-page';
import { MonthSlide } from '@/components/month-slide';
import { MonthSwitcher } from '@/components/month-switcher';
import { EmptyState } from '@/components/data-surface';
import { SkeletonRows } from '@/components/skeleton';
import { BlockButton, HomeBlock, useHomeMoney } from '@/features/dashboard/components/home-block';
import { BigNumber } from '@/features/dashboard/components/spending-card';
import { BLOCK, MUTED, TILE } from '@/features/dashboard/components/transfers-card';
import { darkColors } from '@/theme/colors';
import { DarkTheme, useTheme } from '@/theme/ThemeProvider';
import { useResponsiveMetrics } from '@/theme/responsive';
import { typography } from '@/theme/typography';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { useToast } from '@/providers/ToastProvider';
import { useAuth } from '../../../providers/AuthProvider';
import { useAccounts, useAccountsWithBalances } from '../../../features/accounts/hooks';
import { useCategories } from '../../../features/categories/hooks';
import { useHouseholdMemberDetails } from '../../../features/households/hooks';
import {
  useConfirmPlannedItemMonth,
  useCreatePlannedItem,
  useDeletePlannedItem,
  useMonthlyBudgetBatch,
  useMonthlyBudgetPeriod,
  usePlannedItems,
  usePlannedItemsPreview,
  useRevertMonthlyBudgetMonth,
  useUndoMonthlyBudgetBatch,
  useUpdatePlannedItem,
} from '../../../features/planned-items/hooks';
import type { PlannedItemDraft } from '../../../features/planned-items/types';
import type { BudgetAccountLike, BudgetMemberLike } from '../../../features/monthly-budget/types';
import { formatMonthLabel, getMemberLabel } from '../../../features/monthly-budget/ui-utils';
import {
  buildSavePlan,
  isRowDirty,
  markRowSaved,
  newIncomeRow,
  newMovementRow,
  rowAmount,
  rowToAccountId,
  rowsFromPlannedItems,
  rowsFromPostedMonth,
  summarizeMonthlyPlan,
  toPersistableDraft,
  validateRow,
  type PlanRow,
} from '../../../features/monthly-budget/monthly-plan';
import { planStyles } from '../../../features/monthly-budget/components/plan-fields';
import { IncomeLineRow } from '../../../features/monthly-budget/components/plan-line-row';
import { MovementCard, MovementEditor } from '../../../features/monthly-budget/components/movement-card';
import { BalanceAfter } from '../../../features/monthly-budget/components/balance-after';
import { MovedBreakdown } from '../../../features/monthly-budget/components/moved-breakdown';
import { BatchStatus } from '../../../features/monthly-budget/components/batch-status';

function monthKey(value: string) {
  return value.slice(0, 7);
}

/** `summary` in the app's language, then what the server said, if anything. */
function errorText(summary: string, err: unknown) {
  const detail = (err as { message?: unknown } | null)?.message;
  return typeof detail === 'string' && detail ? `${summary} (${detail})` : summary;
}

type CategoryLike = { id: string; name: string; parent_id?: string | null };

function pickCategory(categories: CategoryLike[], patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = categories.find((category) => pattern.test(category.name));
    if (match) return match.id;
  }
  return categories.find((category) => !category.parent_id)?.id ?? categories[0]?.id ?? '';
}

const NEW_MOVEMENT = '__new__';
/** Window width from which both sections fit side by side next to the 360 px sidebar. */
const TWO_COLUMNS_FROM = 1400;

/**
 * Monthly Budget -- a simple monthly allocation tool:
 *
 *   1. Income                     -- which account the money lands in, and how much.
 *   2. Expected movements         -- compact cards. A movement goes from ONE
 *      source account to one or more destinations, each with its own amount
 *      ("Investing: Account A -> XTB 300, Trading212 200, TR 100 = 600").
 *   3. Monthly preview            -- what happens to each account.
 *   4. Save                       -- posts the income transaction(s) first,
 *                                    then one real transfer per destination.
 *
 * Storage: everything is `planned_items`. A movement is ONE outflow item
 * with N destinations (allocation 'single' or 'custom_amount'); the
 * existing resolver + confirm_planned_item_month already turn that into one
 * transfer_source/transfer_destination pair per destination, so grouping
 * changes nothing about the accounting -- it's the same multi-destination
 * mechanism earlier versions of this screen used.
 *
 * Editing: each movement is saved on its own (the editor's Save persists
 * that one planned item immediately); income lines are held locally until
 * "Save plan only" / "Save {month}". Everything repeats monthly by default.
 *
 * Save ordering: plannedItemsConfirmService.confirmMonth sends every income
 * leg before any transfer leg, and confirm_planned_item_month inserts them
 * in that order inside ONE database transaction -- the income transaction
 * always exists before any transfer out of it, and a failure part-way keeps
 * nothing. Recurring expenses (Category Budgets) are never posted here.
 */
export default function BudgetScreen() {
  const { t, i18n } = useTranslation('common');
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const insets = useSafeAreaInsets();
  const { hideValues, money } = useHomeMoney();
  const { householdId, profile } = useAuth();
  const { show: showToast } = useToast();

  const accountsQuery = useAccounts();
  const accountBalancesQuery = useAccountsWithBalances();
  const membersQuery = useHouseholdMemberDetails();
  const incomeCategoriesQuery = useCategories('income');
  const expenseCategoriesQuery = useCategories('expense');
  const accountCategoriesQuery = useCategories('account');

  const accounts = useMemo<BudgetAccountLike[]>(() => {
    const balancesById = new Map((accountBalancesQuery.data ?? []).map((account) => [account.id, Number(account.current_balance ?? 0)]));
    return (accountsQuery.data ?? []).map((account) => ({ ...account, current_balance: balancesById.get(account.id) ?? 0 }));
  }, [accountBalancesQuery.data, accountsQuery.data]);
  const members = useMemo(() => ((membersQuery.data ?? []) as BudgetMemberLike[]).filter((member) => member.status === 'accepted'), [membersQuery.data]);
  const accountNameMap = useMemo(() => new Map(accounts.map((account) => [account.id, account.name])), [accounts]);
  // accountId -> owner's name ("Shared" for household accounts) -- same
  // account-ownership data (accounts.owner_profile_id) used everywhere else.
  const accountOwnerMap = useMemo(
    () =>
      new Map(
        accounts.map((account) => [
          account.id,
          account.owner_profile_id
            ? getMemberLabel(members.find((member) => member.userId === account.owner_profile_id), t('budget.shared'))
            : t('budget.shared'),
        ]),
      ),
    [accounts, members, t],
  );
  const accountsById = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);
  const ownerLabel = (ownerProfileId: string | null) =>
    ownerProfileId ? getMemberLabel(members.find((member) => member.userId === ownerProfileId), t('budget.shared')) : t('budget.shared');
  const accountWithOwner = (accountId: string) => {
    const name = accountNameMap.get(accountId) ?? '';
    const owner = accountOwnerMap.get(accountId);
    return owner ? `${name} (${owner})` : name;
  };

  const incomeCategories = incomeCategoriesQuery.data ?? [];
  const movementCategories = useMemo(
    () => [...(accountCategoriesQuery.data ?? []), ...(expenseCategoriesQuery.data ?? [])],
    [accountCategoriesQuery.data, expenseCategoriesQuery.data],
  );
  const defaultIncomeCategoryId = useMemo(() => pickCategory(incomeCategories, [/sal[aá]r/i, /ordenado|vencimento|wage|income|rendimento/i]), [incomeCategories]);
  const defaultMovementCategoryId = useMemo(() => {
    const accountCategories = accountCategoriesQuery.data ?? [];
    if (accountCategories.length > 0) return pickCategory(accountCategories, [/transfer/i]);
    return pickCategory(expenseCategoriesQuery.data ?? [], [/transfer/i, /poupan|saving/i]);
  }, [accountCategoriesQuery.data, expenseCategoriesQuery.data]);

  // ---- Month ----
  // Local month: toISOString() is UTC, which is still last month just after local midnight east of UTC.
  const [month, setMonth] = useState(() => getLocalCalendarDate().slice(0, 7));
  const normalizedMonth = monthKey(month);
  const monthLabel = formatMonthLabel(normalizedMonth, i18n.language);

  const periodQuery = useMonthlyBudgetPeriod(normalizedMonth);
  const batchQuery = useMonthlyBudgetBatch(normalizedMonth);
  const activeBatch = batchQuery.data ?? null;
  // "Created" = this month's income + transfers exist: a live batch, or a
  // month committed before batches existed (legacy -- undone via revert).
  const isMonthSaved = !!activeBatch || periodQuery.data?.status === 'committed' || periodQuery.data?.status === 'closed';
  const isMonthStatusKnown = batchQuery.data !== undefined && periodQuery.data !== undefined;
  const previewQuery = usePlannedItemsPreview(normalizedMonth);

  // ---- Plan state ----
  // Incomes: edited locally until Save. Movements: always mirror the saved
  // planned items (each movement is saved from its own editor).
  const itemsQuery = usePlannedItems();
  // Without any one of these the page would show zeros, blank names or an
  // already created month as still open, so it offers a retry instead.
  const pageQueries = [itemsQuery, accountsQuery, accountBalancesQuery, membersQuery, incomeCategoriesQuery, expenseCategoriesQuery, accountCategoriesQuery, periodQuery, batchQuery];
  const failedQueries = pageQueries.filter((query) => query.isLoadingError);
  const isFirstLoad = itemsQuery.isLoading || accountsQuery.isLoading || accountBalancesQuery.isLoading;
  const [rows, setRows] = useState<PlanRow[]>([]);
  const [removedRows, setRemovedRows] = useState<PlanRow[]>([]);
  const [showIssues, setShowIssues] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [newMovement, setNewMovement] = useState<PlanRow | null>(null);
  const [movementSaving, setMovementSaving] = useState(false);
  const hydratedFromRef = useRef<unknown>(null);

  const unsavedCount = removedRows.length + rows.filter(isRowDirty).length;
  const hasUnsavedChanges = unsavedCount > 0;

  const hydrate = useCallback((items: Parameters<typeof rowsFromPlannedItems>[0]) => {
    hydratedFromRef.current = items;
    setRows(rowsFromPlannedItems(items));
    setRemovedRows([]);
    setShowIssues(false);
  }, []);

  // Load from the saved templates -- and pick up changes made elsewhere,
  // but never over the top of unsaved income edits or mid-save.
  useEffect(() => {
    const data = itemsQuery.data;
    if (!data || isSaving || movementSaving || data === hydratedFromRef.current) return;
    if (hydratedFromRef.current !== null && hasUnsavedChanges) return;
    hydrate(data);
  }, [itemsQuery.data, isSaving, movementSaving, hasUnsavedChanges, hydrate]);

  const incomeRows = rows.filter((row) => row.kind === 'income');
  const movementRows = rows.filter((row) => row.kind === 'movement');

  // Editing an "estimate" income turns it into a normal one that gets created, same as movements.
  function updateIncome(key: string, patch: Partial<PlannedItemDraft>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, draft: { ...row.draft, ...patch, isEstimate: false } } : row)));
  }

  function removeIncome(key: string) {
    const target = rows.find((row) => row.key === key);
    if (target?.sourceItemId) setRemovedRows((current) => [...current, target]);
    setRows((current) => current.filter((row) => row.key !== key));
  }

  function discardChanges() {
    if (itemsQuery.data) hydrate(itemsQuery.data);
  }

  const defaultIncomeAccountId = useMemo(() => {
    const usable = accounts.filter((account) => !account.is_archived && (account.type === 'bank' || account.type === 'cash'));
    return (usable.find((account) => account.owner_profile_id === profile?.id) ?? usable[0])?.id ?? '';
  }, [accounts, profile?.id]);
  const primaryIncomeAccountId = (incomeRows[0] ? rowToAccountId(incomeRows[0]) : '') || defaultIncomeAccountId;

  function addIncome() {
    setRows((current) => {
      const next = newIncomeRow(defaultIncomeAccountId, defaultIncomeCategoryId);
      const lastIncomeIndex = current.map((row) => row.kind).lastIndexOf('income');
      const copy = [...current];
      copy.splice(lastIncomeIndex + 1, 0, next);
      return copy;
    });
  }

  // Memoized by the React Compiler.
  const incomeIssues = new Map(incomeRows.map((row) => [row.key, validateRow(row)]));
  const hasIssues = [...incomeIssues.values()].some((issues) => issues.length > 0);

  // ---- Summary / preview ----
  const itemNameById = useMemo(() => new Map((itemsQuery.data ?? []).map((item) => [item.id, item.name])), [itemsQuery.data]);
  const postedRows = useMemo(
    () => (isMonthSaved && previewQuery.data ? rowsFromPostedMonth(previewQuery.data, itemNameById) : []),
    [isMonthSaved, previewQuery.data, itemNameById],
  );
  const planAccounts = useMemo(() => accounts.map((account) => ({ id: account.id, currentBalance: Number(account.current_balance ?? 0) })), [accounts]);
  const summary = useMemo(
    () => summarizeMonthlyPlan({ rows: isMonthSaved ? postedRows : rows, month: normalizedMonth, accounts: planAccounts }),
    [isMonthSaved, postedRows, rows, normalizedMonth, planAccounts],
  );


  // ---- Mutations ----
  const createItem = useCreatePlannedItem();
  const updateItem = useUpdatePlannedItem();
  const deleteItem = useDeletePlannedItem();
  const confirmMonth = useConfirmPlannedItemMonth();
  const revertMonth = useRevertMonthlyBudgetMonth();

  // In-app dialog on every platform (react-native-web's Alert.alert is a
  // no-op, and window.confirm looked like a browser error).
  const dialog = useDialog();
  function confirmAction(title: string, message: string, confirmLabel: string, onConfirm: () => void, destructive = false) {
    void dialog.confirm({ title, message, confirmLabel, destructive }).then((ok) => {
      if (ok) onConfirm();
    });
  }

  /** Refreshes the movement cards from the server without touching unsaved income edits. */
  async function syncMovementsFromServer() {
    const fresh = await itemsQuery.refetch();
    if (!fresh.data) return;
    hydratedFromRef.current = fresh.data;
    const freshMovements = rowsFromPlannedItems(fresh.data).filter((row) => row.kind === 'movement');
    setRows((current) => [...current.filter((row) => row.kind === 'income'), ...freshMovements]);
  }

  // ---- Movements: create / edit / delete (each saved immediately) ----
  function startNewMovement() {
    setEditingKey(NEW_MOVEMENT);
    setNewMovement(newMovementRow(primaryIncomeAccountId, defaultMovementCategoryId));
  }

  function closeEditor() {
    setEditingKey(null);
    setNewMovement(null);
  }

  async function saveMovement(row: PlanRow) {
    if (movementSaving) return;
    setMovementSaving(true);
    try {
      const draft = toPersistableDraft(row, row.draft.name.trim());
      if (row.sourceItemId) await updateItem.mutateAsync({ ...draft, id: row.sourceItemId });
      else await createItem.mutateAsync(draft);
      await syncMovementsFromServer();
      closeEditor();
      showToast(t('budget.plan.movementSavedToast'));
    } catch (err) {
      showToast(errorText(t('budget.plan.saveErrorToast'), err));
    } finally {
      setMovementSaving(false);
    }
  }

  function deleteMovement(row: PlanRow) {
    if (!row.sourceItemId || movementSaving) return;
    const itemId = row.sourceItemId;
    confirmAction(
      t('budget.plan.deleteMovementTitle', { name: row.draft.name || t('budget.plan.unnamedMovement') }),
      t('budget.plan.deleteMovementMessage'),
      t('budget.plan.deleteMovement'),
      () => {
        setMovementSaving(true);
        void deleteItem
          .mutateAsync(itemId)
          .then(async () => {
            await syncMovementsFromServer();
            closeEditor();
          })
          .catch((err: unknown) => showToast(errorText(t('budget.plan.saveErrorToast'), err)))
          .finally(() => setMovementSaving(false));
      },
      true,
    );
  }

  // ---- Save (incomes, then post the month) ----
  function defaultNameFor(row: PlanRow): string {
    return t('budget.plan.defaultIncomeName', { account: accountNameMap.get(rowToAccountId(row)) ?? '' });
  }

  async function persistIncomes(): Promise<boolean> {
    if (hasIssues) {
      setShowIssues(true);
      showToast(t('budget.plan.fixIssuesToast'));
      return false;
    }
    const plan = buildSavePlan(incomeRows, removedRows, defaultNameFor);
    // Each line is marked saved as soon as it is: if a later step fails,
    // trying again must not create the same income twice.
    const markSaved = (rowKey: string, itemId: string) => {
      const saved = incomeRows.find((row) => row.key === rowKey);
      if (saved) setRows((current) => current.map((row) => (row.key === rowKey ? markRowSaved(row, itemId, saved.draft) : row)));
    };
    for (const entry of plan.creates) markSaved(entry.rowKey, (await createItem.mutateAsync(entry.draft)).id);
    for (const entry of plan.updates) markSaved(entry.rowKey, (await updateItem.mutateAsync(entry.draft)).id);
    for (const id of plan.deletes) {
      await deleteItem.mutateAsync(id);
      setRemovedRows((current) => current.filter((row) => row.sourceItemId !== id));
    }
    return true;
  }

  async function runSave(postTransactions: boolean) {
    if (isSaving) return;
    setIsSaving(true);
    let failure = t('budget.plan.saveErrorToast');
    try {
      const ok = await persistIncomes();
      if (!ok) return;
      if (postTransactions) {
        failure = t('budget.plan.createErrorToast');
        await confirmMonth.mutateAsync(normalizedMonth);
        showToast(t('budget.plan.createdToast', { month: monthLabel }));
      } else {
        showToast(t('budget.plan.incomeSavedToast'));
      }
      const fresh = await itemsQuery.refetch();
      if (fresh.data) hydrate(fresh.data);
    } catch (err) {
      showToast(errorText(failure, err));
    } finally {
      setIsSaving(false);
    }
  }

  const isEditingMovement = editingKey !== null;
  const nothingToCreate = summary.incomes.length === 0 && summary.movements.length === 0;
  const canCreate = Boolean(householdId && profile?.id && isMonthStatusKnown && !isMonthSaved && !nothingToCreate && !isSaving && !isEditingMovement);

  /** "Create all transfers": saves pending income edits, then ONE atomic call creates income first, then every transfer, as one batch. */
  function handleCreateAll() {
    if (!canCreate) return;
    if (hasIssues) {
      setShowIssues(true);
      showToast(t('budget.plan.fixIssuesToast'));
      return;
    }
    const incomeText = summary.incomes.length > 0
      ? t('budget.plan.createConfirmIncome', { count: summary.incomes.length, amount: money(summary.totalIncome) })
      : '';
    confirmAction(
      t('budget.plan.createConfirmTitle'),
      `${incomeText}${t('budget.plan.createConfirmMessage', { count: summary.movements.length, month: monthLabel })}\n\n${t('budget.plan.totalMovedValue', { amount: money(summary.totalMoved) })}`,
      t('budget.plan.createTransfers'),
      () => void runSave(true),
    );
  }

  const undoBatch = useUndoMonthlyBudgetBatch();
  const isUndoing = undoBatch.isPending || revertMonth.isPending;

  /** Undo exactly this month's batch (by batch id); legacy months fall back to the scoped month revert. */
  function handleUndo() {
    if (!householdId || isUndoing) return;
    const batchId = activeBatch?.id ?? null;
    confirmAction(
      t('budget.plan.undoConfirmTitle', { month: monthLabel }),
      batchId
        ? t('budget.plan.undoConfirmMessage', { count: activeBatch?.transfer_count ?? 0 })
        : t('budget.plan.resetMessage'),
      batchId ? t('budget.plan.undoBatch') : t('budget.revertMonthConfirm'),
      () => {
        const action = batchId ? undoBatch.mutateAsync(batchId) : revertMonth.mutateAsync(normalizedMonth);
        void Promise.resolve(action)
          .then(() => showToast(t('budget.plan.undoneToast', { month: monthLabel })))
          .catch((err: unknown) => showToast(errorText(t('budget.revertMonthError', { month: monthLabel }), err)));
      },
      true,
    );
  }

  // ---- Render helpers ----
  const total = (label: string, value: number) => (
    <View>
      <BigNumber value={value} format={money} counts={!hideValues} color={darkColors.foreground} />
      <Text style={planStyles.muted}>{label}</Text>
    </View>
  );

  const shared = { month: normalizedMonth, accounts, members, accountNameMap, accountOwnerMap };
  const twoColumns = responsive.width >= TWO_COLUMNS_FROM;

  return (
    <Page
      title={t('budget.title')}
      subtitle={t('budget.plan.screenSubtitle')}
      overlay={
        hasUnsavedChanges ? (
          // DS v2 sticky save bar: only while there is something to save.
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: spacing(2),
              paddingHorizontal: responsive.pagePadding,
              paddingTop: spacing(3),
              paddingBottom: spacing(3) + insets.bottom,
              backgroundColor: colors.surface,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: -4 },
              shadowOpacity: 0.08,
              shadowRadius: 12,
              elevation: 8,
            } as any}
          >
            <Text style={{ flex: 1, minWidth: 140, color: colors.text, fontWeight: String(typography.fontWeight.semibold) } as any}>
              {t('budget.plan.unsavedChanges', { count: unsavedCount })}
            </Text>
            <Button label={t('budget.plan.discardChanges')} variant="ghost" onPress={discardChanges} disabled={isSaving} />
            <Button
              label={isSaving ? t('budget.plan.saving') : t('budget.plan.saveIncome')}
              onPress={() => void runSave(false)}
              disabled={isSaving}
            />
          </View>
        ) : null
      }
      actions={
        // DS v2: the month is page context, so it lives in the header.
        <View style={{ gap: spacing(2), alignItems: responsive.isPhone ? 'stretch' : 'flex-end' } as any}>
          <MonthSwitcher label={t('budget.month')} value={month} onChange={setMonth} />
          {/* The rest of planning lives one tap away from the budget. */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
            <Button variant="secondary" icon="pie-chart-outline" label={t('drawer.categoryBudgets')} onPress={() => router.push('/(protected)/category-budgets')} />
            <Button variant="secondary" icon="file-tray-full-outline" label={t('drawer.savings')} onPress={() => router.push('/(protected)/savings')} />
            <Button variant="secondary" icon="document-text-outline" label={t('drawer.notes')} onPress={() => router.push('/(protected)/notes')} />
          </View>
            {isMonthSaved ? (
              <View style={{ alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: spacing(1.5), paddingHorizontal: spacing(3), paddingVertical: spacing(2), borderRadius: radius.full, backgroundColor: colors.successSoft } as any}>
                <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                <Text style={{ color: colors.success, fontWeight: String(typography.fontWeight.bold) } as any}>{t('budget.plan.savedBadge')}</Text>
              </View>
            ) : null}
        </View>
      }
    >
      {failedQueries.length > 0 ? (
        <EmptyState
          icon="cloud-offline-outline"
          title={t('budget.plan.loadFailed')}
          actionLabel={t('dashboard.home.retry')}
          onAction={() => failedQueries.forEach((query) => void query.refetch())}
        />
      ) : isFirstLoad ? (
        <SkeletonRows count={2} rowHeight={240} />
      ) : (
        <MonthSlide month={normalizedMonth}>
          <DarkTheme>
            <View style={{ gap: spacing(4) }}>
              <View style={twoColumns ? { flexDirection: 'row', gap: spacing(4) } : { gap: spacing(4) }}>
                {/* ---- 1. Income ---- */}
                <View style={twoColumns ? { flex: 1, minWidth: 0 } : undefined}>
                  <HomeBlock title={t('budget.plan.incomeTitle')}>
                    {isMonthSaved && !previewQuery.data ? null : total(t('budget.plan.totalIncome'), summary.totalIncome)}
                    {isMonthSaved ? (
                      <>
                        <Text style={planStyles.muted}>{t('budget.plan.savedSubtitle')}</Text>
                        {previewQuery.isLoading ? (
                          <SkeletonRows />
                        ) : previewQuery.isLoadingError ? (
                          <>
                            <Text style={planStyles.muted}>{t('budget.plan.createdLoadFailed')}</Text>
                            <View style={planStyles.actions}>
                              <BlockButton label={t('dashboard.home.retry')} onPress={() => void previewQuery.refetch()} />
                            </View>
                          </>
                        ) : postedRows.length === 0 ? (
                          <Text style={planStyles.muted}>{t('budget.plan.savedNothing')}</Text>
                        ) : (
                          postedRows
                            .filter((row) => row.kind === 'income')
                            .map((row) => (
                              <View key={row.key} style={[planStyles.tile, planStyles.line, { backgroundColor: darkColors.surfaceSelected }]}>
                                <View style={planStyles.copy}>
                                  <Text style={planStyles.strong} numberOfLines={1}>{row.draft.name || t('budget.plan.incomeTitle')}</Text>
                                  <Text style={planStyles.small} numberOfLines={1}>{accountWithOwner(rowToAccountId(row))}</Text>
                                </View>
                                <Text style={[planStyles.strong, planStyles.amount]}>{`+${money(rowAmount(row))}`}</Text>
                              </View>
                            ))
                        )}
                      </>
                    ) : (
                      <>
                        {incomeRows.length === 0 ? <Text style={planStyles.muted}>{t('budget.plan.incomeSubtitle')}</Text> : null}
                        {incomeRows.map((row) => (
                          <IncomeLineRow
                            key={row.key}
                            row={row}
                            month={normalizedMonth}
                            accounts={accounts}
                            members={members}
                            categories={incomeCategories}
                            issues={incomeIssues.get(row.key) ?? []}
                            showIssues={showIssues}
                            onChange={(patch) => updateIncome(row.key, patch)}
                            onRemove={() => removeIncome(row.key)}
                          />
                        ))}
                        <View style={planStyles.actions}>
                          <BlockButton
                            label={incomeRows.length === 0 ? t('budget.plan.addIncome') : t('budget.plan.addAnotherIncome')}
                            background={darkColors.surfaceSelected}
                            onPress={addIncome}
                          />
                        </View>
                      </>
                    )}
                  </HomeBlock>
                </View>

                {/* ---- 2. Expected movements ---- */}
                <View style={twoColumns ? { flex: 1, minWidth: 0 } : undefined}>
                  <HomeBlock title={t('budget.plan.movementsTitle')} background={BLOCK} muted={MUTED}>
                    {isMonthSaved && !activeBatch && !previewQuery.data ? null : (
                      <>
                        {total(t('budget.plan.totalMoved'), activeBatch ? Number(activeBatch.transfer_total) : summary.totalMoved)}
                        {isMonthSaved ? (
                          <BatchStatus
                            monthLabel={monthLabel}
                            batchId={activeBatch?.id ?? null}
                            transferCount={activeBatch ? activeBatch.transfer_count : summary.movements.length}
                            incomeCount={activeBatch ? activeBatch.income_count : summary.incomes.length}
                            incomeTotal={activeBatch ? Number(activeBatch.income_total) : summary.totalIncome}
                            accountLabel={accountWithOwner}
                            isUndoing={isUndoing}
                            onUndo={handleUndo}
                          />
                        ) : (
                          <>
                            {movementRows.length === 0 ? <Text style={planStyles.muted}>{t('budget.plan.movementsSubtitle')}</Text> : null}
                            {movementRows.map((row) =>
                              editingKey === row.key ? (
                                <MovementEditor
                                  key={row.key}
                                  {...shared}
                                  row={row}
                                  isNew={false}
                                  categories={movementCategories}
                                  isSaving={movementSaving}
                                  onSave={(edited) => void saveMovement(edited)}
                                  onCancel={closeEditor}
                                  onDelete={() => deleteMovement(row)}
                                />
                              ) : (
                                <MovementCard
                                  key={row.key}
                                  {...shared}
                                  row={row}
                                  onEdit={isEditingMovement ? undefined : () => setEditingKey(row.key)}
                                />
                              ),
                            )}
                            {editingKey === NEW_MOVEMENT && newMovement ? (
                              <MovementEditor
                                {...shared}
                                row={newMovement}
                                isNew
                                categories={movementCategories}
                                isSaving={movementSaving}
                                onSave={(edited) => void saveMovement(edited)}
                                onCancel={closeEditor}
                              />
                            ) : null}
                            {!isEditingMovement ? (
                              <View style={planStyles.actions}>
                                <BlockButton label={t('budget.plan.addMovement')} background={TILE} onPress={startNewMovement} />
                              </View>
                            ) : null}
                            <MovedBreakdown movements={summary.movements} accountsById={accountsById} ownerLabel={ownerLabel} />
                          </>
                        )}
                      </>
                    )}
                  </HomeBlock>
                </View>
              </View>

              {/* ---- 3. Balance after, and creating it all ---- */}
              {isMonthSaved ? null : (
                <BalanceAfter summary={summary} accountsById={accountsById} ownerLabel={ownerLabel}>
                  {isEditingMovement || hasUnsavedChanges ? (
                    <Text style={[planStyles.muted, planStyles.darkInk]}>
                      {t(isEditingMovement ? 'budget.plan.finishMovementFirst' : 'budget.plan.createSavesIncome')}
                    </Text>
                  ) : null}
                  <View style={responsive.isPhone ? undefined : planStyles.actions}>
                    <BlockButton
                      label={isSaving ? t('budget.plan.creating') : t('budget.plan.createAllTransfers')}
                      onPress={handleCreateAll}
                      disabled={!canCreate}
                    />
                  </View>
                </BalanceAfter>
              )}
            </View>
          </DarkTheme>
        </MonthSlide>
      )}

      {/* Leaves room under the last card for the save bar when it shows. */}
      <View style={{ height: (hasUnsavedChanges ? spacing(20) : spacing(6)) + insets.bottom } as any} />
    </Page>
  );
}
