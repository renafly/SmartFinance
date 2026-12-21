import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { typography } from "@/theme/typography";
import { useTheme } from "@/theme/ThemeProvider";
import { useToast } from "@/providers/ToastProvider";
import { Amount } from "@/components/amount";
import { usePendingCaptures } from "@/features/notification-capture/hooks/useNotificationInbox";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useResponsiveMetrics } from "@/theme/responsive";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";

import {
  Page,
  Card,
  Section,
  Field,
  Button,
  formatCurrency,
  formatDate,
  formatDateTime,
} from "@/components/migrated-page";
import {
  EmptyState,
  Table,
  TableCell,
  TableRow,
} from "@/components/data-surface";
import { SkeletonRows } from "@/components/skeleton";
import { DialogBackdrop } from "@/components/dialog-backdrop";
import { HouseholdMemberSelect } from "@/components/household-member-select";
import {
  GroupedAccountFilterSelect,
  GroupedAccountSelect,
} from "@/components/grouped-account-select";
import { DatePickerField as SharedDatePickerField } from "@/components/date-picker-field";
import { AttachmentPreview } from "@/components/attachment-preview";
import { useAuth } from "../../../providers/AuthProvider";
import { useAccountsWithBalances } from "../../../features/accounts/hooks";
import { useCategories } from "../../../features/categories/hooks";
import { translateCategoryName } from "@/features/categories/category-names";
import { CategoryPicker } from "@/components/category-picker";
import { useHouseholdMemberDetails } from "../../../features/households/hooks";
import { useTransaction, useTransactionMovementsInfinite, useTransactionMovementsSummary } from "../../../features/transactions/hooks/useTransactions";
import { TagPicker } from "@/features/tags/components/tag-picker";
import { useSetTransactionTags, useTransactionTagIds } from "@/features/tags/hooks/useTags";
import { useDeleteTransaction } from "../../../features/transactions/hooks/useDeleteTransaction";
import { useDeleteCompletedTransfer } from "../../../features/transactions/hooks/useDeleteCompletedTransfer";
import { useUpdateCompletedTransfer } from "../../../features/transactions/hooks/useUpdateCompletedTransfer";
import { useUpdateTransaction } from "../../../features/transactions/hooks/useUpdateTransaction";
import { useBulkUpdateTransactionCategories } from "../../../features/transactions/hooks/useBulkUpdateTransactionCategories";
import { useBulkUpdateTransferCategories } from "../../../features/transactions/hooks/useBulkUpdateTransferCategories";
import { useTransactionAttachments } from "../../../features/transactions/attachments/useTransactionAttachments";
import {
  compareTransactions,
  describeTransactionDay,
  isDateSorted,
  dailyNetTotals,
  transactionDay,
  type TransactionListSortKey,
} from "../../../features/transactions/utils/transaction-list";
import { SegmentedControl } from "@/components/segmented-control";
import {
  TransactionDateHeading,
  TransactionIdentity,
} from "../../../features/transactions/components/transaction-list-parts";
import {
  movementAmountColor,
  movementAmountSign,
  resolveMovementKind,
} from "../../../features/transactions/utils/transaction-amount";
import {
  getLocalCalendarDate,
} from "../../../features/transactions/utils/transaction-create-form";
import {
  SHARED_ACCOUNT_OWNER_KEY,
  getAccountOwnerToneIndex,
} from "../../../features/accounts/account-ordering";
import {
  buildAccountShadeIndexMap,
  getAccountShadeTone,
} from "../../../features/accounts/account-shades";
import { TransfersContent } from "@/features/transfers/components/transfers-content";
import { createStyles } from "@/features/transactions/ui-styles";
import { DropdownField } from "@/features/transactions/components/dropdown-field";
import { DateFilterField, DatePickerField } from "@/features/transactions/components/transaction-date-field";
import { SplitAllocationsEditor, type SplitInputMode } from "@/features/transactions/components/split-allocations-editor";
import { ReimbursementSection } from "@/features/transactions/components/reimbursement-section";
import { PaymentBreakdownSection } from "@/features/transactions/components/payment-breakdown-section";
import { EssentialsSection, MoreDetailsSection } from "@/features/transactions/components/transaction-form-sections";
import { parseAmountInput, validateTransactionEssentials, validateTransferEdit } from "@/features/transactions/utils/transaction-draft";
import { ReimbursedAmount } from "@/features/transactions/components/reimbursed-amount";
import {
  useCreateReimbursement,
  useDeleteReimbursement,
  useHouseholdEffectiveAmounts,
  useReimbursementIncomeLink,
  useTransactionReimbursements,
  useUpdateReimbursement,
} from "@/features/transactions/hooks/useTransactionReimbursements";
import {
  diffStagedReimbursements,
  hasStagedReimbursementChanges,
  stagedReimbursementFromRow,
  type StagedReimbursement,
} from "@/features/transactions/utils/reimbursements";
import {
  effectiveTotal,
  fundingFingerprint,
  receivedByAccount,
  receivingAccountKeys,
  toEffectiveAllocations,
  validateFunding,
  type ReimbursementTarget,
} from "@/features/transactions/utils/funding";
import { resolveReceivingAccountId } from "@/features/transactions/components/reimbursement-section";
import {
  useSavingPotAccountAssignments,
  useSavingPots,
} from "@/features/saving-pots/hooks";
import {
  useSaveTransactionAllocations,
  useSaveTransactionFunding,
  useTransactionAllocations,
} from "@/features/transactions/hooks/useTransactionAllocations";
import { ReplenishmentLinksSection } from "@/features/replenishments/components/ReplenishmentLinksSection";
import { useLinkSummaries } from "@/features/replenishments/hooks/useReplenishmentLinks";
import { replenishmentErrorKey } from "@/features/replenishments/links";
import { MarkAsTransferSection } from "@/features/transfers/components/MarkAsTransferSection";
import { TransactionEditAiSuggestions } from "@/features/transaction-intelligence/components/TransactionEditAiSuggestions";
import type { AiSuggestion } from "@/features/transaction-intelligence/service";
import { accountLabels } from "@/features/accounts/account-labels";
import {
  allocationEntryName,
  allocationEntryOriginalName,
  resolveAllocationOwnerProfileId,
  type AllocationDraft,
  type AllocationMovementEntry,
} from "@/features/transactions/utils/transaction-allocations";

type TransactionEditDraft = {
  id: string;
  title: string;
  bankDescription: string | null;
  amount: string;
  date: string;
  notes: string;
  type: "income" | "expense";
  accountId: string;
  categoryId: string | null;
  createdById: string;
};

type TransferEditDraft = {
  transferGroupId: string;
  title: string;
  amount: string;
  date: string;
  notes: string;
  sourceAccountId: string;
  destinationAccountId: string;
  categoryId: string | null;
};

const TRANSACTIONS_PAGE_SIZE = 25;

