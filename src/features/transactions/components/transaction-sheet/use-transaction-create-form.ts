import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";

import type { DestinationSelection } from "@/components/grouped-destination-select";
import { useSetTransactionTags } from "@/features/tags/hooks/useTags";
import { useCreateTransfer } from "@/features/transfers/hooks";
import { useTransactionCategorySuggestion } from "@/features/transactions/category-suggestions";
import { resolveCategorySelection } from "@/features/transactions/category-suggestions/selection";
import { resolveReceivingAccountId } from "@/features/transactions/components/reimbursement-section";
import type { SplitInputMode } from "@/features/transactions/components/split-allocations-editor";
import { useCreateTransaction } from "@/features/transactions/hooks/useCreateTransaction";
import { useDeleteTransaction } from "@/features/transactions/hooks/useDeleteTransaction";
import {
  useSaveTransactionAllocations,
  useSaveTransactionFunding,
} from "@/features/transactions/hooks/useTransactionAllocations";
import { validateTransactionAttachment } from "@/features/transactions/services/transaction.service";
import { useTransactionTitleSuggestions } from "@/features/transactions/title-suggestions";
import { effectiveTotal, validateFunding } from "@/features/transactions/utils/funding";
import {
  validateReimbursementAllocations,
  type ReimbursementDraft,
} from "@/features/transactions/utils/reimbursements";
import type { AllocationDraft } from "@/features/transactions/utils/transaction-allocations";
import {
  getAddAnotherTransactionReset,
  getFreshTransactionCreateReset,
  getLocalCalendarDate,
  type TransactionCreateReset,
} from "@/features/transactions/utils/transaction-create-form";
import {
  parseAmountInput,
  validateTransactionEssentials,
  validateTransferEdit,
} from "@/features/transactions/utils/transaction-draft";
import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/providers/ToastProvider";

import { rememberAccount } from "./last-used-account";

export type AttachmentDraft = {
  file: Blob | ArrayBuffer | File;
  fileName: string;
  fileSize: number;
  mimeType: string;
  previewUri: string;
};

/** Split errors whose text lives outside transactions.split.errors. */
const SPLIT_ERROR_TEXT: Record<string, string> = {
  pots_with_reimbursements: "transactions.paymentBreakdown.potsWithReimbursements",
  reimbursed_exceeds_amount: "transactions.paymentBreakdown.splitUnavailable",
  receiving_outside_split: "transactions.split.errors.missing_target",
};

/**
 * State, validation and submit logic of the create-transaction form
 * (income, expense, transfer). Moved verbatim out of the Transactions
 * screen (docs/ui-redesign-plan.md, PR 4) so the add sheet can reuse it.
 */
