import { useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button, Card, Page, formatCurrency } from "@/components/migrated-page";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { parseAmountInput } from "@/features/transactions/utils/transaction-draft";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { useTheme } from "@/theme/ThemeProvider";
import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/providers/ToastProvider";
import { useDialog } from "@/providers/ModalProvider";
import { useHouseholdMemberDetails } from "@/features/households/hooks";

import { computeMinimalUnitTransfers, SettlementError, type SettlementUnitSource } from "../algorithm/settlement";
import { fromCents, toCents } from "../algorithm/money";
import { deriveSourceAmounts } from "../algorithm/overrides";
import { assignmentsFromManual, manualRowsFromAssignments, type ManualRow } from "../algorithm/manual-allocation";
import { useAccountsWithBalances } from "@/features/accounts/hooks";
import { useSaveReplenishmentDraft } from "../hooks/useReplenishmentDraft";
import { useConfirmReplenishment } from "../hooks/useConfirmReplenishment";
import { buildMemberLabelMap } from "../member-grouping";
import type {
  ReplenishableTransaction,
  ReplenishmentDestination,
  ReplenishmentPreview,
  ReplenishmentSourceAssignment,
  ReplenishmentSourceDraft,
  ReplenishmentSourceKind,
  ReplenishmentTransferPreview,
  ReplenishmentUnitSourceAssignment,
} from "../types";

import { SelectAccountsToReplenishStep } from "./steps/SelectAccountsToReplenishStep";
import { SelectTransactionsStep } from "./steps/SelectTransactionsStep";
import { SelectSourcesStep } from "./steps/SelectSourcesStep";
import { DistributionStep, type DistributionMode } from "./steps/DistributionStep";
import { DistributionSummary } from "./steps/DistributionSummary";
import type { DistributionUnit } from "./steps/UnitSplitEditor";

// Distribution and the old Preview step are one step: pick the split
// (automatic, or per expense) and review/confirm it in the same place.
const STEP_KEYS = ["accounts", "transactions", "sources", "distribution"] as const;
type StepKey = (typeof STEP_KEYS)[number];

// Used only for the interactive step track's accessibility labels (see
// `goToStep` below) -- each points at a title key that already exists for
// that step's own screen, rather than inventing a second, possibly
// inconsistent, short name per step.
const STEP_TITLE_KEYS: Record<StepKey, string> = {
  accounts: "replenishments.selectAccountsTitle",
  transactions: "replenishments.transactionsTitle",
  sources: "replenishments.selectSourcesTitle",
  distribution: "replenishments.distributionTitle",
};