export default function TransactionsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, insets), [colors, insets]);
  const responsive = useResponsiveMetrics();
  const { t, i18n } = useTranslation("common");
  const { show } = useToast();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const { householdId, profile } = useAuth();
  const accountsQuery = useAccountsWithBalances();
  const membersQuery = useHouseholdMemberDetails();
  const setTransactionTags = useSetTransactionTags();
  const openAddSheet = () => router.push("/(protected)/add" as any);
  const updateTransaction = useUpdateTransaction();
  const bulkUpdateCategories = useBulkUpdateTransactionCategories();
  const bulkUpdateTransferCategories = useBulkUpdateTransferCategories();
  const isBulkApplyPending =
    bulkUpdateCategories.isPending || bulkUpdateTransferCategories.isPending;
  const deleteTransaction = useDeleteTransaction();
  const deleteCompletedTransfer = useDeleteCompletedTransfer();
  const updateCompletedTransfer = useUpdateCompletedTransfer();
  const savingPotsQuery = useSavingPots();
  const splitPots = useMemo(
    () => (savingPotsQuery.data ?? []).map((pot) => ({ id: pot.id, name: pot.name })),
    [savingPotsQuery.data],
  );
  const saveTransactionAllocations = useSaveTransactionAllocations();
  const saveTransactionFunding = useSaveTransactionFunding();
  // Which accounts/pots a split transaction is funded by is available on
  // the list row itself (list_transaction_movements' `allocations` column,
  // see 20260821090000_transaction_movements_allocations.sql) -- resolving
  // "whose money" for a pot allocation still needs the pot -> backing
  // account mapping, which the list doesn't carry per-row.
  const potAccountAssignmentsQuery = useSavingPotAccountAssignments();
  const potAccountAssignments = useMemo(
    () => potAccountAssignmentsQuery.data ?? [],
    [potAccountAssignmentsQuery.data],
  );
  const [expandedTransactionIds, setExpandedTransactionIds] = useState<
    Set<string>
  >(new Set());
  const toggleTransactionExpanded = useCallback((id: string) => {
    setExpandedTransactionIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  // Notes in the list are clamped to two lines; tapping one shows it in full.
  const [expandedNoteIds, setExpandedNoteIds] = useState<Set<string>>(new Set());
  const toggleNoteExpanded = useCallback((id: string) => {
    setExpandedNoteIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const effectiveAmountsQuery = useHouseholdEffectiveAmounts(householdId);
  // Only transactions with a nonzero reimbursed_total are in this result
  // (see listEffectiveAmountsForHousehold), so a row's absence from the
  // map simply means "no reimbursement, show the amount as-is."
  const effectiveAmountByTransactionId = useMemo(() => {
    const map = new Map<string, { reimbursedTotal: number; effectiveAmount: number }>();
    for (const row of effectiveAmountsQuery.data ?? []) {
      if (!row.transaction_id) continue;
      map.set(row.transaction_id, {
        reimbursedTotal: row.reimbursed_total ?? 0,
        effectiveAmount: row.effective_amount ?? 0,
      });
    }
    return map;
  }, [effectiveAmountsQuery.data]);
  const [activeView, setActiveView] = useState<"activity" | "scheduled">(
    "activity",
  );
  // Defaults to "all" rather than "movements" (income + expense only) so
  // generated transfers -- most importantly a confirmed replenishment run's
  // Reposição transfer pair, which never touches the original expense
  // transaction (see confirm_replenishment_run) and is otherwise only
  // visible from the Replenishment History detail screen -- show up here
  // too instead of silently vanishing from the main list. "movements" is
  // still one tap away for anyone who'd rather hide routine
  // account-to-account transfers.
  const [filtersType, setFiltersType] = useState<
    "movements" | "all" | "income" | "expense" | "transfer"
  >("all");
  // Selected account ids; empty = all accounts. One id keeps the original
  // single-account filter (p_account_id); several match a movement touching
  // ANY of them (p_account_ids, same matching rules).
  const [accountFilterIds, setAccountFilterIds] = useState<string[]>([]);
  const [sourceAccountFilter, setSourceAccountFilter] = useState<
    "all" | string
  >("all");
  const [destinationAccountFilter, setDestinationAccountFilter] = useState<
    "all" | string
  >("all");
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | "uncategorized" | string
  >("all");
  const [createdByFilter, setCreatedByFilter] = useState<"all" | string>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchFilter, setSearchFilter] = useState("");
  const [minAmountFilter, setMinAmountFilter] = useState("");
  const [maxAmountFilter, setMaxAmountFilter] = useState("");
  const [sortBy, setSortBy] = useState<TransactionListSortKey>("newest");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editTransaction, setEditTransaction] =
    useState<TransactionEditDraft | null>(null);
  // null = the user hasn't touched the edit modal's tags yet, so the
  // saved assignment (editTagIdsQuery) is shown and left untouched on save.
  const [editTagIds, setEditTagIds] = useState<string[] | null>(null);
  const editTagIdsQuery = useTransactionTagIds(editTransaction?.id ?? null);
  // An income auto-created by a reimbursement: its money fields follow the
  // reimbursement, so the edit modal shows them read-only.
  const editReimbursementLinkQuery = useReimbursementIncomeLink(editTransaction?.id ?? null);
  const editIsReimbursementIncome = !!editReimbursementLinkQuery.data;
  // Used to warn before an expense with reimbursements is saved as income
  // (the database then removes them, see drop_reimbursements_when_not_expense).
  const editReimbursementsQuery = useTransactionReimbursements(editTransaction?.id ?? null);
  const editAttachmentsQuery = useTransactionAttachments(editTransaction?.id);
  const [editSplitEnabled, setEditSplitEnabled] = useState(false);
  const [editSplitAllocations, setEditSplitAllocations] = useState<AllocationDraft[]>([]);
  const [editSplitInputMode, setEditSplitInputMode] = useState<SplitInputMode>("value");
  // True when the transaction being edited already had allocations when the
  // edit modal opened -- distinguishes "user turned split off" (needs an
  // empty-array save to revert is_split) from "was never split and still
  // isn't" (nothing to save), so a plain non-split edit never fires an
  // extra round-trip.
  const [editSplitWasOriginallySplit, setEditSplitWasOriginallySplit] = useState(false);
  const editAllocationsQuery = useTransactionAllocations(editTransaction?.id, {
    enabled: !!editTransaction,
  });
  // Syncs the loaded allocations into local edit-draft state exactly once
  // per opened transaction (not on every background refetch, which would
  // otherwise clobber whatever the user is actively typing).
  //
  // Two things matter here, and both used to be wrong (the "Split Source
  // toggle doesn't react" bug):
  //  - The sync waits for `isFetching` to settle, not just the first load
  //    (`isLoading`). After Save the allocations query is invalidated and
  //    refetched; reopening the same transaction before that refetch landed
  //    used to copy the OLD cached rows, so the toggle came back wrong.
  //  - Which transaction has been synced is state, not a ref, and the whole
  //    payment state is reset on open/close (resetEditPaymentState). Before,
  //    the previous transaction's toggle stayed on screen until the effect
  //    ran, and a click made in that window was silently overwritten by the
  //    effect. Now the controls show a loading line and the switches are
  //    disabled until `editPaymentReady`.
  const [editAllocationsSyncedId, setEditAllocationsSyncedId] = useState<string | null>(null);
  // Adjusted during render, once per opened transaction (no effect: avoids a frame of stale values).
  if (editTransaction && editAllocationsSyncedId !== editTransaction.id && !editAllocationsQuery.isFetching) {
    const rows = editAllocationsQuery.data ?? [];
    if (rows.length > 0) {
      setEditSplitEnabled(true);
      setEditSplitWasOriginallySplit(true);
      setEditSplitAllocations(
        rows.map((row) => ({
          id: row.id,
          sourceType: row.source_type as "account" | "pot",
          accountId: row.account_id,
          potId: row.pot_id,
          amount: Number(row.amount),
        })),
      );
    } else {
      setEditSplitEnabled(false);
      setEditSplitWasOriginallySplit(false);
      setEditSplitAllocations([]);
    }
    setEditSplitInputMode("value");
    setEditAllocationsSyncedId(editTransaction.id);
  }
  // Reimbursements in the edit modal are staged like the split editor next
  // to them: loaded once per opened transaction, edited locally, and only
  // written (as a diff against `editReimbursementsOriginal`) when the user
  // presses Save -- see handleSaveTransaction / diffStagedReimbursements.
  const [editReimbursements, setEditReimbursements] = useState<StagedReimbursement[]>([]);
  const [editReimbursementsOriginal, setEditReimbursementsOriginal] = useState<StagedReimbursement[]>([]);
  const createReimbursement = useCreateReimbursement();
  const updateReimbursement = useUpdateReimbursement();
  const deleteReimbursement = useDeleteReimbursement();
  // On/off like Split Source; off hides the controls and Save removes any
  // saved rows. Starts on when the expense already has reimbursements.
  const [editReimbursementEnabled, setEditReimbursementEnabled] = useState(false);
  const [editReimbursementsSyncedId, setEditReimbursementsSyncedId] = useState<string | null>(null);
  // Same fresh-data rule as the allocations sync above.
  // Adjusted during render, once per opened transaction (no effect: avoids a frame of stale values).
  if (editTransaction && editReimbursementsSyncedId !== editTransaction.id && !editReimbursementsQuery.isFetching) {
    const rows = (editReimbursementsQuery.data ?? []).map((row: any) => stagedReimbursementFromRow(row));
    setEditReimbursements(rows);
    setEditReimbursementsOriginal(rows);
    setEditReimbursementEnabled(rows.length > 0);
    setEditReimbursementsSyncedId(editTransaction.id);
  }
  const editPaymentReady =
    !!editTransaction &&
    editAllocationsSyncedId === editTransaction.id &&
    editReimbursementsSyncedId === editTransaction.id;
  // Split + reimbursements (see funding.ts): the split editor shows the
  // EFFECTIVE cost per account, i.e. the saved (full) allocations minus what
  // each account received back -- converted once, after both have loaded.
  const [editFundingNormalizedId, setEditFundingNormalizedId] = useState<string | null>(null);
  // The funding as loaded (after the conversion above). Split/reimbursement
  // rules are only enforced -- and the funding only re-saved -- once the
  // user changes it, so a stored funding the effective view can't express
  // (a pot slice, legacy data) never blocks saving the title or category.
  const [editFundingBaseline, setEditFundingBaseline] = useState<string | null>(null);
  // Adjusted during render, once per opened transaction (no effect: avoids a frame of stale values).
  if (editTransaction && editPaymentReady && editFundingNormalizedId !== editTransaction.id) {
    let allocations = editSplitAllocations;
    if (editSplitAllocations.length > 0 && editReimbursements.length > 0) {
      const effective = toEffectiveAllocations(editSplitAllocations, editReimbursements);
      if (effective) {
        allocations = effective;
        setEditSplitAllocations(effective);
      }
    }
    setEditFundingBaseline(
      fundingFingerprint({
        amount: parseAmountInput(editTransaction.amount) || 0,
        splitEnabled: editSplitEnabled,
        paidFromAccountId: editTransaction.accountId,
        allocations,
        reimbursements: editReimbursementEnabled ? editReimbursements : [],
      }),
    );
    setEditFundingNormalizedId(editTransaction.id);
  }
  const editIsFundingExpense = editTransaction?.type === "expense" && !editIsReimbursementIncome;
  const editSplitAccountIds = editSplitEnabled
    ? editSplitAllocations.flatMap((allocation) =>
        allocation.sourceType === "account" && allocation.accountId ? [allocation.accountId] : [],
      )
    : [];
  // A reimbursement is received in an account the expense is paid from:
  // one of the split's accounts, or the "Paid from" account without one.
  const editResolvedReimbursements: StagedReimbursement[] =
    editIsFundingExpense && editReimbursementEnabled
      ? editReimbursements.map((row) => ({
          ...row,
          sourceType: "account" as const,
          accountId: resolveReceivingAccountId(row.accountId, {
            fixedAccountId: editTransaction?.accountId ?? null,
            receivingAccountIds: editSplitAccountIds,
          }),
          potId: null,
        }))
      : [];
  const editReimbursementTargets: ReimbursementTarget[] = editResolvedReimbursements;
  const editAmountValue = parseAmountInput(editTransaction?.amount ?? "") || 0;
  const editSplitTotal = effectiveTotal(editAmountValue, editReimbursementTargets);
  const editFullyReimbursed = editReimbursementTargets.length > 0 && editSplitTotal <= 0;
  const editSplitHasPots = editSplitAllocations.some((allocation) => allocation.sourceType === "pot");
  const editFundingErrors = [
    ...validateFunding({
      amount: editAmountValue,
      splitEnabled: editSplitEnabled,
      effective: editSplitAllocations,
      reimbursements: editReimbursementTargets,
      paidFromAccountId: editTransaction?.accountId ?? null,
    }),
    ...(editSplitEnabled && editSplitHasPots && editReimbursementTargets.length > 0 ? ["pots_with_reimbursements"] : []),
  ];
  const editFundingDirty =
    editFundingBaseline !==
    fundingFingerprint({
      amount: editAmountValue,
      splitEnabled: editSplitEnabled,
      paidFromAccountId: editTransaction?.accountId ?? null,
      allocations: editSplitAllocations,
      reimbursements: editReimbursementEnabled ? editReimbursements : [],
    });
  // Only what the user changed is validated (see editFundingBaseline).
  const editBlockingFundingErrors = editFundingDirty ? editFundingErrors : [];
  // Clears every split/reimbursement value of the edit modal, so opening
  // (or reopening) a transaction never shows the previous one's state.
  function resetEditPaymentState() {
    setEditSplitEnabled(false);
    setEditSplitAllocations([]);
    setEditSplitInputMode("value");
    setEditSplitWasOriginallySplit(false);
    setEditAllocationsSyncedId(null);
    setEditReimbursementEnabled(false);
    setEditReimbursements([]);
    setEditReimbursementsOriginal([]);
    setEditReimbursementsSyncedId(null);
    setEditFundingNormalizedId(null);
    setEditFundingBaseline(null);
  }
  const isSavingEditReimbursements =
    createReimbursement.isPending || updateReimbursement.isPending || deleteReimbursement.isPending;
  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
  const [transferToDelete, setTransferToDelete] = useState<any | null>(null);
  const [transferEdit, setTransferEdit] = useState<TransferEditDraft | null>(
    null,
  );
  const [bulkSelectionOpen, setBulkSelectionOpen] = useState(false);
  const [bulkSelectionType, setBulkSelectionType] = useState<
    "income" | "expense" | "transfer" | null
  >(null);
  const [selectedTransactionIds, setSelectedTransactionIds] = useState<
    Set<string>
  >(() => new Set());
  const [bulkCategoryId, setBulkCategoryId] = useState("");

  // Debounce free-text search and amount inputs so every keystroke doesn't
  // fire its own network request -- the input fields themselves stay
  // immediate (searchFilter/minAmountFilter/maxAmountFilter), only the value
  // handed to the query is delayed.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchFilter.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchFilter]);
  const [debouncedMinAmount, setDebouncedMinAmount] = useState("");
  const [debouncedMaxAmount, setDebouncedMaxAmount] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedMinAmount(minAmountFilter), 300);
    return () => clearTimeout(timer);
  }, [minAmountFilter]);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedMaxAmount(maxAmountFilter), 300);
    return () => clearTimeout(timer);
  }, [maxAmountFilter]);

  const parsedMinAmount = useMemo(() => {
    const trimmed = debouncedMinAmount.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }, [debouncedMinAmount]);
  const parsedMaxAmount = useMemo(() => {
    const trimmed = debouncedMaxAmount.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }, [debouncedMaxAmount]);

  // Shared by the infinite list query and the full-set summary query below --
  // both must see identical filters so the summary bar's totals always match
  // what's actually being listed.
  const movementFilters = useMemo(
    () => ({
      // The backend's "kind" filter only understands a single exact
      // movement_kind ("income" | "expense" | "transfer"), so there's no
      // server-side way to ask for "income and expense but not transfer" via
      // p_kind alone. For "movements" we instead fetch every kind (p_kind
      // left null) and set excludeTransfers so the RPC drops transfer rows
      // in its WHERE clause -- unlike the previous client-side post-filter,
      // this keeps every returned page correctly sized for infinite scroll.
      kind:
        filtersType === "all" || filtersType === "movements"
          ? undefined
          : filtersType,
      excludeTransfers: filtersType === "movements",
      accountId: accountFilterIds.length === 1 ? accountFilterIds[0] : undefined,
      accountIds: accountFilterIds.length > 1 ? accountFilterIds : undefined,
      sourceAccountId:
        sourceAccountFilter === "all" ? undefined : sourceAccountFilter,
      destinationAccountId:
        destinationAccountFilter === "all"
          ? undefined
          : destinationAccountFilter,
      categoryId:
        categoryFilter === "all"
          ? undefined
          : categoryFilter === "uncategorized"
            ? null
            : categoryFilter,
      createdBy: createdByFilter === "all" ? undefined : createdByFilter,
      from: dateFrom || undefined,
      to: dateTo || undefined,
      search: debouncedSearch || undefined,
      minAmount: parsedMinAmount,
      maxAmount: parsedMaxAmount,
    }),
    [
      filtersType,
      accountFilterIds,
      sourceAccountFilter,
      destinationAccountFilter,
      categoryFilter,
      createdByFilter,
      dateFrom,
      dateTo,
      debouncedSearch,
      parsedMinAmount,
      parsedMaxAmount,
    ],
  );

  const transactionsQuery = useTransactionMovementsInfinite(
    { ...movementFilters, sortBy },
    TRANSACTIONS_PAGE_SIZE,
  );
  const movementsSummaryQuery = useTransactionMovementsSummary(movementFilters);
  const activeCategoryType = editTransaction?.type ?? "expense";
  // A single fetch-all-types query, with every view-specific list (create
  // form, filter dropdown, transfer categories, bulk-edit) derived from it
  // client-side. Previously each of those was its own useCategories() call
  // (4 separate network round trips fetching heavily overlapping data) --
  // one query is enough since categories are cheap to hold in memory and
  // rarely change.
  const allCategoriesQuery = useCategories();
  const allCategories = useMemo(
    () => allCategoriesQuery.data ?? [],
    [allCategoriesQuery.data],
  );
  // Full flat lists (main categories + their subcategories) rather than
  // top-level-only — the shared CategoryPicker groups them into
  // expand/collapse sections itself, so every call site just hands it
  // whichever flat list makes sense for that context.
  const categories = useMemo(
    () => allCategories.filter((category: any) => category.type === activeCategoryType),
    [allCategories, activeCategoryType],
  );
  const bulkCategories = useMemo(
    () =>
      bulkSelectionType === "transfer"
        // Same rule as the single-transfer edit modal: a transfer's category
        // can be either an "account" category (its original purpose) or an
        // "expense" category (what a Monthly Budget allocation assigns).
        ? allCategories.filter(
            (category: any) => category.type === "account" || category.type === "expense",
          )
        : allCategories.filter((category: any) => category.type === bulkSelectionType),
    [allCategories, bulkSelectionType],
  );
  // Filter category list shown in the "Category" filter dropdown, with a
  // synthetic "uncategorized" entry prepended so it can live inside the
  // same unified picker as a selectable pseudo-category.
  const filterCategories = useMemo(() => {
    const source =
      filtersType === "transfer"
        // Transfers can carry either an "account" category (the original,
        // narrower "which external context" tag) or an "expense" category
        // (what a Monthly Budget allocation assigns, e.g. "Investments") --
        // both need to be selectable here or a categorized budget-generated
        // transfer could never be found through this filter.
        ? allCategories.filter((category: any) => category.type === "account" || category.type === "expense")
        : filtersType === "income" || filtersType === "expense"
          ? allCategories.filter((category: any) => category.type === filtersType)
          : allCategories.filter((category: any) => category.type !== "account");
    return [
      {
        id: "uncategorized",
        name: t("transactions.uncategorized"),
        icon: "help-circle-outline",
        parent_id: null,
      },
      ...source,
    ];
  }, [allCategories, filtersType, t]);

  const accounts = accountsQuery.data ?? [];
  const acceptedMembers = useMemo(
    () =>
      (membersQuery.data ?? []).filter(
        (member) => member.status === "accepted",
      ),
    [membersQuery.data],
  );
  // In a single-member household, "Account owner" and "Created by" are
  // always the same person on every row -- the columns carry no
  // information, just extra height per row (especially on the mobile card
  // layout, where every column becomes its own labeled line). Hide them
  // there; multi-member households keep both, where they're genuinely
  // useful.
  const isSingleMemberHousehold = acceptedMembers.length <= 1;
  const accountMemberOptions = useMemo(
    () =>
      acceptedMembers.map((member) => ({
        id: member.userId,
        label: member.fullName?.trim() || member.email || member.userId,
      })),
    [acceptedMembers],
  );
  const transactions = useMemo(() => {
    const rowsById = new Map<string, any>();
    for (const page of transactionsQuery.data?.pages ?? []) {
      for (const item of page ?? []) {
        if (item?.movement_id) {
          rowsById.set(item.movement_id, {
            ...item,
            id: item.movement_id,
            type: item.movement_kind,
          });
        }
      }
    }

    // The RPC already excludes transfers server-side for "movements" (via
    // excludeTransfers), so this is now a defensive no-op rather than the
    // primary filter -- kept in case a stale cached page ever slips through.
    const rows =
      filtersType === "movements"
        ? [...rowsById.values()].filter(
            (row) => row.movement_kind !== "transfer",
          )
        : [...rowsById.values()];

    rows.sort((a: any, b: any) => compareTransactions(a, b, sortBy));

    return rows;
  }, [filtersType, sortBy, transactionsQuery.data]);
  const showDateGroups = isDateSorted(sortBy);
  const dayTotals = useMemo(() => dailyNetTotals(transactions), [transactions]);
  // Repeated names (each member's "Trading 212") get their owner, so pickers can tell them apart.
  const accountNames = useMemo(
    () =>
      accountLabels((accountsQuery.data ?? []) as any[], (ownerId) =>
        ownerId
          ? acceptedMembers.find((member) => member.userId === ownerId)?.fullName?.trim() || t("dashboard.shared")
          : t("dashboard.shared"),
        (type) => t(`accounts.types.${type}`),
      ),
    [accountsQuery.data, acceptedMembers, t],
  );
  const visibleExpenseIds = useMemo(
    () => transactions.filter((row: any) => row.movement_kind === "expense").map((row: any) => row.transaction_id as string),
    [transactions],
  );
  const visibleTransferGroupIds = useMemo(
    () => transactions.filter((row: any) => row.movement_kind === "transfer").map((row: any) => row.transfer_group_id as string),
    [transactions],
  );
  const linkSummaries = useLinkSummaries(householdId, visibleExpenseIds, visibleTransferGroupIds).data;
  // Save failures: the readable replenishment message when links block the change.
  const saveErrorDetail = (error: unknown) =>
    replenishmentErrorKey(error) === "replenishment_links_exist"
      ? t("replenishments.errors.replenishment_links_exist")
      : t("replenishments.errors.saveFailed", {
          detail: error instanceof Error ? error.message : ((error as any)?.message ?? t("unknownError")),
        });
  // "Replenished 60%" on an expense, "Repays 3 · €50 left" on a transfer; nothing when unlinked.
  const linkChipLabel = (item: any, movementKind: string): string | null => {
    if (movementKind === "transfer") {
      const leg = linkSummaries?.legByGroup.get(item.transfer_group_id);
      return leg
        ? t("replenishments.chips.transfer", {
            count: leg.linkCount,
            amount: displayCurrency(formatCurrency(leg.unallocated), hideValues),
          })
        : null;
    }
    const expense = linkSummaries?.expenseById.get(item.transaction_id);
    return expense ? t("replenishments.chips.expense", { percent: expense.percent }) : null;
  };
  // A day split across pages would show a partial total: hold the last one back until it's complete.
  const lastLoadedDay = transactionDay(transactions[transactions.length - 1]?.transaction_date);
  const pendingCaptureCount = usePendingCaptures(householdId ?? "", profile?.id ?? "").data?.length ?? 0;
  const formatDayHeading = (day: string) => {
    const today = getLocalCalendarDate();
    const relative = describeTransactionDay(day, today);
    if (relative !== "other") return t(`transactions.dateGroups.${relative}`);
    const date = new Date(`${day}T00:00:00`);
    if (Number.isNaN(date.getTime())) return day;
    return date.toLocaleDateString(i18n.language, {
      weekday: "short",
      day: "numeric",
      month: "short",
      ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" as const } : {}),
    });
  };
  const memberLabelMap = new Map(
    acceptedMembers.map((member) => [
      member.userId,
      member.fullName?.trim() || member.email || member.userId,
    ]),
  );
  const ownerOrder = [
    ...acceptedMembers.map((member) => member.userId),
    SHARED_ACCOUNT_OWNER_KEY,
  ];
  const ownerTones = [
    { accent: colors.financialInvested, surface: colors.financialInvestedSoft },
    { accent: colors.financialPositive, surface: colors.financialPositiveSoft },
    { accent: colors.financialNeutral, surface: colors.financialNeutralSoft },
    {
      accent: colors.financialAttention,
      surface: colors.financialAttentionSoft,
    },
    { accent: colors.financialGoal, surface: colors.financialGoalSoft },
  ];
  const filterItemWidth =
    responsive.width >= 1500
      ? "31.8%"
      : responsive.width >= 700
        ? "48.8%"
        : "100%";
  const currentUserLabel =
    profile?.full_name?.trim() || profile?.email?.trim() || t("settings.you");
  const currentUserId = profile?.id ?? "";
  const selectedCreatorLabel =
    createdByFilter === "all"
      ? t("all", { defaultValue: "All" })
      : createdByFilter === currentUserId || createdByFilter === ""
        ? currentUserLabel
        : (memberLabelMap.get(createdByFilter) ?? t("settings.unnamedUser"));

  // Every non-default filter gets a removable chip so it stays visible even
  // once the filter panel is collapsed, plus a single "Clear all" action --
  // otherwise a forgotten narrow filter (e.g. a stale date range) silently
  // hides transactions with no visible explanation.
  // Memoized by the React Compiler.
  const activeFilterChips = (() => {
    const chips: { key: string; label: string; onClear: () => void }[] = [];
    if (sortBy !== "newest") {
      chips.push({
        key: "sortBy",
        label: `${t("transactions.sortBy")}: ${t(`transactions.sorts.${sortBy}`)}`,
        onClear: () => setSortBy("newest"),
      });
    }
    // One chip per selected account, so each can be removed on its own
    // without clearing the rest of the selection.
    for (const accountId of accountFilterIds) {
      const account = (accounts as any[]).find(
        (entry) => entry.id === accountId,
      );
      chips.push({
        key: `account:${accountId}`,
        label: `${t("transactions.account")}: ${account?.name ?? accountId}`,
        onClear: () =>
          setAccountFilterIds((current) =>
            current.filter((id) => id !== accountId),
          ),
      });
    }
    if (filtersType === "transfer" && sourceAccountFilter !== "all") {
      const account = (accounts as any[]).find(
        (entry) => entry.id === sourceAccountFilter,
      );
      chips.push({
        key: "sourceAccount",
        label: `${t("transactions.sourceAccount")}: ${account?.name ?? sourceAccountFilter}`,
        onClear: () => setSourceAccountFilter("all"),
      });
    }
    if (filtersType === "transfer" && destinationAccountFilter !== "all") {
      const account = (accounts as any[]).find(
        (entry) => entry.id === destinationAccountFilter,
      );
      chips.push({
        key: "destinationAccount",
        label: `${t("transactions.destinationAccount")}: ${account?.name ?? destinationAccountFilter}`,
        onClear: () => setDestinationAccountFilter("all"),
      });
    }
    if (categoryFilter !== "all") {
      const category = (filterCategories as any[]).find(
        (entry) => entry.id === categoryFilter,
      );
      chips.push({
        key: "category",
        label: `${t("transactions.categoryFilter")}: ${category?.name ?? t("transactions.uncategorized")}`,
        onClear: () => setCategoryFilter("all"),
      });
    }
    if (createdByFilter !== "all") {
      chips.push({
        key: "createdBy",
        label: `${t("transactions.createdBy")}: ${selectedCreatorLabel}`,
        onClear: () => setCreatedByFilter("all"),
      });
    }
    if (dateFrom) {
      chips.push({
        key: "dateFrom",
        label: `${t("transactions.dateFrom")}: ${dateFrom}`,
        onClear: () => setDateFrom(""),
      });
    }
    if (dateTo) {
      chips.push({
        key: "dateTo",
        label: `${t("transactions.dateTo")}: ${dateTo}`,
        onClear: () => setDateTo(""),
      });
    }
    if (searchFilter.trim()) {
      chips.push({
        key: "search",
        label: `${t("transactions.searchLabel")}: ${searchFilter.trim()}`,
        onClear: () => setSearchFilter(""),
      });
    }
    if (minAmountFilter.trim()) {
      chips.push({
        key: "minAmount",
        label: `${t("transactions.minAmountLabel")}: ${minAmountFilter.trim()}`,
        onClear: () => setMinAmountFilter(""),
      });
    }
    if (maxAmountFilter.trim()) {
      chips.push({
        key: "maxAmount",
        label: `${t("transactions.maxAmountLabel")}: ${maxAmountFilter.trim()}`,
        onClear: () => setMaxAmountFilter(""),
      });
    }
    return chips;
  })();

  function clearAllFilters() {
    setFiltersType("all");
    setAccountFilterIds([]);
    setSourceAccountFilter("all");
    setDestinationAccountFilter("all");
    setCategoryFilter("all");
    setCreatedByFilter("all");
    setDateFrom("");
    setDateTo("");
    setSearchFilter("");
    setMinAmountFilter("");
    setMaxAmountFilter("");
  }

  const getTransactionAccount = (item: any) => {
    const account =
      item.movement_kind === "transfer"
        ? (item.source_account ??
          (accounts as any[]).find(
            (entry) => entry.id === item.source_account_id,
          ))
        : ((accounts as any[]).find((entry) => entry.id === item.account_id) ??
          item.account);
    return account ?? null;
  };
  const getTransactionAccountLabel = (item: any) =>
    getTransactionAccount(item)?.name ?? t("transactions.account");
  // Set only when a replenishment has reassigned this (non-split)
  // transaction's real account_id/pot_id -- see
  // 20260901002600_replenishment_direct_source_reassignment_schema.sql /
  // confirm_replenishment_run and list_transaction_movements' original_*
  // columns. Null on a transaction that has never been replenished, and
  // always null on a transfer (replenishment never touches those).
  const getOriginalSourceLabel = (item: any): string | null => {
    if (!item.original_source_type) return null;
    return item.original_source_type === "pot"
      ? (item.original_pot?.name ?? null)
      : (item.original_account?.name ?? null);
  };
  const getTransactionAccountOwnerLabel = (item: any) => {
    const ownerId = getTransactionAccount(item)?.owner_profile_id;
    return ownerId
      ? (memberLabelMap.get(ownerId) ?? t("settings.unnamedUser"))
      : t("dashboard.shared");
  };
  // Each member keeps their base tone; each of their accounts gets its own
  // shade of it (see account-shades.ts), so rows can be told apart by
  // account as well as by owner.
  const accountShadeIndexById = useMemo(
    () => buildAccountShadeIndexMap(accounts as any[]),
    [accounts],
  );
  const getTransactionAccountOwnerTone = (item: any) => {
    const account = getTransactionAccount(item);
    const ownerId = account?.owner_profile_id;
    const toneIndex = getAccountOwnerToneIndex(
      ownerId,
      ownerOrder,
      ownerTones.length,
    );

    return getAccountShadeTone(
      ownerTones[toneIndex],
      account?.id ? accountShadeIndexById.get(account.id) : undefined,
      colors,
    );
  };
  // ------------------------------------------------------------
  // Split / multi-account transaction detail (the `allocations` column
  // list_transaction_movements returns for split rows -- see
  // 20260821090000_transaction_movements_allocations.sql).
  // ------------------------------------------------------------
  const accountOwnerById = useMemo(
    () =>
      new Map(
        (accounts as any[]).map((account) => [
          account.id,
          account.owner_profile_id ?? null,
        ]),
      ),
    [accounts],
  );
  const getAllocationEntries = (item: any): AllocationMovementEntry[] =>
    Array.isArray(item.allocations) ? (item.allocations as AllocationMovementEntry[]) : [];
  const getAllocationMemberLabel = (entry: AllocationMovementEntry) => {
    const ownerId = resolveAllocationOwnerProfileId(
      entry,
      potAccountAssignments,
      accountOwnerById,
    );
    if (!ownerId) return t("dashboard.shared");
    if (ownerId === profile?.id) return currentUserLabel;
    return memberLabelMap.get(ownerId) ?? t("settings.unnamedUser");
  };
  const getCategoryBreadcrumb = (item: any, movementKind: string) => {
    if (!item.category) {
      return movementKind === "transfer"
        ? t("transactions.filters.transfer")
        : t("transactions.uncategorized");
    }
    // All types: `categories` is filtered to the edit dialog's type, which would miss income/transfer rows.
    const category = (allCategories as any[]).find((c) => c.id === item.category.id);
    const parent = category?.parent_id
      ? (allCategories as any[]).find((c) => c.id === category.parent_id)
      : null;
    // `categories` (useCategories) is already localized; the joined
    // item.category name is the raw database value, so translate it too.
    const name = category?.name ?? translateCategoryName(item.category.name, t);
    return parent ? `${parent.name} › ${name}` : name;
  };
  const handleTransactionsScroll = useCallback(
    (event: any) => {
      if (
        activeView !== "activity" ||
        !transactionsQuery.hasNextPage ||
        transactionsQuery.isFetchingNextPage
      )
        return;

      const { contentOffset, contentSize, layoutMeasurement } =
        event.nativeEvent;
      const distanceFromBottom =
        contentSize.height - (layoutMeasurement.height + contentOffset.y);

      if (distanceFromBottom < 240) {
        void transactionsQuery.fetchNextPage();
      }
    },
    [activeView, transactionsQuery],
  );

  function closeBulkSelection() {
    setBulkSelectionOpen(false);
    setBulkSelectionType(null);
    setSelectedTransactionIds(new Set());
    setBulkCategoryId("");
  }

  // A row's bulk-selection "type" -- what has to match for it to be
  // selectable alongside whatever's already selected. Transfers get their
  // own bucket ("transfer") distinct from the income/expense type of either
  // leg, since a transfer's category rules (account/expense-type only) and
  // the RPC that applies them are entirely separate from a plain
  // transaction's.
  function getBulkItemType(item: any): "income" | "expense" | "transfer" {
    return item.movement_kind === "transfer" ? "transfer" : item.type;
  }

  function openBulkSelection() {
    setBulkSelectionOpen(true);
    setBulkSelectionType(
      filtersType === "income" ||
        filtersType === "expense" ||
        filtersType === "transfer"
        ? filtersType
        : null,
    );
    setSelectedTransactionIds(new Set());
    setBulkCategoryId("");
  }

  function toggleBulkTransaction(item: any) {
    const itemType = getBulkItemType(item);
    if (bulkSelectionType && bulkSelectionType !== itemType) return;

    setBulkSelectionType((current) => current ?? itemType);
    setSelectedTransactionIds((current) => {
      const next = new Set(current);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      if (next.size === 0) {
        setBulkSelectionType(
          filtersType === "income" ||
            filtersType === "expense" ||
            filtersType === "transfer"
            ? filtersType
            : null,
        );
        setBulkCategoryId("");
      }
      return next;
    });
  }

  function selectLoadedBulkTransactions() {
    if (!bulkSelectionType) return;
    setSelectedTransactionIds(
      new Set(
        transactions
          .filter((item: any) => getBulkItemType(item) === bulkSelectionType)
          .map((item: any) => item.id),
      ),
    );
  }

  async function applyBulkCategory(categoryId: string | null) {
    if (!householdId || selectedTransactionIds.size === 0) return;
    const selectedCount = selectedTransactionIds.size;
    try {
      // Transfer rows carry the transfer_group_id as their `id` (see
      // list_transaction_movements), so the selected-id set doubles as the
      // group-id list the transfer RPC needs -- no separate lookup required.
      const updatedCount =
        bulkSelectionType === "transfer"
          ? await bulkUpdateTransferCategories.mutateAsync({
              householdId,
              transferGroupIds: [...selectedTransactionIds],
              categoryId,
            })
          : await bulkUpdateCategories.mutateAsync({
              householdId,
              transactionIds: [...selectedTransactionIds],
              categoryId,
            });
      closeBulkSelection();
      show(
        t("transactions.bulk.success", {
          count: updatedCount ?? selectedCount,
        }),
      );
    } catch (error) {
      show(
        t("transactions.bulk.error", {
          detail: error instanceof Error ? error.message : t("unknownError"),
        }),
      );
    }
  }

  // `/transactions?new=1` (the Dashboard quick action) opens the add sheet
  // once, then drops the param so going back doesn't reopen it.
  const { new: openNew, view: requestedView, edit: requestedEditId } = useLocalSearchParams<{
    new?: string;
    view?: string;
    edit?: string;
  }>();
  // `?view=scheduled`: where the add sheet lands after a recurring transfer.
  // Adjusted during render (not in an effect), once per request.
  const [handledView, setHandledView] = useState<string | undefined>(undefined);
  if (requestedView === "scheduled" && handledView !== requestedView) {
    setHandledView(requestedView);
    setActiveView("scheduled");
  }
  useEffect(() => {
    if (openNew !== "1") return;
    openAddSheet();
    router.setParams({ new: undefined });
  }, [openNew]);

  function closeEditTransaction() {
    setDeleteConfirmationOpen(false);
    setEditTransaction(null);
    setEditTagIds(null);
    resetEditPaymentState();
  }

  function openEditTransaction(item: any) {
    setDeleteConfirmationOpen(false);
    setEditTagIds(null);
    resetEditPaymentState();
    setEditTransaction({
      id: item.id,
      title: item.title ?? "",
      bankDescription: item.bank_description ?? null,
      amount: String(item.amount ?? ""),
      date: item.transaction_date?.slice?.(0, 10) ?? getLocalCalendarDate(),
      notes: item.notes ?? "",
      type: item.type ?? "expense",
      accountId: item.account_id ?? "",
      categoryId: item.category_id ?? null,
      createdById:
        item.created_by_profile?.id ?? item.created_by ?? profile?.id ?? "",
    });
  }

  // `?edit=<id>` (from /transactions/[id]): open that transaction's edit
  // dialog once it has loaded. Adjusted during render, once per id.
  const deepLinkedTransaction = useTransaction(requestedEditId).data;
  const [handledEditId, setHandledEditId] = useState<string | undefined>(undefined);
  if (deepLinkedTransaction && requestedEditId && handledEditId !== requestedEditId) {
    setHandledEditId(requestedEditId);
    // shortcut: transfer legs use the transfer dialog (keyed by group), so a link to one opens nothing; add when transfers get links.
    if (!(deepLinkedTransaction as any).transfer_group_id) openEditTransaction(deepLinkedTransaction);
  }

  async function handleDeleteEditedTransaction() {
    if (!editTransaction) return;
    await deleteTransaction.mutateAsync(editTransaction.id);
    show(t("transactions.deleteSuccess"));
    setDeleteConfirmationOpen(false);
    closeEditTransaction();
  }

  async function handleSaveTransaction() {
    if (!editTransaction || !householdId) return;

    const nextAmount = parseAmountInput(editTransaction.amount);
    if (
      validateTransactionEssentials({
        title: editTransaction.title,
        amount: editTransaction.amount,
        date: editTransaction.date,
        accountId: editTransaction.accountId,
      }).length > 0
    ) {
      return;
    }

    if (editBlockingFundingErrors.length > 0) {
      return;
    }

    const editedFields = {
      title: editTransaction.title.trim(),
      bank_description: editTransaction.bankDescription,
      notes: editTransaction.notes || null,
      category_id: editTransaction.categoryId,
      created_by:
        editTransaction.createdById ||
        profile?.id ||
        editTransaction.createdById,
    };
    // A reimbursement's income row: amount/date/type/account belong to the
    // reimbursement (the database rejects changing them here), so only the
    // descriptive fields are sent.
    try {
      await updateTransaction.mutateAsync({
        id: editTransaction.id,
        data: (editIsReimbursementIncome
          ? editedFields
          : {
              ...editedFields,
              amount: nextAmount,
              transaction_date: editTransaction.date,
              type: editTransaction.type,
              account_id: editTransaction.accountId,
            }) as any,
      });
    } catch (error) {
      show(saveErrorDetail(error));
      return;
    }

    // Tags only apply to expenses: save the user's selection, or clear any
    // saved tags if the transaction was just changed to income.
    const savedTagIds = editTagIdsQuery.data ?? [];
    const nextTagIds =
      editTransaction.type === "expense" ? editTagIds : savedTagIds.length > 0 ? [] : null;
    if (nextTagIds !== null) {
      try {
        await setTransactionTags.mutateAsync({
          transactionId: editTransaction.id,
          tagIds: nextTagIds,
        });
      } catch (error) {
        show(
          t("tags.assignError", {
            detail: error instanceof Error ? error.message : t("unknownError"),
          }),
        );
        return;
      }
    }

    // The transaction's own amount just changed above; keep the funding-
    // source breakdown consistent with it (see
    // TransactionAllocationsService.replace's ordering-contract docstring).
    // `editSplitWasOriginallySplit` covers the "user just turned split off"
    // case, where this write clears out the previously-saved allocations.
    //
    // An expense that has (or had) reimbursements saves its split and its
    // reimbursements together, atomically (save_transaction_funding, see
    // funding.ts); everything else keeps the plain allocations write.
    const editFinalReimbursements = editIsFundingExpense ? editResolvedReimbursements : [];
    const editReimbursementDiff = diffStagedReimbursements(editReimbursementsOriginal, editFinalReimbursements);
    const editUsesFunding =
      editIsFundingExpense && (editFinalReimbursements.length > 0 || editReimbursementsOriginal.length > 0);
    if (editUsesFunding) {
      if (editFundingDirty || hasStagedReimbursementChanges(editReimbursementDiff)) {
        try {
          await saveTransactionFunding.mutateAsync({
            transactionId: editTransaction.id,
            effectiveAllocations: editSplitEnabled
              ? editSplitAllocations.map((allocation) => ({
                  accountId: allocation.accountId as string,
                  amount: allocation.amount,
                }))
              : [],
            reimbursements: editFinalReimbursements.map((row) => ({
              id: row.id,
              payerName: row.payerName,
              amount: row.amount,
              note: row.note,
              accountId: row.accountId as string,
              receivedOn: row.receivedOn,
            })),
          });
        } catch (error) {
          show(saveErrorDetail(error));
          return;
        }
      }
    } else if (editSplitEnabled || editSplitWasOriginallySplit) {
      try {
        await saveTransactionAllocations.mutateAsync({
          transactionId: editTransaction.id,
          totalAmount: nextAmount,
          allocations: editSplitEnabled ? editSplitAllocations : [],
        });
      } catch (error) {
        // The transaction's own fields above already saved successfully;
        // only the funding-source breakdown failed to save. Surface it and
        // keep the edit modal open (instead of silently discarding the
        // failure) so the user can see the split didn't apply and retry --
        // re-submitting here is safe/idempotent, unlike the create flow.
        show(saveErrorDetail(error));
        return;
      }
    }

    show(t("transactions.updateSuccess"));
    closeEditTransaction();
  }

  const transferEditErrors = transferEdit ? validateTransferEdit(transferEdit) : [];

  async function handleSaveTransfer() {
    if (!transferEdit) return;
    const nextAmount = parseAmountInput(transferEdit.amount);
    if (validateTransferEdit(transferEdit).length > 0) return;

    try {
      await updateCompletedTransfer.mutateAsync({
        transferGroupId: transferEdit.transferGroupId,
        sourceAccountId: transferEdit.sourceAccountId,
        destinationAccountId: transferEdit.destinationAccountId,
        amount: nextAmount,
        title: transferEdit.title.trim(),
        notes: transferEdit.notes || null,
        transactionDate: transferEdit.date,
        categoryId: transferEdit.categoryId,
      });
    } catch (error) {
      show(saveErrorDetail(error));
      return;
    }
    show(t("transactions.transferUpdateSuccess"));
    setTransferEdit(null);
  }

  const latestSectionSubtitle =
    movementsSummaryQuery.data &&
    transactions.length < movementsSummaryQuery.data.movement_count
      ? t("transactions.latestSubtitleLoaded", {
          loaded: transactions.length,
          total: movementsSummaryQuery.data.movement_count,
        })
      : t("transactions.latestSubtitle", { count: transactions.length });

  return (
    <Page
      title={t("transactions.title")}
      subtitle={t("transactions.subtitle")}
      actions={
        <Button
          variant="secondary"
          icon="document-text-outline"
          label={t("statementImport.open")}
          onPress={() => router.push("/import-statement")}
        />
      }
      scrollViewProps={{
        onScroll: handleTransactionsScroll,
        scrollEventThrottle: 16,
      }}
    >
      <SegmentedControl
        accessibilityLabel={t("transactions.title")}
        value={activeView}
        onChange={setActiveView}
        options={[
          { value: "activity", label: t("transactions.views.activity") },
          { value: "scheduled", label: t("transactions.views.scheduled") },
        ]}
      />

      {activeView === "activity" ? (
        <>
          <Card>
            <Section
              title={t("transactions.filtersTitle")}
              subtitle={
                filtersOpen
                  ? t("transactions.filtersSubtitle")
                  : t("transactions.filtersCollapsed")
              }
              action={
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFiltersOpen((current) => !current)}
                  style={[
                    styles.filterToggle,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.surfaceMuted,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      filtersOpen
                        ? "chevron-up-outline"
                        : "chevron-down-outline"
                    }
                    size={18}
                    color={colors.text}
                  />
                  <Text
                    style={[styles.filterToggleLabel, { color: colors.text }]}
                  >
                    {(filtersOpen
                      ? t("transactions.hideFilters")
                      : t("transactions.showFilters")) +
                      (activeFilterChips.length > 0 ? ` · ${activeFilterChips.length}` : "")}
                  </Text>
                </Pressable>
              }
            >
              <View style={styles.alwaysVisibleSearchRow}>
                <Field
                  label={t("transactions.searchLabel")}
                  value={searchFilter}
                  onChangeText={setSearchFilter}
                  placeholder={t("transactions.searchPlaceholder")}
                />
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing(2), marginTop: spacing(3) }}>
                <SegmentedControl
              accessibilityLabel={t("transactions.filtersTitle")}
              value={filtersType}
              onChange={(item) => {
                setFiltersType(item);
                setCategoryFilter("all");
                if (item !== "transfer") {
                  setSourceAccountFilter("all");
                  setDestinationAccountFilter("all");
                } else {
                  setAccountFilterIds([]);
                }
              }}
              options={(["movements", "all", "income", "expense", "transfer"] as const).map((item) => ({
                value: item,
                label: t(`transactions.filters.${item}`),
              }))}
            />
                {pendingCaptureCount > 0 ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.push("/(protected)/notification-inbox" as any)}
                    style={({ pressed }) => [
                      { flexDirection: "row", alignItems: "center", gap: spacing(1.5), minHeight: 36, paddingHorizontal: spacing(3), borderRadius: 999, backgroundColor: colors.warningSoft },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons name="notifications-outline" size={14} color={colors.warning} />
                    <Text style={{ color: colors.warning, fontSize: 13, fontWeight: "600" }}>
                      {t("transactions.toReview", { count: pendingCaptureCount })}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {activeFilterChips.length > 0 ? (
                <View style={styles.activeFiltersRow}>
                  {activeFilterChips.map((chip) => (
                    <Pressable
                      key={chip.key}
                      accessibilityRole="button"
                      onPress={chip.onClear}
                      style={styles.activeFilterChip}
                    >
                      <Text style={styles.activeFilterChipText}>
                        {chip.label}
                      </Text>
                      <Ionicons
                        name="close-circle"
                        size={14}
                        color={colors.textSecondary}
                      />
                    </Pressable>
                  ))}
                  <Pressable
                    accessibilityRole="button"
                    onPress={clearAllFilters}
                    style={styles.clearAllButton}
                  >
                    <Text style={styles.clearAllButtonText}>
                      {t("transactions.clearAllFilters")}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              {filtersOpen ? (
                <View style={styles.filtersGrid}>
                  {filtersType === "transfer" ? (
                    <>
                      <View
                        style={[
                          styles.filterGridItem,
                          {
                            flexBasis: filterItemWidth,
                            maxWidth: filterItemWidth,
                          },
                        ]}
                      >
                        <GroupedAccountSelect
                          label={t("transactions.sourceAccount")}
                          accounts={accounts as any}
                          members={acceptedMembers as any}
                          value={sourceAccountFilter}
                          placeholder={t("transactions.allSourceAccounts")}
                          hint={t("transactions.sourceAccountHint")}
                          onChange={setSourceAccountFilter}
                          closeLabel={t("close", { defaultValue: "Close" })}
                          sharedLabel={t("dashboard.shared")}
                          unassignedLabel={t("settings.unnamedUser")}
                          allOption={{
                            value: "all",
                            label: t("transactions.allSourceAccounts"),
                          }}
                          typeLabels={{
                            bank: t("accounts.types.bank"),
                            cash: t("accounts.types.cash"),
                            savings: t("accounts.types.savings"),
                            credit_card: t("accounts.types.credit_card"),
                            investment: t("accounts.types.investment"),
                            ppr: t("accounts.types.ppr"),
                          }}
                        />
                      </View>
                      <View
                        style={[
                          styles.filterGridItem,
                          {
                            flexBasis: filterItemWidth,
                            maxWidth: filterItemWidth,
                          },
                        ]}
                      >
                        <GroupedAccountSelect
                          label={t("transactions.destinationAccount")}
                          accounts={accounts as any}
                          members={acceptedMembers as any}
                          value={destinationAccountFilter}
                          placeholder={t("transactions.allDestinationAccounts")}
                          hint={t("transactions.destinationAccountHint")}
                          onChange={setDestinationAccountFilter}
                          closeLabel={t("close", { defaultValue: "Close" })}
                          sharedLabel={t("dashboard.shared")}
                          unassignedLabel={t("settings.unnamedUser")}
                          allOption={{
                            value: "all",
                            label: t("transactions.allDestinationAccounts"),
                          }}
                          typeLabels={{
                            bank: t("accounts.types.bank"),
                            cash: t("accounts.types.cash"),
                            savings: t("accounts.types.savings"),
                            credit_card: t("accounts.types.credit_card"),
                            investment: t("accounts.types.investment"),
                            ppr: t("accounts.types.ppr"),
                          }}
                        />
                      </View>
                    </>
                  ) : null}
                  <View
                    style={[
                      styles.filterGridItem,
                      styles.filterChoiceGroup,
                      {
                        flexBasis: filterItemWidth,
                        maxWidth: filterItemWidth,
                        borderColor: colors.border,
                        backgroundColor: colors.surfaceMuted,
                      },
                    ]}
                  >
                    <View style={styles.filterGroupLabel}>
                      <Ionicons
                        name="swap-vertical-outline"
                        size={16}
                        color={colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.filterGroupLabelText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {t("transactions.sortBy")}
                      </Text>
                    </View>
                    <View style={styles.filterPills}>
                      <SegmentedControl
                        accessibilityLabel={t("transactions.sortBy")}
                        value={sortBy}
                        onChange={setSortBy}
                        options={(["newest", "oldest", "amount_desc", "amount_asc", "title_asc", "title_desc"] as const).map((item) => ({
                          value: item,
                          label: t(`transactions.sorts.${item}`),
                        }))}
                      />
                    </View>
                  </View>
                  {filtersType !== "transfer" ? (
                    <View
                      style={[
                        styles.filterGridItem,
                        {
                          flexBasis: filterItemWidth,
                          maxWidth: filterItemWidth,
                        },
                      ]}
                    >
                      <GroupedAccountFilterSelect
                        label={t("transactions.account")}
                        accounts={accounts as any}
                        members={acceptedMembers as any}
                        values={accountFilterIds}
                        allLabel={t("transactions.allAccounts")}
                        getSelectedCountLabel={(count) =>
                          t("transactions.accountsSelected", { count })
                        }
                        hint={t("transactions.selectAccountsHint")}
                        onChange={setAccountFilterIds}
                        closeLabel={t("close", { defaultValue: "Close" })}
                        confirmLabel={t("transactions.applyAccountFilter")}
                        sharedLabel={t("dashboard.shared")}
                        unassignedLabel={t("settings.unnamedUser")}
                        typeLabels={{
                          bank: t("accounts.types.bank"),
                          cash: t("accounts.types.cash"),
                          savings: t("accounts.types.savings"),
                          credit_card: t("accounts.types.credit_card"),
                          investment: t("accounts.types.investment"),
                          ppr: t("accounts.types.ppr"),
                        }}
                      />
                    </View>
                  ) : null}
                  <View
                    style={[
                      styles.filterGridItem,
                      {
                        flexBasis: filterItemWidth,
                        maxWidth: filterItemWidth,
                      },
                    ]}
                  >
                    <CategoryPicker
                      label={t("transactions.categoryFilter")}
                      placeholder={t("transactions.allCategories")}
                      hint={t("transactions.categoryFilterHint")}
                      categories={filterCategories as any}
                      selectedId={categoryFilter === "all" ? null : categoryFilter}
                      clearLabel={t("transactions.allCategories")}
                      onChange={(value) => setCategoryFilter(value ?? "all")}
                    />
                  </View>
                  <View
                    style={[
                      styles.filterGridItem,
                      {
                        flexBasis: filterItemWidth,
                        maxWidth: filterItemWidth,
                      },
                    ]}
                  >
                    <DropdownField
                      label={t("transactions.createdBy")}
                      valueLabel={selectedCreatorLabel}
                      placeholder={t("transactions.createdBy")}
                      hint={t("transactions.createdBy")}
                      selectedKey={createdByFilter}
                      onChange={setCreatedByFilter}
                      options={[
                        {
                          key: "all",
                          label: t("all", { defaultValue: "All" }),
                        },
                        {
                          key: currentUserId,
                          label: currentUserLabel,
                          subtitle: t("settings.you"),
                        },
                        ...accountMemberOptions
                          .filter((item) => item.id !== currentUserId)
                          .map((item) => ({ key: item.id, label: item.label })),
                      ]}
                    />
                  </View>
                  <View
                    style={[
                      styles.filterGridItem,
                      {
                        flexBasis: filterItemWidth,
                        maxWidth: filterItemWidth,
                      },
                    ]}
                  >
                    <View style={styles.filterRangeRow}>
                      <View style={{ flex: 1, minWidth: spacing(30) }}>
                        <DateFilterField
                          label={t("transactions.dateFrom")}
                          value={dateFrom}
                          onChange={setDateFrom}
                          placeholder={t("transactions.dateFromPlaceholder")}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: spacing(30) }}>
                        <DateFilterField
                          label={t("transactions.dateTo")}
                          value={dateTo}
                          onChange={setDateTo}
                          placeholder={t("transactions.dateToPlaceholder")}
                        />
                      </View>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.filterGridItem,
                      {
                        flexBasis: filterItemWidth,
                        maxWidth: filterItemWidth,
                      },
                    ]}
                  >
                    <View style={styles.filterRangeRow}>
                      <View style={{ flex: 1, minWidth: spacing(30) }}>
                        <Field
                          label={t("transactions.minAmountLabel")}
                          value={minAmountFilter}
                          onChangeText={setMinAmountFilter}
                          placeholder={t("transactions.minAmountPlaceholder")}
                          keyboardType="decimal-pad"
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: spacing(30) }}>
                        <Field
                          label={t("transactions.maxAmountLabel")}
                          value={maxAmountFilter}
                          onChangeText={setMaxAmountFilter}
                          placeholder={t("transactions.maxAmountPlaceholder")}
                          keyboardType="decimal-pad"
                        />
                      </View>
                    </View>
                  </View>
                </View>
              ) : null}
            </Section>
          </Card>


          {movementsSummaryQuery.data ? (
            <>
              {movementsSummaryQuery.isFetching ? (
                <Text
                  style={
                    {
                      color: colors.textSecondary,
                      fontSize: typography.fontSize[12],
                      marginBottom: spacing(1),
                    } as any
                  }
                >
                  {t("transactions.updating", { defaultValue: "Updating..." })}
                </Text>
              ) : null}
              <View style={styles.summaryBar}>
                <View style={styles.summaryBarItem}>
                <Text style={styles.summaryBarLabel}>
                  {t("transactions.summary.count", {
                    count: movementsSummaryQuery.data.movement_count,
                  })}
                </Text>
                <Text style={[styles.summaryBarValue, { color: colors.text }]}>
                  {movementsSummaryQuery.data.movement_count}
                </Text>
              </View>
              <View style={styles.summaryBarItem}>
                <Text style={styles.summaryBarLabel}>
                  {t("transactions.summary.income")}
                </Text>
                <Text
                  style={[
                    styles.summaryBarValue,
                    { color: colors.financialPositive },
                  ]}
                >
                  {displayCurrency(formatCurrency(movementsSummaryQuery.data.income_total), hideValues)}
                </Text>
              </View>
              <View style={styles.summaryBarItem}>
                <Text style={styles.summaryBarLabel}>
                  {t("transactions.summary.expense")}
                </Text>
                <Text
                  style={[
                    styles.summaryBarValue,
                    { color: colors.destructive },
                  ]}
                >
                  {displayCurrency(formatCurrency(movementsSummaryQuery.data.expense_total), hideValues)}
                </Text>
              </View>
              <View style={styles.summaryBarItem}>
                <Text style={styles.summaryBarLabel}>
                  {t("transactions.summary.net")}
                </Text>
                <Text
                  style={[
                    styles.summaryBarValue,
                    {
                      color:
                        movementsSummaryQuery.data.net_total < 0
                          ? colors.destructive
                          : colors.financialPositive,
                    },
                  ]}
                >
                  {displayCurrency(formatCurrency(movementsSummaryQuery.data.net_total), hideValues)}
                </Text>
              </View>
              </View>
            </>
          ) : null}

          <Section
            title={t("transactions.latestTitle")}
            subtitle={latestSectionSubtitle}
            action={
              <View style={styles.sectionActions}>
                <Button
                  label={
                    bulkSelectionOpen
                      ? t("transactions.bulk.cancelSelection")
                      : t("transactions.bulk.selectTransactions")
                  }
                  variant="secondary"
                  onPress={
                    bulkSelectionOpen ? closeBulkSelection : openBulkSelection
                  }
                />
              </View>
            }
          >
            {transactionsQuery.isPending ? (
              <SkeletonRows count={6} rowHeight={52} />
            ) : transactions.length ? (
              <>
                {bulkSelectionOpen ? (
                  <View style={styles.bulkActionBar}>
                    <View style={styles.bulkActionSummary}>
                      <Text style={styles.bulkActionTitle}>
                        {t("transactions.bulk.selected", {
                          count: selectedTransactionIds.size,
                        })}
                      </Text>
                      <Text style={styles.bulkActionHint}>
                        {bulkSelectionType
                          ? t("transactions.bulk.sameTypeHint", {
                              type:
                                bulkSelectionType === "transfer"
                                  ? t("transactions.movementKinds.transfer")
                                  : t(
                                      `transactions.types.${bulkSelectionType}`,
                                    ),
                            })
                          : t("transactions.bulk.chooseTypeHint")}
                      </Text>
                    </View>
                    <Button
                      label={t("transactions.bulk.selectLoaded")}
                      variant="secondary"
                      disabled={!bulkSelectionType}
                      onPress={selectLoadedBulkTransactions}
                    />
                    <View style={styles.bulkCategoryField}>
                      <CategoryPicker
                        label={t("transactions.bulk.category")}
                        placeholder={t("transactions.bulk.chooseCategory")}
                        hint={t("transactions.bulk.categoryHint")}
                        categories={bulkCategories as any}
                        selectedId={bulkCategoryId || null}
                        onChange={(value) => setBulkCategoryId(value ?? "")}
                      />
                    </View>
                    <Button
                      label={
                        isBulkApplyPending
                          ? t("saving")
                          : t("transactions.bulk.applyCategory")
                      }
                      disabled={
                        selectedTransactionIds.size === 0 ||
                        !bulkCategoryId ||
                        isBulkApplyPending
                      }
                      onPress={() => void applyBulkCategory(bulkCategoryId)}
                    />
                    <Button
                      label={t("transactions.bulk.clearCategory")}
                      variant="secondary"
                      disabled={
                        selectedTransactionIds.size === 0 ||
                        isBulkApplyPending
                      }
                      onPress={() => void applyBulkCategory(null)}
                    />
                  </View>
                ) : null}
                <Table
                  columns={
                    [
                      { label: t("transactions.titleLabel"), flex: 1.7 },
                      { label: t("transactions.notesLabel"), flex: 1.4 },
                      { label: t("transactions.transactionDate"), flex: 1.1 },
                      { label: t("transactions.account"), flex: 2.1 },
                      { label: t("transactions.amountLabel"), align: "right" },
                      { label: t("transactions.balanceAfter"), align: "right" },
                      { label: "", flex: 0.35, align: "right" },
                    ] as any
                  }
                >
                  {transactions.map((item: any, index: number) => {
                    // Use the movement's own kind, not the stored amount's
                    // sign (transactions.amount is always stored positive),
                    // to decide expense vs. income styling and the +/- sign.
                    const movementKind = resolveMovementKind(item);
                    const ownerTone = getTransactionAccountOwnerTone(item);
                    const rowTone =
                      movementKind === "transfer"
                        ? {
                            surface: colors.transferRow,
                            accent: colors.financialNeutral,
                          }
                        : ownerTone;
                    const allocationEntries = getAllocationEntries(item);
                    const isExpandedSplit =
                      item.is_split && expandedTransactionIds.has(item.id);
                    const visibleAllocationEntries = allocationEntries.slice(0, 2);
                    const hiddenAllocationCount =
                      allocationEntries.length - visibleAllocationEntries.length;

                    return (
                      <Fragment key={item.id}>
                      {showDateGroups &&
                      transactionDay(item.transaction_date) !==
                        transactionDay(transactions[index - 1]?.transaction_date) ? (
                        <TransactionDateHeading
                          label={formatDayHeading(transactionDay(item.transaction_date))}
                          total={(() => {
                            const day = transactionDay(item.transaction_date);
                            const net = dayTotals.get(day);
                            if (net === undefined || (day === lastLoadedDay && transactionsQuery.hasNextPage)) return undefined;
                            return <Amount value={Math.abs(net)} tone={net > 0 ? "income" : net < 0 ? "expense" : "neutral"} size="meta" />;
                          })()}
                        />
                      ) : null}
                      {/* DS v2: neutral rows; the owner stays visible as
                          the thin accent edge instead of a tinted fill. */}
                      <TableRow accentColor={rowTone.accent}>
                        {[
                        <TableCell key="title" flex={1.7}>
                          <TransactionIdentity
                            item={item}
                            movementKind={movementKind}
                            splitCount={allocationEntries.length}
                            splitExpanded={isExpandedSplit}
                            onToggleSplit={() => toggleTransactionExpanded(item.id)}
                          />
                        </TableCell>,
                        <TableCell key="notes" flex={1.4}>
                          {item.notes ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityState={{ expanded: expandedNoteIds.has(item.id) }}
                              accessibilityLabel={t(
                                expandedNoteIds.has(item.id)
                                  ? "transactions.hideFullNote"
                                  : "transactions.showFullNote",
                              )}
                              onPress={() => toggleNoteExpanded(item.id)}
                              style={({ pressed }) =>
                                [{ flexShrink: 1, maxWidth: "100%" }, pressed && styles.pressed] as any
                              }
                            >
                              <Text
                                style={[
                                  styles.transactionContext,
                                  responsive.isPhone && { textAlign: "right" },
                                ] as any}
                                numberOfLines={expandedNoteIds.has(item.id) ? undefined : 2}
                              >
                                {item.notes}
                              </Text>
                            </Pressable>
                          ) : (
                            <Text style={styles.transactionContext}>—</Text>
                          )}
                        </TableCell>,
                        <TableCell key="date" flex={1.1}>
                          <View style={{ gap: spacing(0.25) }}>
                            <Text style={styles.transactionAccount}>
                              {formatDate(item.transaction_date)}
                            </Text>
                            <Text style={styles.transactionContext}>
                              {t("transactions.createdAt", {
                                datetime: formatDateTime(item.created_at),
                              })}
                            </Text>
                          </View>
                        </TableCell>,
                        <TableCell key="account" flex={2.1}>
                          {item.is_split && allocationEntries.length > 0 ? (
                            <View style={{ gap: spacing(0.75) }}>
                              {visibleAllocationEntries.map((entry) => (
                                <View key={entry.id} style={{ gap: spacing(0.25) }}>
                                  <Text style={styles.transactionAccount} numberOfLines={1}>
                                    {allocationEntryName(entry)} ·{" "}
                                    {displayCurrency(formatCurrency(entry.amount), hideValues)}
                                  </Text>
                                  {!isSingleMemberHousehold ? (
                                    <View style={styles.personIdentity}>
                                      <Ionicons
                                        name="person-outline"
                                        size={13}
                                        color={colors.textSecondary}
                                      />
                                      <Text style={styles.transactionContext}>
                                        {getAllocationMemberLabel(entry)}
                                      </Text>
                                    </View>
                                  ) : null}
                                  {allocationEntryOriginalName(entry) ? (
                                    <Text style={styles.transactionContext} numberOfLines={1}>
                                      {t("transactions.originallyFrom", { source: allocationEntryOriginalName(entry) })}
                                    </Text>
                                  ) : null}
                                </View>
                              ))}
                              {hiddenAllocationCount > 0 ? (
                                <Text style={styles.transactionContext}>
                                  {t("transactions.split.moreSources", {
                                    count: hiddenAllocationCount,
                                  })}
                                </Text>
                              ) : null}
                              {linkChipLabel(item, movementKind) ? (
                                <Text style={styles.transactionContext} numberOfLines={1}>
                                  {linkChipLabel(item, movementKind)}
                                </Text>
                              ) : null}
                            </View>
                          ) : (
                            <View style={{ gap: spacing(0.25) }}>
                              <Text style={styles.transactionAccount}>
                                {movementKind === "transfer"
                                  ? `${item.source_account?.name ?? t("transactions.sourceAccount")} → ${item.destination_account?.name ?? t("transactions.destinationAccount")}`
                                  : getTransactionAccountLabel(item)}
                              </Text>
                              {!isSingleMemberHousehold ? (
                                <View style={styles.personIdentity}>
                                  <Ionicons
                                    name="person-outline"
                                    size={13}
                                    color={rowTone.accent}
                                  />
                                  <Text style={styles.transactionContext}>
                                    {getTransactionAccountOwnerLabel(item)}
                                  </Text>
                                </View>
                              ) : null}
                              {movementKind !== "transfer" && getOriginalSourceLabel(item) ? (
                                <Text style={styles.transactionContext} numberOfLines={1}>
                                  {t("transactions.originallyFrom", { source: getOriginalSourceLabel(item) })}
                                </Text>
                              ) : null}
                              {linkChipLabel(item, movementKind) ? (
                                <Text style={styles.transactionContext} numberOfLines={1}>
                                  {linkChipLabel(item, movementKind)}
                                </Text>
                              ) : null}
                            </View>
                          )}
                        </TableCell>,
                        <TableCell key="amount" align="right">
                          {/* Cash view: the original amount stays primary
                              (each account reimbursement is its own income
                              row, see 20260929000000_reimbursement_income_
                              transactions.sql); ReimbursedAmount adds one
                              compact reimbursed / net-cost line beneath it,
                              and renders just the amount when there is none. */}
                          <ReimbursedAmount
                            originalAmount={item.amount}
                            reimbursedTotal={
                              effectiveAmountByTransactionId.get(item.id)?.reimbursedTotal ?? 0
                            }
                            amountLabel={`${movementAmountSign(movementKind)}${displayCurrency(formatCurrency(item.amount), hideValues)}`}
                            amountColor={movementAmountColor(movementKind, colors)}
                            amountStyle={styles.transactionAmount}
                            formatAmount={(value) => displayCurrency(formatCurrency(value), hideValues)}
                          />
                        </TableCell>,
                        <TableCell key="balance" align="right">
                          {item.is_split && allocationEntries.length > 0 ? (
                            <View style={{ gap: spacing(0.75), alignItems: "flex-end" }}>
                              {visibleAllocationEntries.map((entry) => (
                                <View key={entry.id} style={{ alignItems: "flex-end" }}>
                                  <Text style={styles.transactionContext} numberOfLines={1}>
                                    {allocationEntryName(entry)}
                                    {!isSingleMemberHousehold
                                      ? ` · ${getAllocationMemberLabel(entry)}`
                                      : ""}
                                  </Text>
                                  <Text style={styles.transactionBalance} numberOfLines={1}>
                                    {entry.running_balance == null
                                      ? "—"
                                      : displayCurrency(formatCurrency(entry.running_balance), hideValues)}
                                  </Text>
                                </View>
                              ))}
                              {hiddenAllocationCount > 0 ? (
                                // Blank spacer so this column's row heights
                                // stay aligned with the "account" column's
                                // "+N more" line -- the count is already
                                // shown there, no need to repeat it here.
                                <Text style={styles.transactionContext}> </Text>
                              ) : null}
                            </View>
                          ) : item.movement_kind === "transfer" ? (
                            item.balance_after_transaction == null &&
                            item.destination_balance_after_transaction == null ? (
                              <Text style={styles.transactionBalance}>—</Text>
                            ) : (
                              <View style={{ gap: spacing(0.75), alignItems: "flex-end" }}>
                                <View style={{ alignItems: "flex-end" }}>
                                  <Text style={styles.transactionContext} numberOfLines={1}>
                                    {item.source_account?.name ?? t("transactions.sourceAccount")}
                                  </Text>
                                  <Text style={styles.transactionBalance}>
                                    {item.balance_after_transaction == null
                                      ? "—"
                                      : displayCurrency(formatCurrency(item.balance_after_transaction), hideValues)}
                                  </Text>
                                </View>
                                <View style={{ alignItems: "flex-end" }}>
                                  <Text style={styles.transactionContext} numberOfLines={1}>
                                    {item.destination_account?.name ?? t("transactions.destinationAccount")}
                                  </Text>
                                  <Text style={styles.transactionBalance}>
                                    {item.destination_balance_after_transaction == null
                                      ? "—"
                                      : displayCurrency(formatCurrency(item.destination_balance_after_transaction), hideValues)}
                                  </Text>
                                </View>
                              </View>
                            )
                          ) : item.balance_after_transaction == null ? (
                            <Text style={styles.transactionBalance}>—</Text>
                          ) : (
                            <View style={{ alignItems: "flex-end" }}>
                              <Text style={styles.transactionContext} numberOfLines={1}>
                                {getTransactionAccountLabel(item)}
                                {!isSingleMemberHousehold
                                  ? ` · ${getTransactionAccountOwnerLabel(item)}`
                                  : ""}
                              </Text>
                              <Text style={styles.transactionBalance}>
                                {displayCurrency(formatCurrency(item.balance_after_transaction), hideValues)}
                              </Text>
                            </View>
                          )}
                        </TableCell>,
                        <TableCell key="actions" flex={0.35} align="right" mobilePinned>
                          {bulkSelectionOpen ? (
                            <Pressable
                              accessibilityRole="checkbox"
                              accessibilityState={{
                                checked: selectedTransactionIds.has(item.id),
                                disabled:
                                  bulkSelectionType !== null &&
                                  getBulkItemType(item) !== bulkSelectionType,
                              }}
                              accessibilityLabel={t(
                                "transactions.bulk.selectTransaction",
                                { title: item.title },
                              )}
                              disabled={
                                bulkSelectionType !== null &&
                                getBulkItemType(item) !== bulkSelectionType
                              }
                              onPress={() => toggleBulkTransaction(item)}
                              style={[
                                styles.bulkCheckbox,
                                selectedTransactionIds.has(item.id) &&
                                  styles.bulkCheckboxSelected,
                                bulkSelectionType !== null &&
                                  getBulkItemType(item) !== bulkSelectionType &&
                                  styles.bulkCheckboxDisabled,
                              ]}
                            >
                              <Ionicons
                                name={
                                  selectedTransactionIds.has(item.id)
                                    ? "checkmark"
                                    : "ellipse-outline"
                                }
                                size={18}
                                color={
                                  selectedTransactionIds.has(item.id)
                                    ? colors.primaryForeground
                                    : colors.textSecondary
                                }
                              />
                            </Pressable>
                          ) : item.movement_kind !== "transfer" ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={t("transactions.editTitle")}
                              onPress={() => openEditTransaction(item)}
                              style={({ pressed }) =>
                                [
                                  styles.menuButton,
                                  pressed && styles.pressed,
                                ] as any
                              }
                            >
                              <Ionicons
                                name="create-outline"
                                size={18}
                                color={colors.text}
                              />
                            </Pressable>
                          ) : (
                            <View
                              style={{ flexDirection: "row", gap: spacing(1) }}
                            >
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={t(
                                  "transactions.editTransfer",
                                )}
                                onPress={() =>
                                  setTransferEdit({
                                    transferGroupId: item.transfer_group_id,
                                    title: item.title ?? "",
                                    amount: String(item.amount ?? ""),
                                    date:
                                      item.transaction_date?.slice?.(0, 10) ??
                                      "",
                                    notes: item.notes ?? "",
                                    sourceAccountId:
                                      item.source_account_id ?? "",
                                    destinationAccountId:
                                      item.destination_account_id ?? "",
                                    categoryId: item.category_id ?? null,
                                  })
                                }
                                style={({ pressed }) =>
                                  [
                                    styles.menuButton,
                                    pressed && styles.pressed,
                                  ] as any
                                }
                              >
                                <Ionicons
                                  name="create-outline"
                                  size={18}
                                  color={colors.text}
                                />
                              </Pressable>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={t(
                                  "transactions.deleteTransfer",
                                )}
                                onPress={() => setTransferToDelete(item)}
                                style={({ pressed }) =>
                                  [
                                    styles.menuButton,
                                    pressed && styles.pressed,
                                  ] as any
                                }
                              >
                                <Ionicons
                                  name="trash-outline"
                                  size={18}
                                  color={colors.destructive}
                                />
                              </Pressable>
                            </View>
                          )}
                        </TableCell>,
                        ].filter(Boolean)}
                      </TableRow>
                      {isExpandedSplit ? (
                        <View
                          style={[
                            styles.splitBreakdown,
                            {
                              backgroundColor: colors.surfaceMuted,
                              borderColor: colors.border,
                            },
                          ] as any}
                        >
                          <View style={styles.splitBreakdownHeaderRow}>
                            <Ionicons
                              name="pricetag-outline"
                              size={14}
                              color={colors.textSecondary}
                            />
                            <Text style={styles.splitBreakdownHeaderLabel}>
                              {t("transactions.split.breakdownCategoryLabel")}:{" "}
                            </Text>
                            <Text style={styles.transactionAccount}>
                              {getCategoryBreadcrumb(item, movementKind)}
                            </Text>
                          </View>
                          {allocationEntries.map((entry) => (
                            <View key={entry.id} style={styles.splitBreakdownEntryRow}>
                              <Ionicons
                                name={
                                  entry.source_type === "pot"
                                    ? "wallet-outline"
                                    : "card-outline"
                                }
                                size={15}
                                color={colors.primary}
                              />
                              <Text
                                style={[styles.transactionAccount, { flex: 1.4 }] as any}
                                numberOfLines={1}
                              >
                                {allocationEntryName(entry)}
                              </Text>
                              <View style={styles.personIdentity}>
                                <Ionicons
                                  name="person-outline"
                                  size={13}
                                  color={colors.textSecondary}
                                />
                                <Text style={styles.transactionContext}>
                                  {getAllocationMemberLabel(entry)}
                                </Text>
                              </View>
                              <View style={{ alignItems: "flex-end" }}>
                                <Text
                                  style={[
                                    styles.transactionAmount,
                                    { color: movementAmountColor(movementKind, colors) },
                                  ]}
                                >
                                  {displayCurrency(formatCurrency(entry.amount), hideValues)}
                                </Text>
                                {entry.running_balance != null ? (
                                  <Text style={styles.transactionContext}>
                                    {t("transactions.split.balanceAfterEntry", {
                                      amount: displayCurrency(
                                        formatCurrency(entry.running_balance),
                                        hideValues,
                                      ),
                                    })}
                                  </Text>
                                ) : null}
                              </View>
                            </View>
                          ))}
                        </View>
                      ) : null}
                      </Fragment>
                    );
                  })}
                </Table>
                {transactionsQuery.isFetchingNextPage ? (
                  <Text
                    style={
                      {
                        color: colors.textSecondary,
                        marginTop: spacing(2),
                      } as any
                    }
                  >
                    {t("loading", { defaultValue: "Loading more..." })}
                  </Text>
                ) : transactionsQuery.hasNextPage ? (
                  <Button
                    label={t("loadMore", { defaultValue: "Load more" })}
                    variant="secondary"
                    onPress={() => void transactionsQuery.fetchNextPage()}
                  />
                ) : null}
              </>
            ) : (
              <EmptyState
                title={t("transactions.emptyTitle", {
                  defaultValue: t("transactions.latestTitle"),
                })}
                description={t("transactions.latestSubtitle", { count: 0 })}
                icon="receipt-outline"
                actionLabel={t("transactions.addTransaction")}
                onAction={openAddSheet}
              />
            )}
          </Section>
        </>
      ) : (
        <TransfersContent embedded showCreate={false} />
      )}

      <DialogBackdrop visible={transferEdit !== null} onClose={() => setTransferEdit(null)}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View
              style={[
                styles.modalCard,
                {
                  width: responsive.isPhone ? "100%" : spacing(120),
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                },
              ]}
            >
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {t("transactions.editTransfer")}
              </Text>
              {transferEdit ? (
                <>
                  <Field
                    label={t("transactions.titleLabel")}
                    value={transferEdit.title}
                    onChangeText={(title) =>
                      setTransferEdit((current) =>
                        current ? { ...current, title } : current,
                      )
                    }
                  />
                  <Field
                    label={t("transactions.amountLabel")}
                    value={transferEdit.amount}
                    keyboardType="decimal-pad"
                    onChangeText={(amount) =>
                      setTransferEdit((current) =>
                        current ? { ...current, amount } : current,
                      )
                    }
                  />
                  <DatePickerField
                    label={t("transactions.dateLabel")}
                    value={transferEdit.date}
                    placeholder={t("transactions.dateLabel")}
                    onChange={(date) =>
                      setTransferEdit((current) =>
                        current ? { ...current, date } : current,
                      )
                    }
                  />
                  <GroupedAccountSelect
                    label={t("transactions.sourceAccount")}
                    accounts={accounts as any}
                    members={acceptedMembers as any}
                    value={transferEdit.sourceAccountId}
                    placeholder={t("transactions.sourceAccount")}
                    allowedAccountIds={accounts
                      .filter((account: any) => account.id !== transferEdit.destinationAccountId)
                      .map((account: any) => account.id)}
                    onChange={(sourceAccountId) =>
                      setTransferEdit((current) =>
                        current ? { ...current, sourceAccountId } : current,
                      )
                    }
                    closeLabel={t("close", { defaultValue: "Close" })}
                    sharedLabel={t("dashboard.shared")}
                    unassignedLabel={t("settings.unnamedUser")}
                    typeLabels={{
                      bank: t("accounts.types.bank"),
                      cash: t("accounts.types.cash"),
                      savings: t("accounts.types.savings"),
                      credit_card: t("accounts.types.credit_card"),
                      investment: t("accounts.types.investment"),
                      ppr: t("accounts.types.ppr"),
                    }}
                  />
                  <Pressable
                    onPress={() =>
                      setTransferEdit((current) =>
                        current
                          ? {
                              ...current,
                              sourceAccountId: current.destinationAccountId,
                              destinationAccountId: current.sourceAccountId,
                            }
                          : current,
                      )
                    }
                    disabled={!transferEdit.sourceAccountId || !transferEdit.destinationAccountId}
                    accessibilityRole="button"
                    accessibilityLabel={t("transfers.swapAccounts")}
                    hitSlop={8}
                    style={({ pressed }) => ({
                      alignSelf: "center",
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                      alignItems: "center",
                      justifyContent: "center",
                      opacity:
                        !transferEdit.sourceAccountId || !transferEdit.destinationAccountId
                          ? 0.4
                          : pressed
                            ? 0.7
                            : 1,
                    })}
                  >
                    <Ionicons name="swap-vertical-outline" size={20} color={colors.primary} />
                  </Pressable>
                  <GroupedAccountSelect
                    label={t("transactions.destinationAccount")}
                    accounts={accounts as any}
                    members={acceptedMembers as any}
                    value={transferEdit.destinationAccountId}
                    placeholder={t("transactions.destinationAccount")}
                    allowedAccountIds={accounts
                      .filter((account: any) => account.id !== transferEdit.sourceAccountId)
                      .map((account: any) => account.id)}
                    onChange={(destinationAccountId) =>
                      setTransferEdit((current) =>
                        current ? { ...current, destinationAccountId } : current,
                      )
                    }
                    closeLabel={t("close", { defaultValue: "Close" })}
                    sharedLabel={t("dashboard.shared")}
                    unassignedLabel={t("settings.unnamedUser")}
                    typeLabels={{
                      bank: t("accounts.types.bank"),
                      cash: t("accounts.types.cash"),
                      savings: t("accounts.types.savings"),
                      credit_card: t("accounts.types.credit_card"),
                      investment: t("accounts.types.investment"),
                      ppr: t("accounts.types.ppr"),
                    }}
                  />
                  <CategoryPicker
                    label={t("transactions.categoryFilter")}
                    placeholder={t("none")}
                    categories={
                      // "account" categories are this field's original
                      // purpose; "expense" categories are what a Monthly
                      // Budget allocation assigns (e.g. "Investments",
                      // "Savings > PPR") -- both must be selectable here,
                      // or a budget-generated transfer's already-assigned
                      // category would show as unselected, and saving would
                      // silently clear it.
                      allCategories.filter(
                        (category: any) => category.type === "account" || category.type === "expense",
                      ) as any
                    }
                    selectedId={transferEdit.categoryId ?? null}
                    clearLabel={t("none")}
                    onChange={(categoryId) =>
                      setTransferEdit((current) =>
                        current ? { ...current, categoryId } : current,
                      )
                    }
                  />
                  <Field
                    label={t("transactions.notesLabel")}
                    value={transferEdit.notes}
                    multiline
                    onChangeText={(notes) =>
                      setTransferEdit((current) =>
                        current ? { ...current, notes } : current,
                      )
                    }
                  />
                  {householdId ? (
                    <ReplenishmentLinksSection
                      kind="transfer"
                      householdId={householdId}
                      transferGroupId={transferEdit.transferGroupId}
                      accountNames={accountNames}
                      onLeave={() => setTransferEdit(null)}
                    />
                  ) : null}
                </>
              ) : null}
              {transferEditErrors.length > 0 ? (
                <Text
                  accessibilityLiveRegion="polite"
                  style={{ color: colors.textSecondary, fontSize: typography.fontSize[13] } as any}
                >
                  {t("transfers.missingFields", {
                    fields: transferEditErrors
                      .map((error) => t(`transactions.transferEditErrors.${error}`))
                      .join(", "),
                  })}
                </Text>
              ) : null}
              <View style={styles.modalActions}>
                <Button
                  label={t("cancel")}
                  variant="secondary"
                  onPress={() => setTransferEdit(null)}
                />
                <Button
                  label={
                    updateCompletedTransfer.isPending
                      ? t("saving")
                      : t("transactions.saveTransfer")
                  }
                  disabled={updateCompletedTransfer.isPending || transferEditErrors.length > 0}
                  onPress={() => void handleSaveTransfer()}
                />
              </View>
            </View>
          </ScrollView>
      </DialogBackdrop>

      <DialogBackdrop visible={transferToDelete !== null} onClose={() => setTransferToDelete(null)}>
          <View style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {t("transactions.deleteTransferTitle")}
            </Text>
            <Text style={{ color: colors.textSecondary }}>
              {t("transactions.deleteTransferMessage", {
                title: transferToDelete?.title,
              })}
            </Text>
            <View style={styles.modalActions}>
              <Button
                label={t("cancel")}
                variant="secondary"
                onPress={() => setTransferToDelete(null)}
              />
              <Button
                label={
                  deleteCompletedTransfer.isPending
                    ? t("deleting")
                    : t("transactions.deleteTransfer")
                }
                variant="danger"
                disabled={deleteCompletedTransfer.isPending}
                onPress={() => {
                  const groupId = transferToDelete?.transfer_group_id;
                  if (!groupId) return;
                  void deleteCompletedTransfer
                    .mutateAsync(groupId)
                    .then(() => {
                      show(t("transactions.transferDeleteSuccess"));
                      setTransferToDelete(null);
                    });
                }}
              />
            </View>
          </View>
      </DialogBackdrop>

      <View style={styles.floatingCreateSpacer} />

      <DialogBackdrop visible={editTransaction !== null} onClose={closeEditTransaction}>
          <View style={[styles.modalCard, styles.editModalCard]}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={styles.createModalScroll}
              contentContainerStyle={styles.editModalContent}
              showsVerticalScrollIndicator
            >
              <View
                style={
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing(2),
                  } as any
                }
              >
                <Ionicons
                  name="pencil-outline"
                  size={18}
                  color={colors.primary}
                />
                <Text style={styles.modalTitle}>
                  {t("transactions.editTitle")}
                </Text>
              </View>
              <Text style={styles.modalSubtitle}>
                {t("settings.editDetails")}
              </Text>
              {editTransaction ? (
                <>
                  {editIsReimbursementIncome && editReimbursementLinkQuery.data ? (
                    <View
                      style={{
                        gap: spacing(1),
                        padding: spacing(3),
                        borderWidth: 1,
                        borderColor: colors.primary,
                        borderRadius: radius.lg,
                        backgroundColor: colors.primarySoft,
                      }}
                    >
                      <Text style={{ color: colors.text, fontWeight: typography.fontWeight.semibold as any }}>
                        {t("transactions.reimbursements.managedTitle")}
                      </Text>
                      <Text style={{ color: colors.textSecondary }}>
                        {t("transactions.reimbursements.managedBody", {
                          payer: editReimbursementLinkQuery.data.reimbursement.payer_name,
                          expense: editReimbursementLinkQuery.data.expenseTitle ?? "",
                        })}
                      </Text>
                    </View>
                  ) : null}
                  {/* Same layout as the create form (see
                      transaction-form-sections.tsx): Essentials -> Payment
                      -> More details. A reimbursement's income row keeps
                      its type/amount/date read-only. */}
                  <EssentialsSection
                    typeSelector={
                      !editIsReimbursementIncome ? (
                        <View style={{ gap: spacing(1.5) } as any}>
                        <SegmentedControl
                          value={editTransaction.type}
                          onChange={(item) =>
                            setEditTransaction((current) =>
                              current ? { ...current, type: item, categoryId: null } : current,
                            )
                          }
                          options={(["income", "expense"] as const).map((item) => ({
                            value: item,
                            label: t(`transactions.types.${item}`),
                          }))}
                        />
                        {/* Next to the type it is about, not under the date. */}
                        {editTransaction.type !== "expense" &&
                        (editReimbursementsQuery.data?.length ?? 0) > 0 ? (
                          <View
                            accessibilityRole="alert"
                            style={{ flexDirection: "row", gap: spacing(1.5), alignItems: "flex-start" } as any}
                          >
                            <Ionicons name="warning-outline" size={16} color={colors.warning} />
                            <Text style={{ flex: 1, color: colors.warning, fontSize: typography.fontSize[13] } as any}>
                              {t("transactions.reimbursements.typeChangeWarning", {
                                count: editReimbursementsQuery.data?.length ?? 0,
                              })}
                            </Text>
                          </View>
                        ) : null}
                        </View>
                      ) : null
                    }
                    amount={
                      !editIsReimbursementIncome ? (
                        <Field
                          label={t("transactions.amountLabel")}
                          value={editTransaction.amount}
                          onChangeText={(value) =>
                            setEditTransaction((current) =>
                              current ? { ...current, amount: value } : current,
                            )
                          }
                          keyboardType="decimal-pad"
                          style={styles.amountFieldProminent}
                        />
                      ) : null
                    }
                    title={
                      <Field
                        label={t("transactions.titleLabel")}
                        value={editTransaction.title}
                        onChangeText={(value) =>
                          setEditTransaction((current) =>
                            current ? { ...current, title: value } : current,
                          )
                        }
                      />
                    }
                    category={
                      <CategoryPicker
                        label={t("transactions.categories")}
                        placeholder={t("transactions.categories")}
                        hint={t("transactions.categories")}
                        categories={categories as any}
                        selectedId={editTransaction.categoryId}
                        clearLabel={t("none")}
                        onChange={(value) =>
                          setEditTransaction((current) =>
                            current ? { ...current, categoryId: value } : current,
                          )
                        }
                      />
                    }
                    date={
                      !editIsReimbursementIncome ? (
                        <SharedDatePickerField
                          label={t("transactions.dateLabel")}
                          value={editTransaction.date}
                          onChange={(value) =>
                            setEditTransaction((current) =>
                              current ? { ...current, date: value } : current,
                            )
                          }
                          placeholder={t("transactions.datePlaceholder", {
                            defaultValue: "DD-MM-YYYY",
                          })}
                        />
                      ) : null
                    }
                  >
                  </EssentialsSection>
                  {editTransaction.bankDescription ? (
                    <Text style={{ color: colors.textSecondary, fontSize: typography.fontSize[13] }}>
                      {t("transactions.originalBankText")}: {editTransaction.bankDescription}
                    </Text>
                  ) : null}
                  {householdId ? (
                    <TransactionEditAiSuggestions
                      transaction={editTransaction}
                      householdId={householdId}
                      userId={profile?.id ?? null}
                      accountType={accounts.find((account: any) => account.id === editTransaction.accountId)?.type ?? "bank"}
                      categories={categories}
                      onApply={(suggestion: AiSuggestion) => setEditTransaction((current) => {
                        if (!current) return current;
                        if (suggestion.kind === "category" && typeof suggestion.payload.category_id === "string") {
                          return { ...current, categoryId: suggestion.payload.category_id };
                        }
                        if (suggestion.kind === "description" && typeof suggestion.payload.description === "string") {
                          return {
                            ...current,
                            title: suggestion.payload.description,
                            bankDescription: current.bankDescription ?? current.title,
                          };
                        }
                        return current;
                      })}
                    />
                  ) : null}
                  {editTransaction.type === "income" && !editIsReimbursementIncome ? (
                    <Button
                      variant="secondary"
                      icon="git-network-outline"
                      label={t("transactions.monthMoneyFlow")}
                      onPress={() => {
                        const incomeId = editTransaction.id;
                        closeEditTransaction();
                        router.push({
                          pathname: "/(protected)/replenishment-flow",
                          params: { income: incomeId },
                        });
                      }}
                    />
                  ) : null}
                  <PaymentBreakdownSection
                    bare={editIsReimbursementIncome}
                    originalAmount={editAmountValue}
                    reimbursements={
                      editTransaction.type === "expense" && editReimbursementEnabled
                        ? editReimbursements
                        : []
                    }
                    reimbursedBy={
                      editTransaction.type === "expense" && !editPaymentReady ? (
                        <SkeletonRows count={2} rowHeight={36} />
                      ) : editTransaction.type === "expense" ? (
                        <ReimbursementSection
                          mode="staged"
                          receivingAccountIds={editSplitEnabled ? editSplitAccountIds : undefined}
                          enabled={editReimbursementEnabled}
                          onToggleEnabled={setEditReimbursementEnabled}
                          toggleDisabled={!editPaymentReady}
                          fixedAccountId={editTransaction.accountId || null}
                          originalAmount={editAmountValue}
                          value={editReimbursements}
                          onChange={setEditReimbursements}
                          accounts={accounts as any}
                          members={
                            (membersQuery.data ?? []).filter(
                              (member) => member.status === "accepted",
                            ) as any
                          }
                          pots={splitPots}
                          accountTypeLabels={{
                            bank: t("accounts.types.bank"),
                            cash: t("accounts.types.cash"),
                            savings: t("accounts.types.savings"),
                            credit_card: t("accounts.types.credit_card"),
                            investment: t("accounts.types.investment"),
                            ppr: t("accounts.types.ppr"),
                          }}
                          sharedLabel={t("dashboard.shared")}
                          unassignedLabel={t("settings.unnamedUser")}
                          closeLabel={t("close", { defaultValue: "Close" })}
                        />
                      ) : null
                    }
                  >
                  {editSplitEnabled || editIsReimbursementIncome || !editPaymentReady ? null : (
                    <GroupedAccountSelect
                      label={t("transactions.account")}
                      accounts={accounts as any}
                      members={
                        (membersQuery.data ?? []).filter(
                          (member) => member.status === "accepted",
                        ) as any
                      }
                      value={editTransaction.accountId}
                      placeholder={t("transactions.selectAccount")}
                      hint={t("transactions.selectAccountHint", {
                        defaultValue: t("transactions.account"),
                      })}
                      onChange={(value) =>
                        setEditTransaction((current) =>
                          current ? { ...current, accountId: value } : current,
                        )
                      }
                      closeLabel={t("close", { defaultValue: "Close" })}
                      sharedLabel={t("dashboard.shared")}
                      unassignedLabel={t("settings.unnamedUser")}
                      typeLabels={{
                        bank: t("accounts.types.bank"),
                        cash: t("accounts.types.cash"),
                        savings: t("accounts.types.savings"),
                        credit_card: t("accounts.types.credit_card"),
                        investment: t("accounts.types.investment"),
                        ppr: t("accounts.types.ppr"),
                      }}
                    />
                  )}
                  {!editIsReimbursementIncome && !editPaymentReady ? (
                    <SkeletonRows count={2} rowHeight={36} />
                  ) : !editIsReimbursementIncome &&
                  editTransaction.type === "expense" &&
                  editFullyReimbursed &&
                  !editSplitEnabled ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                      {t("transactions.paymentBreakdown.splitUnavailable")}
                    </Text>
                  ) : !editIsReimbursementIncome ? (
                  <>
                  {editFundingErrors.includes("pots_with_reimbursements") ? (
                    <Text style={{ color: colors.destructive, fontSize: 13 }}>
                      {t("transactions.paymentBreakdown.potsWithReimbursements")}
                    </Text>
                  ) : null}
                  <SplitAllocationsEditor
                    enabled={editSplitEnabled}
                    onToggleEnabled={setEditSplitEnabled}
                    totalAmount={editSplitTotal}
                    zeroAllowedTargetKeys={receivingAccountKeys(editReimbursementTargets)}
                    layout="table"
                    receivedByAccountId={receivedByAccount(editReimbursementTargets)}
                    accounts={accounts as any}
                    members={
                      (membersQuery.data ?? []).filter(
                        (member) => member.status === "accepted",
                      ) as any
                    }
                    pots={splitPots}
                    allocations={editSplitAllocations}
                    onChangeAllocations={setEditSplitAllocations}
                    inputMode={editSplitInputMode}
                    onChangeInputMode={setEditSplitInputMode}
                    accountTypeLabels={{
                      bank: t("accounts.types.bank"),
                      cash: t("accounts.types.cash"),
                      savings: t("accounts.types.savings"),
                      credit_card: t("accounts.types.credit_card"),
                      investment: t("accounts.types.investment"),
                      ppr: t("accounts.types.ppr"),
                    }}
                    sharedLabel={t("dashboard.shared")}
                    unassignedLabel={t("settings.unnamedUser")}
                    closeLabel={t("close", { defaultValue: "Close" })}
                  />
                  </>
                  ) : null}
                  </PaymentBreakdownSection>
                  {editTransaction.type === "expense" && !editIsReimbursementIncome && householdId ? (
                    <ReplenishmentLinksSection
                      kind="expense"
                      householdId={householdId}
                      expenseId={editTransaction.id}
                      accountNames={accountNames}
                      onLeave={closeEditTransaction}
                    />
                  ) : null}
                  {!editIsReimbursementIncome && !editSplitEnabled && householdId ? (
                    <MarkAsTransferSection
                      householdId={householdId}
                      transaction={{
                        id: editTransaction.id,
                        accountId: editTransaction.accountId,
                        type: editTransaction.type,
                        amount: editAmountValue,
                        date: editTransaction.date,
                        categoryId: editTransaction.categoryId,
                      }}
                      accountNames={accountNames}
                      onPaired={closeEditTransaction}
                    />
                  ) : null}
                  <MoreDetailsSection
                    summary={[
                      editTransaction.createdById && editTransaction.createdById !== profile?.id
                        ? t("transactions.moreDetails.by", {
                            name: memberLabelMap.get(editTransaction.createdById) ?? t("settings.unnamedUser"),
                          })
                        : null,
                      editTransaction.type === "expense" && (editTagIds ?? editTagIdsQuery.data ?? []).length > 0
                        ? t("transactions.moreDetails.tags", {
                            count: (editTagIds ?? editTagIdsQuery.data ?? []).length,
                          })
                        : null,
                      editTransaction.notes?.trim() ? t("transactions.moreDetails.hasNotes") : null,
                      (editAttachmentsQuery.data?.length ?? 0) > 0
                        ? t("transactions.moreDetails.attachments", {
                            count: editAttachmentsQuery.data?.length ?? 0,
                          })
                        : null,
                    ].filter((part): part is string => Boolean(part))}
                  >
                    <HouseholdMemberSelect
                      label={t("transactions.createdBy")}
                      members={(membersQuery.data ?? []).filter(
                        (member) => member.status === "accepted",
                      )}
                      value={editTransaction.createdById || profile?.id || ""}
                      placeholder={t("transactions.createdByPlaceholder")}
                      onChange={(value) =>
                        setEditTransaction((current) =>
                          current ? { ...current, createdById: value } : current,
                        )
                      }
                    />
                    {editTransaction.type === "expense" ? (
                      <TagPicker
                        selectedIds={editTagIds ?? editTagIdsQuery.data ?? []}
                        onChange={setEditTagIds}
                        disabled={editTagIdsQuery.isLoading}
                      />
                    ) : null}
                    <Field
                      label={t("transactions.notesLabel")}
                      value={editTransaction.notes}
                      multiline
                      onChangeText={(value) =>
                        setEditTransaction((current) =>
                          current ? { ...current, notes: value } : current,
                        )
                      }
                      placeholder={t("transactions.notesPlaceholder")}
                    />
                  <View style={styles.editAttachmentsSection}>
                    <View style={styles.editAttachmentsHeading}>
                      <Ionicons
                        name="attach-outline"
                        size={18}
                        color={colors.primary}
                      />
                      <Text style={styles.editAttachmentsTitle}>
                        {t("transactions.attachmentsTitle")}
                      </Text>
                    </View>
                    {editAttachmentsQuery.isPending ? (
                      <Text style={styles.editAttachmentsStatus}>
                        {t("transactions.loadingAttachments")}
                      </Text>
                    ) : editAttachmentsQuery.isError ? (
                      <View style={styles.editAttachmentsError}>
                        <Text style={styles.editAttachmentsStatus}>
                          {t("transactions.attachmentsLoadError")}
                        </Text>
                        <Button
                          label={t("retry")}
                          variant="secondary"
                          onPress={() => void editAttachmentsQuery.refetch()}
                        />
                      </View>
                    ) : editAttachmentsQuery.data?.length ? (
                      <View style={styles.editAttachmentsList}>
                        {editAttachmentsQuery.data.map((savedAttachment) => (
                          <View
                            key={savedAttachment.id}
                            style={styles.editAttachmentItem}
                          >
                            <AttachmentPreview
                              uri={savedAttachment.signedUrl}
                              mimeType={savedAttachment.mime_type}
                              fileName={savedAttachment.file_name}
                              previewLabel={t("transactions.attachmentPreview")}
                              openLabel={t("transactions.openAttachment")}
                            />
                            <Text style={styles.editAttachmentMeta}>
                              {(savedAttachment.file_size / 1024).toFixed(1)} KB
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text style={styles.editAttachmentsStatus}>
                        {t("transactions.noAttachments")}
                      </Text>
                    )}
                  </View>
                  </MoreDetailsSection>
                </>
              ) : null}
            </ScrollView>
            {/* Fixed footer (same pattern as the create wizard): Delete /
                Cancel / Save stay visible however long the form gets. */}
            {editTransaction ? (
              <View
                style={[
                  styles.createModalFooter,
                  { borderColor: colors.border, flexDirection: "column", alignItems: "stretch" },
                ]}
              >
                {deleteConfirmationOpen ? (
                  <View
                    style={{
                      gap: spacing(2),
                      padding: spacing(3),
                      borderWidth: 1,
                      borderColor: colors.destructive,
                      borderRadius: radius.lg,
                      backgroundColor: colors.surfaceMuted,
                    }}
                  >
                    <Text
                      style={{
                        color: colors.destructive,
                        fontWeight: typography.fontWeight.bold,
                      }}
                    >
                      {t("transactions.deleteTitle")}
                    </Text>
                    <Text style={{ color: colors.textSecondary }}>
                      {t("transactions.deleteMessage")}
                    </Text>
                    <View style={styles.modalActions}>
                      <Button
                        label={t("cancel")}
                        variant="secondary"
                        onPress={() => setDeleteConfirmationOpen(false)}
                        disabled={deleteTransaction.isPending}
                      />
                      <Button
                        label={
                          deleteTransaction.isPending
                            ? t("deleting")
                            : t("transactions.delete")
                        }
                        variant="danger"
                        onPress={() => void handleDeleteEditedTransaction()}
                        disabled={deleteTransaction.isPending}
                      />
                    </View>
                  </View>
                ) : null}
                {!deleteConfirmationOpen ? (
                  <View style={styles.editFooterActions}>
                    {/* Delete apart on the left, away from Save. */}
                    {!editIsReimbursementIncome ? (
                    <Button
                      label={t("transactions.delete")}
                      variant="danger"
                      onPress={() => setDeleteConfirmationOpen(true)}
                      disabled={
                        updateTransaction.isPending ||
                        deleteTransaction.isPending
                      }
                    />
                    ) : <View />}
                    <View style={[styles.modalActions, styles.editFooterPrimary]}>
                    <Button
                      label={t("cancel")}
                      variant="secondary"
                      onPress={closeEditTransaction}
                      disabled={deleteTransaction.isPending}
                    />
                    <Button
                      label={
                        updateTransaction.isPending
                          ? t("saving")
                          : t("transactions.saveChanges", {
                              defaultValue: t("settings.saveChanges"),
                            })
                      }
                      onPress={() => void handleSaveTransaction()}
                      disabled={
                        updateTransaction.isPending ||
                        deleteTransaction.isPending ||
                        saveTransactionAllocations.isPending ||
                        saveTransactionFunding.isPending ||
                        isSavingEditReimbursements ||
                        !editPaymentReady ||
                        editFundingNormalizedId !== editTransaction.id ||
                        editBlockingFundingErrors.length > 0
                      }
                    />
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
      </DialogBackdrop>
    </Page>
  );
}

