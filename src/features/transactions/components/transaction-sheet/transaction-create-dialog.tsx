import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";

// The recurring-transfer form still lives with the Transfers screen.
import { RecurringTransferCreateForm } from "@/app/(protected)/transfers";
import { AttachmentPreview } from "@/components/attachment-preview";
import { CategoryPicker } from "@/components/category-picker";
import { DialogBackdrop } from "@/components/dialog-backdrop";
import { GroupedAccountSelect } from "@/components/grouped-account-select";
import { GroupedDestinationSelect } from "@/components/grouped-destination-select";
import { Button, Field } from "@/components/migrated-page";
import { SegmentedControl } from "@/components/segmented-control";
import { translateCategoryName } from "@/features/categories/category-names";
import type { useHouseholdMemberDetails } from "@/features/households/hooks/useHouseholdMemberDetails";
import { TagPicker } from "@/features/tags/components/tag-picker";
import { DropdownField } from "@/features/transactions/components/dropdown-field";
import { PaymentBreakdownSection } from "@/features/transactions/components/payment-breakdown-section";
import { ReimbursementSection } from "@/features/transactions/components/reimbursement-section";
import { SplitAllocationsEditor } from "@/features/transactions/components/split-allocations-editor";
import { DatePickerField } from "@/features/transactions/components/transaction-date-field";
import { EssentialsSection, MoreDetailsSection } from "@/features/transactions/components/transaction-form-sections";
import { receivedByAccount, receivingAccountKeys } from "@/features/transactions/utils/funding";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { typography } from "@/theme/typography";

import type { TransactionCreateForm } from "./use-transaction-create-form";

type TransactionCreateDialogProps = {
  form: TransactionCreateForm;
  accounts: any[];
  categories: any[];
  membersQuery: ReturnType<typeof useHouseholdMemberDetails>;
  splitPots: { id: string; name: string }[];
  currentUserId: string;
  currentUserLabel: string;
  memberLabelMap: Map<string, string>;
  accountMemberOptions: { id: string; label: string }[];
  /** The Transactions screen's styles, so the dialog looks exactly as before. */
  styles: any;
  setActiveView: (view: "activity" | "scheduled") => void;
};