export function ReplenishmentWizard({
  onDone,
  onViewHistory,
}: {
  onDone?: () => void;
  onViewHistory?: () => void;
}) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { householdId, profile } = useAuth();
  const { show } = useToast();
  const dialog = useDialog();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  // Page's own bottom safe-area handling only covers its plain ScrollView --
  // the fixed bottom action bar below renders through Page's `overlay` prop
  // (a sibling of that ScrollView, see migrated-page.tsx), which nothing
  // else pads for automatically. Same pattern already used by budget.tsx's
  // fixed bottom action bar.
  const insets = useSafeAreaInsets();

  const [stepIndex, setStepIndex] = useState(0);
  // The furthest step this run has ever validly reached -- every path that
  // advances the wizard goes through `goTo`, which keeps this in sync (see
  // below). Drives the interactive step track: any step at or behind this
  // index was already reachable through normal "Next" validation, so
  // jumping straight back to it is always safe; anything past it has never
  // been reached and stays locked rather than skipping the checks that
  // guard each step's "Next" button.
  const [maxStepIndexReached, setMaxStepIndexReached] = useState(0);
  const [replenishAccountIds, setReplenishAccountIds] = useState<Set<string>>(new Set());
  const [selectedTransactions, setSelectedTransactions] = useState<
    Map<string, ReplenishableTransaction>
  >(new Map());
  const [sources, setSources] = useState<ReplenishmentSourceDraft[]>([]);
  const [runId, setRunId] = useState<string | null>(null);
  // Distribution mode: "auto" splits the per-source totals across the
  // covered units; "manual" uses the per-unit rows below (keyed like
  // selectedTransactions), prefilled from the automatic result.
  const [mode, setMode] = useState<DistributionMode>("auto");
  const [manualRows, setManualRows] = useState<Map<string, ManualRow[]>>(new Map());
  const rowKeySeq = useRef(0);
  const newRowKey = () => `row-${++rowKeySeq.current}`;
  const accountsQuery = useAccountsWithBalances();

  const saveDraft = useSaveReplenishmentDraft();
  const confirmReplenishment = useConfirmReplenishment();
  const membersQuery = useHouseholdMemberDetails();

  const currentStep = STEP_KEYS[stepIndex] as StepKey;

  // Resolved once and threaded through every step so the accounts/pots/
  // transactions grouping (see member-grouping.ts) shows the exact same
  // member name for the exact same person at every stage of the wizard.
  const memberLabelMap = useMemo(
    () => buildMemberLabelMap(membersQuery.data ?? [], t("settings.unnamedUser")),
    [membersQuery.data, t],
  );

  const destinations = useMemo<ReplenishmentDestination[]>(() => {
    const byAccount = new Map<string, ReplenishmentDestination>();
    for (const transaction of selectedTransactions.values()) {
      const existing = byAccount.get(transaction.accountId);
      if (existing) {
        existing.amount += transaction.amount;
      } else {
        byAccount.set(transaction.accountId, {
          accountId: transaction.accountId,
          accountName: transaction.accountName,
          amount: transaction.amount,
        });
      }
    }
    return [...byAccount.values()];
  }, [selectedTransactions]);

  const totalAmount = useMemo(
    () => destinations.reduce((sum, destination) => sum + destination.amount, 0),
    [destinations],
  );
  const sourcesTotal = useMemo(
    () => sources.reduce((sum, source) => sum + source.amount, 0),
    [sources],
  );
  // Positive: still needs allocating. Negative: over-allocated. Rounded to
  // cents before comparing so floating-point noise from repeated additions
  // never blocks an otherwise-exact distribution.
  const remainingAmount = useMemo(
    () => fromCents(toCents(totalAmount) - toCents(sourcesTotal)),
    [totalAmount, sourcesTotal],
  );
  const isAutoValid = destinations.length > 0 && sources.length > 0 && remainingAmount === 0;

  const settlementUnits = useMemo(
    () =>
      [...selectedTransactions.entries()].map(([unitKey, transaction]) => ({
        unitKey,
        accountId: transaction.accountId,
        amountCents: toCents(transaction.amount),
      })),
    [selectedTransactions],
  );
  const distributionUnits = useMemo<DistributionUnit[]>(
    () =>
      [...selectedTransactions.entries()].map(([unitKey, transaction]) => ({
        unitKey,
        title: transaction.title,
        accountId: transaction.accountId,
        accountName: transaction.accountName,
        amount: transaction.amount,
      })),
    [selectedTransactions],
  );
  const excludedAccountIds = useMemo(() => [...replenishAccountIds], [replenishAccountIds]);

  // Per-unit source assignments: unlike the old account-level settlement,
  // this keeps every selected transaction (or, for one slice of an
  // already-split transaction, that specific allocation) as its own row on
  // the destination side, so the result says exactly which source(s) fund
  // *that transaction*, not just its account as a whole -- confirm_
  // replenishment_run reassigns each covered unit's real origin directly,
  // so it needs that per-unit attribution, not an account-to-account
  // transfer to create.
  const autoAssignments = useMemo<SettlementUnitSource[] | null>(() => {
    if (!isAutoValid) return null;
    try {
      const settlementSources = sources
        .filter((source) => source.amount > 0)
        .map((source) => ({ accountId: source.resolvedAccountId, amountCents: toCents(source.amount) }));
      return computeMinimalUnitTransfers(settlementSources, settlementUnits);
    } catch (error) {
      if (error instanceof SettlementError) return null;
      throw error;
    }
  }, [isAutoValid, settlementUnits, sources]);

  const manualAssignments = useMemo(
    () => (mode === "manual" ? assignmentsFromManual(manualRows, settlementUnits, excludedAccountIds) : null),
    [excludedAccountIds, manualRows, mode, settlementUnits],
  );

  const unitTransferAssignments = mode === "manual" ? manualAssignments : autoAssignments;
  const isDistributionValid = unitTransferAssignments !== null && unitTransferAssignments.length > 0;

  // Manual mode: what the rows add up to so far, for the header's
  // "remaining" figure (only well-formed positive amounts count).
  const manualRemainingAmount = useMemo(() => {
    let allocated = 0;
    for (const unit of settlementUnits) {
      for (const row of manualRows.get(unit.unitKey) ?? []) {
        const amount = parseAmountInput(row.amount);
        if (Number.isFinite(amount) && amount > 0) allocated += toCents(amount);
      }
    }
    return fromCents(toCents(totalAmount) - allocated);
  }, [manualRows, settlementUnits, totalAmount]);
  const headerRemaining = mode === "manual" ? manualRemainingAmount : remainingAmount;

  // Units that left the selection drop their manual rows.
  // Adjusted during render when the input changes (React's pattern for state that follows a prop), not in an effect.
  const [prevSelectedTransactions, setPrevSelectedTransactions] = useState(selectedTransactions);
  if (selectedTransactions !== prevSelectedTransactions) {
    setPrevSelectedTransactions(selectedTransactions);
    setManualRows((current) => {
      let changed = false;
      const next = new Map(current);
      for (const key of current.keys()) {
        if (!selectedTransactions.has(key)) {
          next.delete(key);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }

  function changeMode(next: DistributionMode) {
    if (next === mode) return;
    if (next === "manual") {
      // Start from the automatic result; units it can't cover yet (totals
      // not adding up) start with one empty row for their full amount.
      const prefilled = autoAssignments ? manualRowsFromAssignments(autoAssignments, newRowKey) : new Map<string, ManualRow[]>();
      for (const unit of distributionUnits) {
        if (!prefilled.has(unit.unitKey)) {
          prefilled.set(unit.unitKey, [{ key: newRowKey(), accountId: "", amount: unit.amount.toFixed(2) }]);
        }
      }
      setManualRows(prefilled);
      setMode("manual");
      return;
    }
    void dialog
      .confirm({
        title: t("replenishments.switchToAutoTitle"),
        message: t("replenishments.switchToAutoMessage"),
        confirmLabel: t("replenishments.switchToAutoConfirm"),
        destructive: true,
      })
      .then((ok) => {
        if (!ok) return;
        setManualRows(new Map());
        setMode("auto");
      });
  }

  // The sources as they will really be used: with per-unit overrides the
  // amounts typed in the sources step no longer hold, so each source's
  // amount is derived from the assignments, and an account picked only in
  // the preview is added as a new account source.
  const effectiveSources = useMemo<ReplenishmentSourceDraft[]>(() => {
    if (mode !== "manual" || !unitTransferAssignments) return sources;
    const totals = deriveSourceAmounts(unitTransferAssignments);
    const result = sources.map((source) => ({
      ...source,
      amount: fromCents(totals.get(source.resolvedAccountId) ?? 0),
    }));
    for (const [accountId, cents] of totals) {
      if (sources.some((source) => source.resolvedAccountId === accountId)) continue;
      const account = (accountsQuery.data ?? []).find((item) => item.id === accountId);
      result.push({
        kind: "account",
        potId: null,
        resolvedAccountId: accountId,
        label: account?.name ?? accountId,
        availableAmount: account?.current_balance ?? 0,
        suggestedAmount: 0,
        amount: fromCents(cents),
      });
    }
    return result;
  }, [accountsQuery.data, mode, sources, unitTransferAssignments]);

  // Read-only, display-only summary for the Preview step: aggregates the
  // per-unit assignments back up by (source account, destination account)
  // pair, purely to show "what will effectively happen" the same way the
  // old transfer-based preview always looked -- TransferPreviewStep itself
  // is unchanged, it just renders whatever this produces.
  const accountLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const account of accountsQuery.data ?? []) if (account.id) map.set(account.id, account.name ?? account.id);
    for (const source of sources) map.set(source.resolvedAccountId, source.label);
    return map;
  }, [accountsQuery.data, sources]);

  const transferPreview = useMemo<ReplenishmentTransferPreview[] | null>(() => {
    if (!unitTransferAssignments) return null;

    const sourceLabelByAccount = new Map(effectiveSources.map((source) => [source.resolvedAccountId, source.label]));
    const destinationLabelByAccount = new Map(
      destinations.map((destination) => [destination.accountId, destination.accountName]),
    );

    const totalsByPair = new Map<
      string,
      { sourceAccountId: string; destinationAccountId: string; amountCents: number }
    >();
    for (const assignment of unitTransferAssignments) {
      const key = `${assignment.sourceAccountId} ${assignment.accountId}`;
      const existing = totalsByPair.get(key);
      if (existing) existing.amountCents += assignment.amountCents;
      else
        totalsByPair.set(key, {
          sourceAccountId: assignment.sourceAccountId,
          destinationAccountId: assignment.accountId,
          amountCents: assignment.amountCents,
        });
    }

    return [...totalsByPair.values()]
      .sort(
        (a, b) =>
          a.sourceAccountId.localeCompare(b.sourceAccountId) ||
          a.destinationAccountId.localeCompare(b.destinationAccountId),
      )
      .map((pair) => ({
        sourceAccountId: pair.sourceAccountId,
        sourceLabel: sourceLabelByAccount.get(pair.sourceAccountId) ?? pair.sourceAccountId,
        destinationAccountId: pair.destinationAccountId,
        destinationLabel: destinationLabelByAccount.get(pair.destinationAccountId) ?? pair.destinationAccountId,
        amount: fromCents(pair.amountCents),
      }));
  }, [destinations, effectiveSources, unitTransferAssignments]);

  // The actual confirm_replenishment_run payload: per covered unit, the
  // real source(s) it should be reassigned to.
  const unitSources = useMemo<ReplenishmentUnitSourceAssignment[] | null>(() => {
    if (!unitTransferAssignments) return null;

    const sourceByResolvedAccountId = new Map(effectiveSources.map((source) => [source.resolvedAccountId, source]));

    const grouped = new Map<string, SettlementUnitSource[]>();
    for (const assignment of unitTransferAssignments) {
      const existing = grouped.get(assignment.unitKey);
      if (existing) existing.push(assignment);
      else grouped.set(assignment.unitKey, [assignment]);
    }

    const result: ReplenishmentUnitSourceAssignment[] = [];
    for (const [unitKey, assignments] of grouped) {
      const transaction = selectedTransactions.get(unitKey);
      if (!transaction) continue;

      // Only a whole (non-split) transaction funded by exactly one source
      // goes through confirm_replenishment_run's "whole transaction"
      // single-source branch, which -- like every other non-split
      // transaction in the app -- always needs a real account_id written
      // onto transactions.account_id, even when the source is
      // conceptually a pot (pot_id is then set alongside it, purely as
      // informational context, exactly like a normal non-split "paid from
      // a pot" expense already stores it elsewhere in the app). Every
      // other case (more than one source, or one allocation row of an
      // already-split transaction) goes through a transaction_allocations-
      // backed branch instead, which requires the discriminated shape
      // transaction_allocations itself enforces: exactly one of
      // account_id/pot_id, never both.
      const isWholeTransactionSingleSource = !transaction.isSplit && assignments.length === 1;

      const sourceAssignments: ReplenishmentSourceAssignment[] = assignments.map((assignment) => {
        const draft = sourceByResolvedAccountId.get(assignment.sourceAccountId);
        // An account that is one of the chosen sources keeps that source's
        // kind (a pot stays a pot); any other account picked per expense
        // is a plain account source.
        const kind: ReplenishmentSourceKind = draft?.kind ?? "account";
        const potId = kind === "pot" ? (draft?.potId ?? null) : null;
        const accountId = kind === "account" || isWholeTransactionSingleSource ? assignment.sourceAccountId : null;
        return {
          sourceType: kind,
          accountId,
          potId,
          amount: fromCents(assignment.amountCents),
        };
      });

      result.push({
        transactionId: transaction.id,
        accountId: transaction.accountId,
        sources: sourceAssignments,
      });
    }

    return result;
  }, [effectiveSources, selectedTransactions, unitTransferAssignments]);

  function goTo(nextIndex: number) {
    const clamped = Math.max(0, Math.min(nextIndex, STEP_KEYS.length - 1));
    setStepIndex(clamped);
    setMaxStepIndexReached((current) => Math.max(current, clamped));
  }

  // Entry point for the interactive step track: only ever moves to a step
  // already reached through normal validated progress, so it can never be
  // used to skip ahead past a step whose "Next" gate hasn't been cleared.
  function goToStep(index: number) {
    if (index > maxStepIndexReached) return;
    goTo(index);
  }

  // Takes an array so a single call can toggle either one account (a plain
  // account row) or every account backing a saving pot at once (a pot row)
  // -- a pot has no balance of its own to replenish, only its backing
  // accounts do, so "select this pot to replenish" really means "select
  // all of its accounts". Semantics: if every id in the list is already
  // selected, deselect them all; otherwise select them all. This also
  // means a pot whose accounts are only partially selected (e.g. one was
  // toggled individually) reads as "not fully selected" and a press
  // selects the rest, rather than round-tripping through a separate
  // pot-level selection flag that could drift from the account set.
  function toggleReplenishAccountIds(accountIds: string[]) {
    if (accountIds.length === 0) return;
    setReplenishAccountIds((current) => {
      const next = new Set(current);
      const allSelected = accountIds.every((id) => next.has(id));
      for (const id of accountIds) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  // Keeps step 2's selection and step 3's sources consistent whenever step
  // 1's "accounts to replenish" set changes: a transaction whose account is
  // no longer being replenished has nothing to select it for anymore, and a
  // source resolving to an account that just became a replenish target
  // would be a circular/invalid move (the same constraint the source picker
  // enforces going forward, applied retroactively to state from before the
  // account was added).
  const [prevReplenishAccountIds, setPrevReplenishAccountIds] = useState(replenishAccountIds);
  if (replenishAccountIds !== prevReplenishAccountIds) {
    setPrevReplenishAccountIds(replenishAccountIds);
    setSelectedTransactions((current) => {
      let changed = false;
      const next = new Map(current);
      for (const [id, transaction] of current) {
        if (!replenishAccountIds.has(transaction.accountId)) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : current;
    });
    setSources((current) => {
      const next = current.filter((source) => !replenishAccountIds.has(source.resolvedAccountId));
      return next.length === current.length ? current : next;
    });
  }

  async function persistDraft() {
    if (!householdId || !profile?.id) return null;
    const run = await saveDraft.mutateAsync({
      input: {
        householdId,
        createdBy: profile.id,
        totalAmount,
        transactions: [...selectedTransactions.values()].map((transaction) => ({
          transactionId: transaction.id,
          accountId: transaction.accountId,
          amount: transaction.amount,
          categoryId: transaction.categoryId,
          transactionDate: transaction.transactionDate,
        })),
        sources: effectiveSources.map((source, index) => ({
          kind: source.kind,
          potId: source.potId,
          resolvedAccountId: source.resolvedAccountId,
          amount: source.amount,
          suggestedAmount: source.suggestedAmount,
          sortOrder: index,
        })),
      },
      existingRunId: runId,
    });
    setRunId(run.id);
    return run;
  }

  async function handleConfirm() {
    if (!unitSources || unitSources.length === 0) return;
    try {
      const run = await persistDraft();
      if (!run) return;

      // confirm_replenishment_run rejects the confirmation unless
      // `p_preview->'unitSources'` is JSONB-equal to `p_unit_sources` (the
      // guard against confirming a stale/tampered payload) -- so the exact
      // same array, in the exact same shape the RPC receives, must also be
      // what gets embedded in the stored preview.
      const preview: ReplenishmentPreview = {
        transactionIds: [...selectedTransactions.keys()],
        destinations,
        sources: effectiveSources.map((source) => ({
          resolvedAccountId: source.resolvedAccountId,
          amount: source.amount,
          suggestedAmount: source.suggestedAmount,
        })),
        unitSources,
        totalAmount,
      };

      await confirmReplenishment.mutateAsync({
        runId: run.id,
        unitSources,
        preview,
      });

      show(t("replenishments.confirmSuccess", { count: selectedTransactions.size }));
      onDone?.();
    } catch (error) {
      show(
        t("replenishments.confirmError", {
          detail: error instanceof Error ? error.message : t("unknownError"),
        }),
      );
    }
  }

  const canProceed =
    currentStep === "accounts"
      ? replenishAccountIds.size > 0
      : currentStep === "transactions"
        ? selectedTransactions.size > 0
        : currentStep === "sources"
          ? sources.length > 0
          : true;

  return (
    <Page
      title={t("replenishments.title")}
      subtitle={t("replenishments.subtitle")}
      actions={
        onViewHistory ? (
          <Button label={t("replenishments.viewHistory")} variant="secondary" onPress={onViewHistory} />
        ) : undefined
      }
      // Fixed bottom action bar, same "overlay" pattern already used by
      // budget.tsx's persistent save/confirm bar: Page renders this as a
      // sibling of its own ScrollView, absolutely positioned to the bottom
      // of the screen, so Back/Next (or Confirm, on the last step) stay
      // reachable on every step -- including the long Filters/Transactions
      // and Distribution/Preview steps -- without scrolling. Works
      // identically on mobile and web since it's plain RN View/Pressable
      // positioning, no platform branching needed.
      overlay={
        <View
          style={[
            styles.actionBar,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              paddingBottom: spacing(3) + insets.bottom,
            },
          ]}
        >
          <View style={styles.navRow}>
            <Button
              label={t("back")}
              variant="secondary"
              onPress={() => goTo(stepIndex - 1)}
              disabled={stepIndex === 0}
            />
            {currentStep !== "distribution" ? (
              <Button label={t("next")} onPress={() => goTo(stepIndex + 1)} disabled={!canProceed} />
            ) : (
              <Button
                label={
                  saveDraft.isPending || confirmReplenishment.isPending
                    ? t("replenishments.confirming")
                    : t("replenishments.confirmButton")
                }
                onPress={() => void handleConfirm()}
                disabled={
                  !isDistributionValid ||
                  !unitSources ||
                  unitSources.length === 0 ||
                  saveDraft.isPending ||
                  confirmReplenishment.isPending
                }
              />
            )}
          </View>
        </View>
      }
    >
      <Card>
        <View style={{ gap: spacing(3) }}>
          <View style={styles.stepperRow}>
            {STEP_KEYS.map((step, index) => {
              const reachable = index <= maxStepIndexReached;
              const isCurrent = index === stepIndex;
              return (
                <Pressable
                  key={step}
                  onPress={() => goToStep(index)}
                  disabled={!reachable}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isCurrent, disabled: !reachable }}
                  accessibilityLabel={
                    isCurrent
                      ? t("replenishments.stepIndicatorCurrent")
                      : reachable
                        ? t("replenishments.stepIndicatorGoTo", {
                            current: index + 1,
                            step: t(STEP_TITLE_KEYS[step]),
                          })
                        : t("replenishments.stepIndicatorLocked")
                  }
                  style={({ pressed }) => [
                    styles.stepSegmentTouchable,
                    pressed && reachable ? { opacity: 0.7 } : null,
                  ]}
                >
                  <View
                    style={[
                      styles.stepSegment,
                      {
                        backgroundColor: index <= stepIndex ? colors.primary : colors.border,
                        opacity: reachable ? 1 : 0.4,
                      },
                    ]}
                  />
                  {/* DS v2: label each step so the bar reads as a stepper. */}
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.stepLabel,
                      {
                        color: isCurrent ? colors.text : colors.textSecondary,
                        fontWeight: isCurrent ? typography.fontWeight.semibold : typography.fontWeight.medium,
                        opacity: reachable ? 1 : 0.6,
                      },
                    ]}
                  >
                    {t(STEP_TITLE_KEYS[step])}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.summaryRow}>
            <View>
              <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                {t("replenishments.totalToReplenish")}
              </Text>
              <Text style={[styles.summaryValue, { color: colors.text }]}>
                {displayCurrency(formatCurrency(totalAmount), hideValues)}
              </Text>
            </View>
            {stepIndex >= 2 ? (
              <View>
                <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                  {headerRemaining > 0
                    ? t("replenishments.remainingToAllocate")
                    : headerRemaining < 0
                      ? t("replenishments.overAllocated")
                      : t("replenishments.distributionValid")}
                </Text>
                <Text
                  style={[
                    styles.summaryValue,
                    { color: headerRemaining === 0 ? colors.financialPositive : colors.destructive },
                  ]}
                >
                  {displayCurrency(formatCurrency(Math.abs(headerRemaining)), hideValues)}
                </Text>
              </View>
            ) : null}
            <Text style={[styles.stepIndicator, { color: colors.textSecondary }]}>
              {t("replenishments.stepIndicator", { current: stepIndex + 1, total: STEP_KEYS.length })}
            </Text>
          </View>
        </View>
      </Card>

      {currentStep === "accounts" ? (
        <SelectAccountsToReplenishStep
          selected={replenishAccountIds}
          onToggleAccountIds={toggleReplenishAccountIds}
          memberLabelMap={memberLabelMap}
        />
      ) : null}

      {currentStep === "transactions" ? (
        <SelectTransactionsStep
          replenishAccountIds={[...replenishAccountIds]}
          selected={selectedTransactions}
          onChangeSelected={setSelectedTransactions}
          memberLabelMap={memberLabelMap}
        />
      ) : null}

      {currentStep === "sources" ? (
        <SelectSourcesStep
          excludedAccountIds={[...replenishAccountIds]}
          sources={sources}
          onChangeSources={setSources}
          memberLabelMap={memberLabelMap}
        />
      ) : null}

      {currentStep === "distribution" ? (
        <>
          <DistributionStep
            mode={mode}
            onChangeMode={changeMode}
            totalAmount={totalAmount}
            sources={sources}
            onChangeSources={setSources}
            units={distributionUnits}
            autoAssignments={autoAssignments}
            manualRows={manualRows}
            onChangeUnitRows={(unitKey, rows) => setManualRows((current) => new Map(current).set(unitKey, rows))}
            newKey={newRowKey}
            accounts={accountsQuery.data ?? []}
            members={(membersQuery.data ?? []).filter((member) => member.status === "accepted")}
            excludedAccountIds={excludedAccountIds}
            accountLabelById={accountLabelById}
          />
          <DistributionSummary
            destinations={destinations}
            sources={effectiveSources}
            transactionCount={selectedTransactions.size}
            totalAmount={totalAmount}
            transfers={transferPreview}
          />
        </>
      ) : null}

      {/* Keeps the last card clear of the fixed bottom action bar rendered
          through Page's `overlay` above. Grows with the bottom safe-area
          inset since the bar's own padding (and therefore its rendered
          height) grows with it too -- same spacer used at the bottom of
          budget.tsx for its own fixed action bar. */}
      <View style={{ height: spacing(22) + insets.bottom }} />
    </Page>
  );
}

const styles = StyleSheet.create({
  stepperRow: {
    flexDirection: "row",
    gap: spacing(1.5),
  },
  stepSegmentTouchable: {
    flex: 1,
    // Vertical padding grows the tap target beyond the thin visual bar
    // without changing how tall the bar itself looks.
    paddingVertical: spacing(1.5),
  },
  stepSegment: {
    height: spacing(1.5),
    borderRadius: radius.full,
  },
  stepLabel: {
    marginTop: spacing(1.5),
    fontSize: typography.fontSize[12],
    lineHeight: typography.lineHeight[16],
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing(3),
  },
  summaryLabel: {
    fontSize: typography.fontSize[12],
    fontWeight: typography.fontWeight.medium,
  },
  summaryValue: {
    fontSize: typography.fontSize[18],
    fontWeight: typography.fontWeight.bold,
    fontVariant: ["tabular-nums"],
  },
  stepIndicator: {
    fontSize: typography.fontSize[13],
    fontWeight: typography.fontWeight.semibold,
  },
  navRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing(3),
  },
  actionBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing(4),
    paddingTop: spacing(2.5),
    borderTopWidth: 1,
  },
});
