import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";

import { Field, formatCurrency } from "@/components/migrated-page";
import { GroupedAccountSelect } from "@/components/grouped-account-select";
import { parseAmountInput } from "@/features/transactions/utils/transaction-draft";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { useTheme } from "@/theme/ThemeProvider";

import { fromCents, toCents } from "../../algorithm/money";
import { manualRowIssues, type ManualRow } from "../../algorithm/manual-allocation";

/** One covered expense (or one slice of a split one) to distribute. */
export type DistributionUnit = {
  unitKey: string;
  title: string;
  accountId: string;
  accountName: string;
  amount: number;
};

type AccountLike = { id: string | null; name: string | null; type?: string | null; owner_profile_id?: string | null };

/**
 * "Por despesa" editor for one unit: which account(s) fund it and how much
 * of each. The rows must add up to the unit's amount; the account picker
 * never offers the unit's own account or any account being replenished.
 */
export function UnitSplitEditor({
  unit,
  rows,
  onChangeRows,
  newKey,
  accounts,
  members,
  excludedAccountIds,
}: {
  unit: DistributionUnit;
  rows: ManualRow[];
  onChangeRows: (rows: ManualRow[]) => void;
  newKey: () => string;
  accounts: AccountLike[];
  members: unknown[];
  excludedAccountIds: string[];
}) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const money = (value: number) => displayCurrency(formatCurrency(value), hideValues);

  const unitCents = toCents(unit.amount);
  const issues = manualRowIssues(rows, { accountId: unit.accountId, amountCents: unitCents }, excludedAccountIds);
  const allocatedCents = rows.reduce((sum, row) => {
    const amount = parseAmountInput(row.amount);
    return Number.isFinite(amount) && amount > 0 ? sum + toCents(amount) : sum;
  }, 0);
  const remainingCents = unitCents - allocatedCents;
  const allowedAccountIds = accounts
    .map((account) => account.id)
    .filter((id): id is string => !!id && id !== unit.accountId && !excludedAccountIds.includes(id));

  const update = (key: string, patch: Partial<ManualRow>) =>
    onChangeRows(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  function addRow() {
    onChangeRows([
      ...rows,
      { key: newKey(), accountId: "", amount: remainingCents > 0 ? fromCents(remainingCents).toFixed(2) : "" },
    ]);
  }

  return (
    <View
      style={[
        styles.card,
        { borderColor: issues.length > 0 ? colors.financialAttention : colors.border, backgroundColor: colors.surfaceMuted },
      ]}
    >
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>{unit.title}</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{unit.accountName}</Text>
        </View>
        <Text style={[styles.amount, { color: colors.text }]}>{money(unit.amount)}</Text>
      </View>

      {rows.map((row) => (
        <View key={row.key} style={styles.row}>
          <View style={{ flex: 1, minWidth: 180 }}>
            <GroupedAccountSelect
              label={t("replenishments.manualSourceAccount")}
              accounts={accounts as any}
              members={members as any}
              value={row.accountId}
              placeholder={t("replenishments.manualSourceAccount")}
              allowedAccountIds={allowedAccountIds}
              onChange={(accountId) => update(row.key, { accountId })}
              closeLabel={t("close")}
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
          <View style={{ width: 120 }}>
            <Field
              label={t("replenishments.amount")}
              value={row.amount}
              onChangeText={(amount) => update(row.key, { amount })}
              keyboardType="decimal-pad"
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("replenishments.manualRemoveRow")}
            onPress={() => onChangeRows(rows.filter((item) => item.key !== row.key))}
            style={styles.removeButton}
          >
            <Ionicons name="close-circle-outline" size={20} color={colors.destructive} />
          </Pressable>
        </View>
      ))}

      <View style={styles.footer}>
        <Pressable accessibilityRole="button" onPress={addRow} style={styles.addButton} hitSlop={6}>
          <Ionicons name="add" size={16} color={colors.primary} />
          <Text style={{ color: colors.primary, fontWeight: typography.fontWeight.semibold as any }}>
            {rows.length === 0 ? t("replenishments.manualAddAccount") : t("replenishments.manualSplit")}
          </Text>
        </Pressable>
        {remainingCents !== 0 ? (
          <Text style={[styles.status, { color: colors.financialAttention }]}>
            {remainingCents > 0
              ? t("replenishments.manualRemaining", { amount: money(fromCents(remainingCents)) })
              : t("replenishments.manualOver", { amount: money(fromCents(-remainingCents)) })}
          </Text>
        ) : null}
      </View>

      {issues.filter((issue) => issue !== "sum_mismatch").map((issue) => (
        <Text key={issue} accessibilityLiveRegion="polite" style={[styles.status, { color: colors.destructive }]}>
          {t(`replenishments.manualIssues.${issue}`)}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: spacing(3), gap: spacing(2) },
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing(3) },
  title: { fontSize: typography.fontSize[14], fontWeight: typography.fontWeight.bold },
  subtitle: { fontSize: typography.fontSize[12], marginTop: spacing(0.5) },
  amount: { fontSize: typography.fontSize[15], fontWeight: typography.fontWeight.extraBold, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: spacing(2) },
  removeButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  footer: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: spacing(2) },
  addButton: { flexDirection: "row", alignItems: "center", gap: spacing(1), minHeight: 44 },
  status: { fontSize: typography.fontSize[12], fontWeight: typography.fontWeight.semibold },
});