/** The create-transaction dialog, moved verbatim out of the Transactions screen. */
export function TransactionCreateDialog({
  form,
  accounts,
  categories,
  membersQuery,
  splitPots,
  currentUserId,
  currentUserLabel,
  memberLabelMap,
  accountMemberOptions,
  styles,
  setActiveView,
}: TransactionCreateDialogProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const {
    type,
    setType,
    createMovementKind,
    setCreateMovementKind,
    transferDestination,
    setTransferDestination,
    setAccountId,
    setCategoryId,
    categoryIsAutomatic,
    setCategoryIsAutomatic,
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
    createTransaction,
    createTransfer,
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
    closeCreateModal,
    handleCreate,
  } = form;
  const selectedCreateCreatorLabel =
    effectiveCreatedById === currentUserId
      ? currentUserLabel
      : (memberLabelMap.get(effectiveCreatedById) ?? t("settings.unnamedUser"));

  return (
    <DialogBackdrop visible={createModalOpen} onClose={closeCreateModal}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalKeyboardView}
        >
          <View
            style={styles.createModalCard}
            accessibilityViewIsModal
            accessibilityLabel={t("transactions.createTitle")}
          >
            <View
              style={[
                styles.createModalHeader,
                { borderColor: colors.border },
              ]}
            >
              <View
                style={[
                  styles.modalIcon,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <Ionicons name="add" size={24} color={colors.primary} />
              </View>
              <View style={styles.modalHeading}>
                <Text style={styles.modalTitle}>
                  {t("transactions.createTitle")}
                </Text>
                <Text style={styles.modalSubtitle}>
                  {t("transactions.createSubtitle")}
                </Text>
              </View>
              <Pressable
                onPress={closeCreateModal}
                accessibilityRole="button"
                accessibilityLabel={t("close", { defaultValue: "Close" })}
                style={({ pressed }) => [
                  styles.modalClose,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                  pressed && styles.modalPressed,
                ]}
              >
                <Ionicons
                  name="close"
                  size={20}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>
            <ScrollView
              style={styles.createModalScroll}
              contentContainerStyle={styles.createModalBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.wizardStepBody}>
              <View style={styles.typeSelector}>
                <Ionicons
                  name="swap-horizontal-outline"
                  size={16}
                  color={colors.textSecondary}
                />
                <SegmentedControl
                  accessibilityLabel={t("transfers.transactionType")}
                  value={createMovementKind === "transaction" ? type : "transfer"}
                  onChange={(item) => {
                        const isTransfer = item === "transfer";
                        setCreateMovementKind(
                          isTransfer ? "transfer" : "transaction",
                        );
                        if (item === "income" || item === "expense")
                          setType(item);
                        setCategoryId(null);
                        setCategoryIsAutomatic(!isTransfer);
                        if (isTransfer) setAttachment(null);
                        else setTransferDestination(null);
                        // Reimbursements only make sense for an
                        // expense (see enforce_reimbursement_target)
                        // -- switching to Income or Transfer must
                        // clear any in-progress reimbursement state
                        // rather than silently carrying it along
                        // hidden.
                        if (item !== "expense") {
                          setReimbursementEnabled(false);
                          setReimbursementDrafts([]);
                          setReimbursementTargetAmount("");
                          setReimbursementInputMode("value");
                        }
                  }}
                  options={(["income", "expense", "transfer"] as const).map((item) => ({
                    value: item,
                    label: t(item === "transfer" ? "transactions.movementKinds.transfer" : `transactions.types.${item}`),
                  }))}
                />
              </View>
              {createMovementKind === "transfer" ||
              createMovementKind === "recurring-transfer" ? (
                <View style={styles.typeSelector}>
                  <Ionicons
                    name="calendar-outline"
                    size={16}
                    color={colors.textSecondary}
                  />
                  <SegmentedControl
                    value={createMovementKind === "recurring-transfer" ? "recurring-transfer" : "transfer"}
                    onChange={(kind) => {
                      setCreateMovementKind(kind);
                      if (kind === "recurring-transfer") setAttachment(null);
                    }}
                    options={[
                      { value: "transfer", label: t("transfers.types.oneOff") },
                      { value: "recurring-transfer", label: t("transfers.types.recurringTransfer") },
                    ]}
                  />
                </View>
              ) : null}
              {createMovementKind === "recurring-transfer" ? (
                <RecurringTransferCreateForm
                  onCreated={() => {
                    closeCreateModal();
                    setActiveView("scheduled");
                  }}
                />
              ) : (
                <>
                  {/* One form, same layout as the edit modal (see
                      transaction-form-sections.tsx): Essentials ->
                      Payment -> More details. */}
                  <EssentialsSection
                    key={createFormKey}
                    amount={
                      <Field
                        label={t("transactions.amountLabel")}
                        value={amount}
                        onChangeText={setAmount}
                        placeholder="0.00"
                        keyboardType="decimal-pad"
                        style={styles.amountFieldProminent}
                        autoFocus={Platform.OS === "web"}
                      />
                    }
                    title={
                  <View>
                    <Field
                      label={t("transactions.titleLabel")}
                      value={title}
                      onChangeText={(value) => {
                        setTitle(value);
                        setActiveTitleSuggestion(0);
                      }}
                      onFocus={() => setTitleSuggestionsFocused(true)}
                      onBlur={() =>
                        setTimeout(
                          () => setTitleSuggestionsFocused(false),
                          120,
                        )
                      }
                      onKeyPress={({ nativeEvent }) => {
                        if (!visibleTitleSuggestions.length) return;
                        if (nativeEvent.key === "ArrowDown") {
                          setActiveTitleSuggestion(
                            (current) =>
                              (current + 1) %
                              visibleTitleSuggestions.length,
                          );
                        } else if (nativeEvent.key === "ArrowUp") {
                          setActiveTitleSuggestion(
                            (current) =>
                              (current -
                                1 +
                                visibleTitleSuggestions.length) %
                              visibleTitleSuggestions.length,
                          );
                        } else if (nativeEvent.key === "Enter") {
                          setTitle(
                            visibleTitleSuggestions[activeTitleSuggestion]
                              ?.title ?? title,
                          );
                          setTitleSuggestionsFocused(false);
                        } else if (nativeEvent.key === "Escape") {
                          setTitleSuggestionsFocused(false);
                        }
                      }}
                      placeholder={t("transactions.titlePlaceholder")}
                      returnKeyType="next"
                      accessibilityHint={t(
                        "transactions.titleSuggestionHint",
                      )}
                    />
                    {titleSuggestionsFocused &&
                    visibleTitleSuggestions.length > 0 ? (
                      <View
                        style={styles.titleSuggestionBox}
                        accessibilityRole="menu"
                        accessibilityLabel={t(
                          "transactions.titleSuggestions",
                        )}
                      >
                        {visibleTitleSuggestions.map(
                          (suggestion, index) => {
                            const accountName = accounts.find(
                              (item: any) =>
                                item.id === suggestion.accountId,
                            )?.name;
                            const context = [
                              translateCategoryName(suggestion.categoryName, t),
                              accountName,
                              t("transactions.titleSuggestionUses", {
                                count: suggestion.usageCount,
                              }),
                            ]
                              .filter(Boolean)
                              .join(" · ");
                            return (
                              <Pressable
                                key={`${suggestion.title}-${suggestion.accountId}`}
                                accessibilityRole="menuitem"
                                accessibilityLabel={`${suggestion.title}, ${context}`}
                                onPress={() => {
                                  setTitle(suggestion.title);
                                  setTitleSuggestionsFocused(false);
                                }}
                                style={({ pressed }) => [
                                  styles.titleSuggestionRow,
                                  index === activeTitleSuggestion &&
                                    styles.titleSuggestionRowActive,
                                  pressed && styles.modalPressed,
                                ]}
                              >
                                <Text style={styles.titleSuggestionTitle}>
                                  {suggestion.title}
                                </Text>
                                <Text
                                  style={styles.titleSuggestionContext}
                                >
                                  {context}
                                </Text>
                              </Pressable>
                            );
                          },
                        )}
                      </View>
                    ) : null}
                  </View>
                    }
                    category={
                      createMovementKind === "transaction" ? (
                        <View style={{ gap: spacing(1) } as any}>
                  <CategoryPicker
                    label={t("transactions.categories")}
                    placeholder={t("transactions.categories")}
                    hint={t("transactions.categories")}
                    categories={categories as any}
                    selectedId={effectiveCategoryId ?? null}
                    clearLabel={t("none")}
                    onChange={(value) => {
                      setCategoryId(value);
                      setCategoryIsAutomatic(false);
                    }}
                  />
                  {createMovementKind === "transaction" ? (
                    <View
                      style={styles.categorySuggestionStatus}
                      accessibilityLiveRegion="polite"
                    >
                      {categoryIsAutomatic &&
                      categorySuggestion.isFetching ? (
                        <Text style={styles.categorySuggestionText}>
                          {t("transactions.categorySuggestionLoading")}
                        </Text>
                      ) : categoryIsAutomatic &&
                        categorySuggestion.isError ? (
                        <Text style={styles.categorySuggestionText}>
                          {t(
                            "transactions.categorySuggestionUnavailable",
                          )}
                        </Text>
                      ) : categoryIsAutomatic &&
                        categorySuggestion.data?.confidence === "high" ? (
                        <Text style={styles.categorySuggestionText}>
                          {t("transactions.categorySuggestionHigh", {
                            count: categorySuggestion.data.matchCount,
                          })}
                        </Text>
                      ) : categoryIsAutomatic &&
                        categorySuggestion.data?.confidence ===
                          "medium" ? (
                        <Text style={styles.categorySuggestionText}>
                          {t("transactions.categorySuggestionMedium", {
                            category: translateCategoryName(
                              categorySuggestion.data.categoryName,
                              t,
                            ),
                            count: categorySuggestion.data.matchCount,
                          })}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                        </View>
                      ) : null
                    }
                    date={
                      <DatePickerField
                        label={t("transactions.dateLabel")}
                        value={date}
                        onChange={setDate}
                        placeholder={t("transactions.datePlaceholder", {
                          defaultValue: "DD-MM-YYYY",
                        })}
                      />
                    }
                  />
                  <PaymentBreakdownSection
                    bare={createMovementKind !== "transaction"}
                    originalAmount={parsedAmountForDisplay}
                    reimbursements={
                      type === "expense" && reimbursementEnabled ? reimbursementDrafts : []
                    }
                    reimbursedBy={
                      createMovementKind === "transaction" && type === "expense" ? (
                        <ReimbursementSection
                        mode="draft"
                        fixedAccountId={effectiveAccountId || null}
                        receivingAccountIds={splitEnabled ? createSplitAccountIds : undefined}
                        originalAmount={parsedAmountForDisplay}
                        enabled={reimbursementEnabled}
                        onToggleEnabled={setReimbursementEnabled}
                        targetAmount={reimbursementTargetAmount}
                        onChangeTargetAmount={setReimbursementTargetAmount}
                        inputMode={reimbursementInputMode}
                        onChangeInputMode={setReimbursementInputMode}
                        value={reimbursementDrafts}
                        onChange={setReimbursementDrafts}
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
                  {createMovementKind === "transaction" && splitEnabled ? null : (
                    <GroupedAccountSelect
                      label={
                        createMovementKind === "transfer"
                          ? t("transactions.sourceAccount")
                          : t("transactions.account")
                      }
                      accounts={accounts as any}
                      members={
                        (membersQuery.data ?? []).filter(
                          (member) => member.status === "accepted",
                        ) as any
                      }
                      value={effectiveAccountId}
                      placeholder={t("transactions.selectAccount")}
                      hint={t("transactions.selectAccountHint", {
                        defaultValue: t("transactions.account"),
                      })}
                      onChange={setAccountId}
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
                  {createMovementKind === "transaction" &&
                  type === "expense" &&
                  createFullyReimbursed &&
                  !splitEnabled ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                      {t("transactions.paymentBreakdown.splitUnavailable")}
                    </Text>
                  ) : createMovementKind === "transaction" ? (
                    <>
                    {splitValidationErrors.includes("pots_with_reimbursements") ? (
                      <Text style={{ color: colors.destructive, fontSize: 13 }}>
                        {t("transactions.paymentBreakdown.potsWithReimbursements")}
                      </Text>
                    ) : null}
                    <SplitAllocationsEditor
                      enabled={splitEnabled}
                      onToggleEnabled={setSplitEnabled}
                      totalAmount={createSplitTotal}
                      zeroAllowedTargetKeys={receivingAccountKeys(createReimbursementTargets)}
                      layout="table"
                      receivedByAccountId={receivedByAccount(createReimbursementTargets)}
                      accounts={accounts as any}
                      members={
                        (membersQuery.data ?? []).filter(
                          (member) => member.status === "accepted",
                        ) as any
                      }
                      pots={splitPots}
                      allocations={splitAllocations}
                      onChangeAllocations={setSplitAllocations}
                      inputMode={splitInputMode}
                      onChangeInputMode={setSplitInputMode}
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
                  {createMovementKind === "transfer" ? (
                    <GroupedDestinationSelect
                      label={t("transactions.destinationAccount")}
                      accounts={accounts as any}
                      members={
                        (membersQuery.data ?? []).filter(
                          (member) => member.status === "accepted",
                        ) as any
                      }
                      value={transferDestination}
                      placeholder={t("transactions.destinationAccount")}
                      hint={t("transactions.destinationAccount")}
                      onChange={setTransferDestination}
                      allowedAccountIds={accounts
                        .filter(
                          (account: any) =>
                            account.id !== effectiveAccountId,
                        )
                        .map((account: any) => account.id)}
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
                  ) : null}
                  <MoreDetailsSection
                    summary={[
                      effectiveCreatedById && effectiveCreatedById !== currentUserId
                        ? t("transactions.moreDetails.by", { name: selectedCreateCreatorLabel })
                        : null,
                      createMovementKind === "transaction" && type === "expense" && tagIds.length > 0
                        ? t("transactions.moreDetails.tags", { count: tagIds.length })
                        : null,
                      notes.trim() ? t("transactions.moreDetails.hasNotes") : null,
                      attachment ? t("transactions.moreDetails.attachments", { count: 1 }) : null,
                    ].filter((part): part is string => Boolean(part))}
                  >
                  <DropdownField
                    label={t("transactions.createdBy")}
                    valueLabel={selectedCreateCreatorLabel}
                    placeholder={t("transactions.createdByPlaceholder")}
                    hint={t("transactions.createdByPlaceholder")}
                    selectedKey={effectiveCreatedById}
                    onChange={setCreatedById}
                    options={[
                      {
                        key: currentUserId,
                        label: currentUserLabel,
                        subtitle: t("settings.you"),
                      },
                      ...accountMemberOptions
                        .filter((member) => member.id !== currentUserId)
                        .map((member) => ({
                          key: member.id,
                          label: member.label,
                        })),
                    ]}
                  />
                  {createMovementKind === "transaction" &&
                  type === "expense" ? (
                    <TagPicker selectedIds={tagIds} onChange={setTagIds} />
                  ) : null}
                  <Field
                    label={t("transactions.notesLabel")}
                    value={notes}
                    multiline
                    onChangeText={setNotes}
                    placeholder={t("transactions.notesPlaceholder")}
                  />
                  {createMovementKind === "transaction" ? (
                    <View style={{ gap: spacing(2) } as any}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: spacing(2),
                        }}
                      >
                        <Ionicons
                          name="attach-outline"
                          size={16}
                          color={colors.textSecondary}
                        />
                        <Text
                          style={
                            {
                              color: colors.textSecondary,
                              fontWeight: typography.fontWeight
                                .semibold as any,
                            } as any
                          }
                        >
                          {t("transactions.attachInvoice")}
                        </Text>
                      </View>
                      <Button
                        label={
                          attachment
                            ? t("transactions.changeAttachment")
                            : t("transactions.attachInvoice")
                        }
                        onPress={() => void handlePickAttachment()}
                        variant="secondary"
                      />
                      {attachment ? (
                        <View style={{ gap: spacing(1) }}>
                          <Text
                            style={
                              {
                                color: colors.text,
                                fontWeight: typography.fontWeight
                                  .semibold as any,
                              } as any
                            }
                          >
                            {t("transactions.attachmentSelected")}
                          </Text>
                          <Text
                            style={{ color: colors.textSecondary } as any}
                          >
                            {attachment.fileName} ·{" "}
                            {(attachment.fileSize / 1024).toFixed(1)} KB
                          </Text>
                          <AttachmentPreview
                            uri={attachment.previewUri}
                            mimeType={attachment.mimeType}
                            fileName={attachment.fileName}
                            previewLabel={t(
                              "transactions.attachmentPreview",
                            )}
                            openLabel={t("transactions.openAttachment")}
                          />
                          <Button
                            label={t("transactions.removeAttachment")}
                            onPress={() => setAttachment(null)}
                            variant="secondary"
                          />
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                  </MoreDetailsSection>
                </>
              )}
              </View>
            </ScrollView>
            {createMovementKind !== "recurring-transfer" ? (
              <View
                style={[
                  styles.createModalFooter,
                  { borderColor: colors.border },
                ]}
              >
                <Button
                  label={t("cancel")}
                  variant="secondary"
                  onPress={closeCreateModal}
                />
                  <View style={styles.createModalPrimaryActions}>
                    <Button
                      label={
                        createTransaction.isPending ||
                        createTransfer.isPending
                          ? t("saving")
                          : t("transactions.createAndNew")
                      }
                      variant="secondary"
                      onPress={() => void handleCreate(true)}
                      disabled={!canCreateMovement}
                    />
                    <Button
                      label={
                        createTransaction.isPending ||
                        createTransfer.isPending
                          ? t("saving")
                          : createMovementKind === "transfer"
                            ? t("transactions.createTransfer")
                            : t("transactions.create")
                      }
                      onPress={() => void handleCreate()}
                      disabled={!canCreateMovement}
                    />
                  </View>
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
    </DialogBackdrop>
  );
}
