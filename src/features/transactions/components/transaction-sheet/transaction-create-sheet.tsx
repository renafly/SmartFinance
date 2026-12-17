import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// The recurring-transfer form still lives with the Transfers screen.
import { RecurringTransferCreateForm } from "@/app/(protected)/transfers";
import { AttachmentPreview } from "@/components/attachment-preview";
import { CategoryPicker } from "@/components/category-picker";
import { GroupedAccountSelect } from "@/components/grouped-account-select";
import { GroupedDestinationSelect } from "@/components/grouped-destination-select";
import { Button, Field } from "@/components/migrated-page";
import { SegmentedControl } from "@/components/segmented-control";
import { useAccountsWithBalances } from "@/features/accounts/hooks";
import { translateCategoryName } from "@/features/categories/category-names";
import { useCategories } from "@/features/categories/hooks";
import { useHouseholdMemberDetails } from "@/features/households/hooks";
import { useSavingPots } from "@/features/saving-pots/hooks";
import { TagPicker } from "@/features/tags/components/tag-picker";
import { DropdownField } from "@/features/transactions/components/dropdown-field";
import { PaymentBreakdownSection } from "@/features/transactions/components/payment-breakdown-section";
import { ReimbursementSection } from "@/features/transactions/components/reimbursement-section";
import { SplitAllocationsEditor } from "@/features/transactions/components/split-allocations-editor";
import { DatePickerField } from "@/features/transactions/components/transaction-date-field";
import { EssentialsSection, MoreDetailsSection } from "@/features/transactions/components/transaction-form-sections";
import { createStyles } from "@/features/transactions/ui-styles";
import { receivedByAccount, receivingAccountKeys } from "@/features/transactions/utils/funding";
import { useAuth } from "@/providers/AuthProvider";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { typography } from "@/theme/typography";

import { getDefaultAccountId } from "./last-used-account";
import { useTransactionCreateForm } from "./use-transaction-create-form";

/**
 * The add sheet (docs/ui-redesign-plan.md, PR 5): presented as a modal route
 * (/add). Amount first, then the same essentials, payment and details as the
 * old create dialog, driven by useTransactionCreateForm.
 */
export function TransactionCreateSheet() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, insets), [colors, insets]);
  const { profile } = useAuth();
  const accountsQuery = useAccountsWithBalances();
  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);
  const membersQuery = useHouseholdMemberDetails();
  const savingPotsQuery = useSavingPots();
  const splitPots = useMemo(
    () => (savingPotsQuery.data ?? []).map((pot) => ({ id: pot.id, name: pot.name })),
    [savingPotsQuery.data],
  );
  const allCategoriesQuery = useCategories();
  const currentUserId = profile?.id ?? "";
  const currentUserLabel = profile?.full_name?.trim() || profile?.email?.trim() || t("settings.you");
  const form = useTransactionCreateForm({
    firstAccountId: getDefaultAccountId(currentUserId, accounts.map((account: any) => account.id)),
  });
  const categories = useMemo(
    () => (allCategoriesQuery.data ?? []).filter((category: any) => category.type === form.type),
    [allCategoriesQuery.data, form.type],
  );
  const acceptedMembers = useMemo(
    () => (membersQuery.data ?? []).filter((member) => member.status === "accepted"),
    [membersQuery.data],
  );
  const accountMemberOptions = useMemo(
    () =>
      acceptedMembers.map((member) => ({
        id: member.userId,
        label: member.fullName?.trim() || member.email || member.userId,
      })),
    [acceptedMembers],
  );
  const memberLabelMap = new Map(
    acceptedMembers.map((member) => [member.userId, member.fullName?.trim() || member.email || member.userId]),
  );

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(protected)/transactions" as any);
  }, []);
  // Open (and reset) the form once; leave when a save closes it.
  const wasOpen = useRef(false);
  useEffect(() => {
    form.openCreateTransaction();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);
  useEffect(() => {
    if (form.createModalOpen) wasOpen.current = true;
    else if (wasOpen.current) leave();
  }, [form.createModalOpen, leave]);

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
    handleCreate,
  } = form;
  const selectedCreateCreatorLabel =
    effectiveCreatedById === currentUserId
      ? currentUserLabel
      : (memberLabelMap.get(effectiveCreatedById) ?? t("settings.unnamedUser"));

  const amountSign = form.createMovementKind !== "transaction" ? "" : form.type === "income" ? "+" : "−";
  const amountColor =
    form.createMovementKind !== "transaction"
      ? colors.financialNeutral
      : form.type === "income"
        ? colors.financialPositive
        : colors.financialNegative;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[sheetStyles.root, { backgroundColor: colors.background, paddingTop: Platform.OS === "android" ? insets.top : 0 }]}
    >
            <View style={[sheetStyles.header, { borderColor: colors.border }]}>
              <Pressable onPress={leave} accessibilityRole="button" hitSlop={8} style={sheetStyles.headerButton}>
                <Text style={[sheetStyles.headerAction, { color: colors.textSecondary }]}>{t("cancel")}</Text>
              </Pressable>
              <Text accessibilityRole="header" numberOfLines={1} style={[sheetStyles.headerTitle, { color: colors.text }]}>
                {t("transactions.createTitle")}
              </Text>
              <Pressable
                onPress={() => router.push("/(protected)/import-statement" as any)}
                accessibilityRole="link"
                hitSlop={8}
                style={[sheetStyles.headerButton, sheetStyles.headerButtonEnd]}
              >
                <Text numberOfLines={1} style={[sheetStyles.headerAction, { color: colors.link }]}>{t("statementImport.title")}</Text>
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
              {createMovementKind !== "recurring-transfer" ? (
                <View style={sheetStyles.amountHero}>
                  {amountSign ? (
                    <Text style={[sheetStyles.amountText, { color: amountColor }]}>{amountSign}</Text>
                  ) : null}
                  <TextInput
                    key={createFormKey}
                    value={amount}
                    onChangeText={setAmount}
                    placeholder="0.00"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="decimal-pad"
                    autoFocus
                    accessibilityLabel={t("transactions.amountLabel")}
                    style={[sheetStyles.amountText, sheetStyles.amountInput, { color: amountColor }]}
                  />
                </View>
              ) : null}
              {createMovementKind === "recurring-transfer" ? (
                <RecurringTransferCreateForm
                  onCreated={() => {
                    router.replace("/(protected)/transactions?view=scheduled" as any);
                  }}
                />
              ) : (
                <>
                  {/* One form, same layout as the edit modal (see
                      transaction-form-sections.tsx): Essentials ->
                      Payment -> More details. */}
                  <EssentialsSection
                    key={createFormKey}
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
                  { borderColor: colors.border, paddingBottom: spacing(3) + insets.bottom },
                ]}
              >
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
    </KeyboardAvoidingView>
  );
}

const sheetStyles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing(4),
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { minHeight: 44, minWidth: 64, justifyContent: "center" },
  headerButtonEnd: { alignItems: "flex-end", maxWidth: 140 },
  headerAction: { fontSize: 15, fontWeight: "500" },
  headerTitle: { flex: 1, textAlign: "center", fontSize: 16, fontWeight: "600" },
  amountHero: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: spacing(3) },
  amountText: { fontFamily: typography.fontFamily.monoMedium, fontSize: 48, lineHeight: 56, fontVariant: ["tabular-nums"] },
  amountInput: { minWidth: 120, textAlign: "center", padding: 0 },
});
