import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { CategoryPicker } from "@/components/category-picker";
import { DialogBackdrop } from "@/components/dialog-backdrop";
import { HouseholdMemberSelect } from "@/components/household-member-select";
import { Button, Field } from "@/components/migrated-page";
import { SegmentedControl } from "@/components/segmented-control";
import { useCategories } from "@/features/categories/hooks";
import type { HouseholdMemberDetails } from "@/features/households/hooks/useHouseholdMemberDetails";
import { parseAmountInput } from "@/features/transactions/utils/transaction-draft";
import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/providers/ToastProvider";
import { usePreferencesStore, type AppCurrency } from "@/stores/preferencesStore";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { typography } from "@/theme/typography";

import { accountErrorMessage } from "../account-errors";
import { ACCOUNT_TYPE_ORDER } from "../account-ordering";
import { useCreateAccount, useUpdateAccount } from "../hooks";
import type { AccountWithBalance } from "../types";
import { createDialogStyles } from "./account-dialog-styles";

const CURRENCIES: AppCurrency[] = ["EUR", "USD", "GBP"];

type AccountFormDialogProps = {
  /** The account to edit, "new" to create one, or null while closed. */
  target: AccountWithBalance | "new" | null;
  members: HouseholdMemberDetails[];
  onClose: () => void;
};

export function AccountFormDialog({ target, members, onClose }: AccountFormDialogProps) {
  return (
    <DialogBackdrop visible={target !== null} onClose={onClose}>
      {target ? <AccountForm account={target === "new" ? null : target} members={members} onClose={onClose} /> : null}
    </DialogBackdrop>
  );
}

type AccountFormProps = { account: AccountWithBalance | null; members: HouseholdMemberDetails[]; onClose: () => void };

/** Mounted each time the dialog opens, so it always starts from the account (or a blank one). */
function AccountForm({ account, members, onClose }: AccountFormProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const dialogStyles = useMemo(() => createDialogStyles(colors), [colors]);
  const { show } = useToast();
  const { householdId, profile } = useAuth();
  const preferredCurrency = usePreferencesStore((state) => state.currency);
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const isPending = createAccount.isPending || updateAccount.isPending;

  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<string>(account?.type ?? "bank");
  const [currency, setCurrency] = useState<AppCurrency>(account?.currency ?? preferredCurrency);
  const [initialBalance, setInitialBalance] = useState(String(account?.initial_balance ?? 0));
  // "" is a shared account.
  const [ownerProfileId, setOwnerProfileId] = useState((account ? account.owner_profile_id : profile?.id) ?? "");
  const [categoryId, setCategoryId] = useState(account?.category_id ?? null);
  const [formError, setFormError] = useState<string | null>(null);

  // Expense categories only: an account's category is what money moved into
  // it counts as (see destination_category_for_account).
  const categoriesQuery = useCategories();
  const expenseCategories = useMemo(
    () => (categoriesQuery.data ?? []).filter((category) => category.type === "expense" && !category.is_archived),
    [categoriesQuery.data],
  );

  async function handleSubmit() {
    if (!account && (!householdId || !profile?.id)) return setFormError(t("accounts.noHouseholdError"));
    if (!name.trim()) return setFormError(t("accounts.nameRequiredError"));
    // An empty field is a zero balance.
    const balance = parseAmountInput(initialBalance.trim() || "0");
    if (!Number.isFinite(balance)) return setFormError(t("accounts.invalidBalanceError"));

    setFormError(null);
    const values = {
      name: name.trim(),
      type: type as AccountWithBalance["type"],
      currency,
      initial_balance: balance,
      owner_profile_id: ownerProfileId || null,
    };
    try {
      if (account) await updateAccount.mutateAsync({ id: account.id, data: { ...values, category_id: categoryId } });
      else await createAccount.mutateAsync({ ...values, household_id: householdId! });
      show(t(account ? "accounts.updateSuccess" : "accounts.createSuccess"));
      onClose();
    } catch (error) {
      setFormError(accountErrorMessage(error, t));
    }
  }

  const submitLabel = account ? t("settings.saveChanges") : t("accounts.create");
  const pendingLabel = account ? t("saving") : t("creating");

  return (
    <View style={dialogStyles.card} accessibilityViewIsModal>
      <Text style={dialogStyles.title}>{account ? t("settings.editDetails") : t("accounts.createTitle")}</Text>
      <View style={dialogStyles.titleRow}>
        <Ionicons name={account ? "pencil-outline" : "add-circle-outline"} size={18} color={colors.primary} />
        <Text style={dialogStyles.subtitle}>{account ? t("accounts.subtitle") : t("accounts.createSubtitle")}</Text>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled">
        <Field label={t("accounts.name")} value={name} onChangeText={setName} placeholder={t("accounts.namePlaceholder")} />
        <Text style={[styles.label, { color: colors.textSecondary }]}>{t("accounts.typeLabel")}</Text>
        <SegmentedControl
          accessibilityLabel={t("accounts.typeLabel")}
          value={type}
          onChange={setType}
          options={ACCOUNT_TYPE_ORDER.map((item) => ({ value: item as string, label: t(`accounts.types.${item}`) }))}
        />
        <Text style={[styles.label, { color: colors.textSecondary }]}>{t("accounts.currency")}</Text>
        <SegmentedControl
          accessibilityLabel={t("accounts.currency")}
          value={currency}
          onChange={setCurrency}
          options={CURRENCIES.map((item) => ({ value: item, label: item }))}
        />
        <HouseholdMemberSelect
          label={t("accounts.owner")}
          members={members}
          value={ownerProfileId}
          placeholder={t("accounts.ownerPlaceholder")}
          hint={t("accounts.ownerPlaceholder")}
          onChange={setOwnerProfileId}
          showSharedOption
          sharedLabel={t("dashboard.shared")}
          sharedDescription={t("accounts.sharedOwnerDescription")}
        />
        <Field label={t("accounts.initialBalance")} value={initialBalance} onChangeText={setInitialBalance} placeholder="0" keyboardType="decimal-pad" />
        {account ? (
          <CategoryPicker
            label={t("accounts.destinationCategory")}
            placeholder={t("accounts.destinationCategoryPlaceholder")}
            hint={t("accounts.destinationCategoryHint")}
            categories={expenseCategories}
            selectedId={categoryId}
            clearLabel={t("none")}
            onChange={(value) => setCategoryId(value ?? null)}
          />
        ) : null}
      </ScrollView>
      {formError ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>
          {formError}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button label={t("cancel")} variant="secondary" onPress={onClose} />
        <Button label={isPending ? pendingLabel : submitLabel} onPress={() => void handleSubmit()} disabled={isPending} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  fields: { gap: spacing(3.5) },
  label: { fontWeight: typography.fontWeight.semibold },
  error: { fontWeight: typography.fontWeight.semibold },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing(2.5), justifyContent: "flex-end" },
});