export function useTransactionCreateForm({ firstAccountId }: { firstAccountId: string }) {
  const { t } = useTranslation("common");
  const { show } = useToast();
  const { householdId, profile } = useAuth();
  const createTransaction = useCreateTransaction();
  const deleteTransaction = useDeleteTransaction();
  const setTransactionTags = useSetTransactionTags();
  const createTransfer = useCreateTransfer();
  const saveTransactionAllocations = useSaveTransactionAllocations();
  const saveTransactionFunding = useSaveTransactionFunding();
  const [type, setType] = useState<"income" | "expense">("expense");
  const [createMovementKind, setCreateMovementKind] = useState<
    "transaction" | "transfer" | "recurring-transfer"
  >("transaction");
  const [transferDestination, setTransferDestination] =
    useState<DestinationSelection | null>(null);
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryIsAutomatic, setCategoryIsAutomatic] = useState(true);
  const [createdById, setCreatedById] = useState("");
  const [title, setTitle] = useState("");
  const [titleSuggestionsFocused, setTitleSuggestionsFocused] = useState(false);
  const [activeTitleSuggestion, setActiveTitleSuggestion] = useState(0);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => getLocalCalendarDate());
  const [notes, setNotes] = useState("");
  // Optional custom expense tags for the create form (expenses only).
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [attachment, setAttachment] = useState<AttachmentDraft | null>(null);
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitAllocations, setSplitAllocations] = useState<AllocationDraft[]>([]);
  const [reimbursementDrafts, setReimbursementDrafts] = useState<ReimbursementDraft[]>([]);
  // Reimbursements live in wizard step 2 ("accounts"), inside the Payment
  // breakdown card next to Split Source, gated to expense --
  // enabled/targetAmount/inputMode are its own state (separate from
  // splitEnabled/splitInputMode) since a reimbursement's own "expected
  // total" is independent of both the expense amount and any Split Source
  // funding breakdown. See reimbursement-section.tsx / transaction-
  // allocations.ts's validateAllocations(minAllocations) reuse.
  const [reimbursementEnabled, setReimbursementEnabled] = useState(false);
  const [reimbursementTargetAmount, setReimbursementTargetAmount] = useState("");
  const [reimbursementInputMode, setReimbursementInputMode] = useState<SplitInputMode>("value");
  const [splitInputMode, setSplitInputMode] = useState<SplitInputMode>("value");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  // Covers the whole save, not one mutation: tags and splits are written after
  // the row exists, and a second press then would create it again. The ref
  // stops a press that lands before the re-render.
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Bumped by "Create and add another" so the essentials remount and the
  // amount field gets focus again (web), as the old wizard's reset did.
  const [createFormKey, setCreateFormKey] = useState(0);
  const currentUserId = profile?.id ?? "";
  const firstAccount = firstAccountId;
  // Accepts "12,50" as well as "12.50" (see transaction-draft.ts).
  const parsedAmount = parseAmountInput(amount);
  // The payment card is visible before an amount is typed: show 0, not NaN.
  const parsedAmountForDisplay = Number.isFinite(parsedAmount) ? parsedAmount : 0;
  const effectiveAccountId = accountId || firstAccount;
  // A reimbursement is received in an account the expense is paid from:
  // the "Paid from" account, or -- with Split Source on -- one of the
  // split's accounts (picked per row, see ReimbursementSection).
  const createSplitAccountIds = useMemo(
    () =>
      splitEnabled
        ? splitAllocations.flatMap((allocation) =>
            allocation.sourceType === "account" && allocation.accountId ? [allocation.accountId] : [],
          )
        : [],
    [splitEnabled, splitAllocations],
  );
  const reimbursementRowsForAccount = useMemo(
    () =>
      reimbursementDrafts.map((row) => ({
        ...row,
        sourceType: "account" as const,
        accountId: resolveReceivingAccountId(row.accountId, {
          fixedAccountId: effectiveAccountId || null,
          receivingAccountIds: createSplitAccountIds,
        }),
        potId: null,
      })),
    [reimbursementDrafts, effectiveAccountId, createSplitAccountIds],
  );
  const createReimbursementTargets = type === "expense" && reimbursementEnabled ? reimbursementRowsForAccount : [];
  const createSplitTotal = Number.isFinite(parsedAmount) ? effectiveTotal(parsedAmount, createReimbursementTargets) : 0;
  const createFullyReimbursed = createReimbursementTargets.length > 0 && createSplitTotal <= 0;
  const titleSuggestions = useTransactionTitleSuggestions({
    title,
    transactionType: type,
    accountId: effectiveAccountId || null,
    enabled: createModalOpen && titleSuggestionsFocused,
  });
  const visibleTitleSuggestions = titleSuggestions.data ?? [];
  const effectiveCreatedById = createdById || currentUserId;
  const categorySuggestion = useTransactionCategorySuggestion({
    title,
    transactionType: type,
    accountId: effectiveAccountId || null,
    enabled: createModalOpen && categoryIsAutomatic,
  });
  const effectiveCategoryId = resolveCategorySelection({
    currentCategoryId: categoryId,
    automatic: categoryIsAutomatic,
    suggestion: categorySuggestion.data,
  });
  // With reimbursements the split covers only the effective cost (see
  // funding.ts) and must use accounts only.
  const splitValidationErrors = useMemo(
    () =>
      splitEnabled && Number.isFinite(parsedAmount)
        ? [
            ...validateFunding({
              amount: parsedAmount,
              splitEnabled: true,
              effective: splitAllocations,
              reimbursements: createReimbursementTargets,
              paidFromAccountId: effectiveAccountId || null,
            }),
            ...(createReimbursementTargets.length > 0 &&
            splitAllocations.some((allocation) => allocation.sourceType === "pot")
              ? ["pots_with_reimbursements"]
              : []),
          ]
        : [],
    [splitEnabled, parsedAmount, splitAllocations, createReimbursementTargets, effectiveAccountId],
  );
  // Reimbursement sources must sum to the reimbursement's own "expected
  // total" (reimbursementTargetAmount) -- NOT the expense amount, since a
  // reimbursement can be partial or exceed the expense -- reusing
  // validateAllocations with minAllocations: 1 plus the payer-name check,
  // see validateReimbursementAllocations.
  const parsedReimbursementTarget = parseAmountInput(reimbursementTargetAmount);
  // An unreadable total (e.g. "1,000.50") must block saving, not skip validation.
  const reimbursementValidationErrors = useMemo(
    () =>
      reimbursementEnabled && type === "expense"
        ? Number.isFinite(parsedReimbursementTarget)
          ? validateReimbursementAllocations(parsedReimbursementTarget, reimbursementRowsForAccount)
          : ["invalid_total"]
        : [],
    [reimbursementEnabled, type, parsedReimbursementTarget, reimbursementRowsForAccount],
  );
  const missingFields =
    createMovementKind === "transaction"
      ? validateTransactionEssentials({ title, amount, date, accountId: effectiveAccountId })
      : validateTransferEdit({
          title,
          amount,
          date,
          sourceAccountId: effectiveAccountId,
          destinationAccountId: transferDestination?.id,
        });
  // A transfer has no split or reimbursements, even if one was started before switching to it.
  const splitError = createMovementKind === "transaction" ? splitValidationErrors[0] : undefined;
  const reimbursementError = createMovementKind === "transaction" ? reimbursementValidationErrors[0] : undefined;
  /** Why the save buttons are disabled, or null when the form is complete. */
  const incompleteReason =
    missingFields.length > 0
      ? t("transfers.missingFields", {
          fields: missingFields.map((field) => t(`transactions.transferEditErrors.${field}`)).join(", "),
        })
      : reimbursementError === "invalid_total"
        ? `${t("transactions.reimbursements.expectedAmount")}: ${t("transactions.reimbursements.errorInvalidAmount")}`
        : reimbursementError
          ? t(`transactions.reimbursementSplit.errors.${reimbursementError}`)
          : splitError
            ? t(SPLIT_ERROR_TEXT[splitError] ?? `transactions.split.errors.${splitError}`)
            : null;
  const canCreateMovement = !saving && Boolean(householdId) && Boolean(profile?.id) && incompleteReason === null;

  async function handlePickAttachment() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["image/*", "application/pdf"],
      copyToCacheDirectory: true,
      multiple: false,
      base64: false,
    });

    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    try {
      const file = asset.file ?? (await (await fetch(asset.uri)).blob());
      const draft = {
        file,
        fileName: asset.name ?? `invoice-${Date.now()}`,
        fileSize: asset.size ?? ("size" in file ? file.size : 0),
        mimeType:
          asset.mimeType ??
          ("type" in file ? file.type : "application/octet-stream"),
        previewUri: asset.uri,
      };

      validateTransactionAttachment(draft);
      setAttachment(draft);
    } catch {
      show(t("transactions.attachmentRejected"));
    }
  }

  function applyCreateFormReset(reset: TransactionCreateReset) {
    setCategoryIsAutomatic(true);
    setType(reset.type);
    setAccountId(reset.accountId);
    setCategoryId(reset.categoryId);
    setCreatedById(reset.createdById);
    setTitle(reset.title);
    setAmount(reset.amount);
    setDate(reset.date);
    setNotes(reset.notes);
    setAttachment(reset.attachment);
    setTagIds([]);
    setSplitEnabled(false);
    setSplitAllocations([]);
    setSplitInputMode("value");
    setReimbursementEnabled(false);
    setReimbursementDrafts([]);
    setReimbursementTargetAmount("");
    setReimbursementInputMode("value");
  }

  function openCreateTransaction() {
    setSaveError(null);
    applyCreateFormReset(getFreshTransactionCreateReset());
    setCreateMovementKind("transaction");
    setTransferDestination(null);
    setCreateModalOpen(true);
  }

  function closeCreateModal() {
    setCreateModalOpen(false);
  }

  async function handleCreate(keepOpen = false) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      await saveMovement(keepOpen);
    } catch (error) {
      setSaveError(t("transactions.createError", { detail: (error as Error)?.message ?? t("unknownError") }));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function saveMovement(keepOpen: boolean) {
    if (
      !householdId ||
      !profile?.id ||
      !effectiveAccountId ||
      !title.trim() ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0
    )
      return;
    if (createMovementKind === "transfer") {
      if (!transferDestination || transferDestination.id === effectiveAccountId)
        return;
      await createTransfer.mutateAsync({
        householdId,
        fromAccountId: effectiveAccountId,
        toAccountId: transferDestination.id,
        amount: parsedAmount,
        title: title.trim(),
        notes,
        transactionDate: date,
        createdBy: effectiveCreatedById || profile.id,
        categoryId: null,
      });
      show(t("transactions.transferCreateSuccess"));
    } else {
      if (splitEnabled && splitValidationErrors.length > 0) {
        return;
      }
      if (
        type === "expense" &&
        reimbursementEnabled &&
        validateReimbursementAllocations(parsedReimbursementTarget, reimbursementRowsForAccount).length > 0
      ) {
        return;
      }

      const created = await createTransaction.mutateAsync({
        household_id: householdId,
        created_by: createdById || profile.id,
        account_id: effectiveAccountId,
        category_id: effectiveCategoryId,
        type,
        title: title.trim(),
        amount: parsedAmount,
        notes: notes || null,
        transaction_date: date,
        attachment,
      } as any);
      show(
        t("transactions.createSuccess"),
        created?.id
          ? {
              label: t("undo"),
              onPress: () =>
                void deleteTransaction.mutateAsync(created.id).then(
                  () => show(t("transactions.deleteSuccess")),
                  () => show(t("unknownError")),
                ),
            }
          : undefined,
      );

      // Same after-create pattern (and the same "never re-run the create on
      // failure" reasoning) as split allocations/reimbursements below --
      // tag links need the new transaction's id. Kept in its own try so a
      // tag failure is reported as such and doesn't skip the split save.
      const saveTags = async () => {
        if (!(type === "expense" && tagIds.length > 0 && created?.id)) return;
        try {
          await setTransactionTags.mutateAsync({
            transactionId: created.id,
            tagIds,
          });
        } catch (error) {
          show(
            t("tags.assignError", {
              detail: error instanceof Error ? error.message : t("unknownError"),
            }),
          );
        }
      };

      // The transaction row above is already committed at this point. If
      // either step below fails, the create must not look like it silently
      // no-oped: the amount would otherwise appear to have vanished from
      // whichever single account_id the row was created with, instead of
      // landing on the accounts the user actually chose to split across.
      // It also must not re-run createTransaction on a retry (that would
      // create a duplicate transaction) -- so failures here are caught and
      // surfaced instead of thrown, and the modal below still closes; the
      // user can reopen the transaction via Edit to retry the split/
      // reimbursements against the row that already exists.
      //
      // With reimbursements, the split (of the effective cost) and the
      // reimbursements are saved together in one atomic call
      // (save_transaction_funding); a plain split keeps the allocations write.
      const saveSplitAndReimbursements = async () => {
        const createUsesFunding =
          type === "expense" && reimbursementEnabled && reimbursementRowsForAccount.length > 0;
        if (createUsesFunding && created?.id) {
          try {
            await saveTransactionFunding.mutateAsync({
              transactionId: created.id,
              effectiveAllocations: splitEnabled
                ? splitAllocations.map((allocation) => ({
                    accountId: allocation.accountId as string,
                    amount: allocation.amount,
                  }))
                : [],
              reimbursements: reimbursementRowsForAccount.map((draftRow) => ({
                id: null,
                payerName: draftRow.payerName,
                amount: draftRow.amount,
                note: draftRow.note ?? null,
                accountId: draftRow.accountId as string,
                receivedOn: date,
              })),
            });
          } catch (error) {
            show(
              t("transactions.reimbursements.createError", {
                detail: error instanceof Error ? error.message : t("unknownError"),
              }),
            );
          }
        } else {
          try {
            if (splitEnabled && created?.id) {
              await saveTransactionAllocations.mutateAsync({
                transactionId: created.id,
                totalAmount: parsedAmount,
                allocations: splitAllocations,
              });
            }
          } catch (error) {
            show(
              t("transactions.split.saveError", {
                detail: error instanceof Error ? error.message : t("unknownError"),
              }),
            );
          }
        }
      };

      // Tags and the split/reimbursement save are independent writes keyed on
      // the new id -- run them side by side instead of back to back.
      await Promise.all([saveTags(), saveSplitAndReimbursements()]);
    }

    rememberAccount(profile.id, effectiveAccountId);
    if (Platform.OS !== "web") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    if (keepOpen) {
      const keptTagIds = tagIds;
      applyCreateFormReset(
        getAddAnotherTransactionReset({
          accountId: effectiveAccountId,
          createdById: effectiveCreatedById,
          date,
          type,
        }),
      );
      // Like account/date/person, keep the tag when adding several
      // expenses for the same trip/project back to back.
      setTagIds(keptTagIds);
      setTransferDestination(null);
      setCreateFormKey((key) => key + 1);
      return;
    }

    applyCreateFormReset(getFreshTransactionCreateReset());
    setTransferDestination(null);
    closeCreateModal();
  }

  return {
    type,
    setType,
    createMovementKind,
    setCreateMovementKind,
    transferDestination,
    setTransferDestination,
    accountId,
    setAccountId,
    categoryId,
    setCategoryId,
    categoryIsAutomatic,
    setCategoryIsAutomatic,
    createdById,
    setCreatedById,
    title,
    setTitle,
    titleSuggestionsFocused,
    setTitleSuggestionsFocused,
    activeTitleSuggestion,
    setActiveTitleSuggestion,
    amount,
    setAmount,
    date,
    setDate,
    notes,
    setNotes,
    tagIds,
    setTagIds,
    attachment,
    setAttachment,
    splitEnabled,
    setSplitEnabled,
    splitAllocations,
    setSplitAllocations,
    splitInputMode,
    setSplitInputMode,
    reimbursementDrafts,
    setReimbursementDrafts,
    reimbursementEnabled,
    setReimbursementEnabled,
    reimbursementTargetAmount,
    setReimbursementTargetAmount,
    reimbursementInputMode,
    setReimbursementInputMode,
    createModalOpen,
    createFormKey,
    saving,
    saveError,
    incompleteReason,
    parsedAmountForDisplay,
    effectiveAccountId,
    createSplitAccountIds,
    createReimbursementTargets,
    createSplitTotal,
    createFullyReimbursed,
    visibleTitleSuggestions,
    effectiveCreatedById,
    categorySuggestion,
    effectiveCategoryId,
    splitValidationErrors,
    canCreateMovement,
    handlePickAttachment,
    openCreateTransaction,
    closeCreateModal,
    handleCreate,
  };
}

export type TransactionCreateForm = ReturnType<typeof useTransactionCreateForm>;
