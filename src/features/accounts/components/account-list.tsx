import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/amount";
import { Chevron } from "@/components/chevron";
import { Collapse } from "@/components/collapse";
import type { BalanceForecast } from "@/features/forecast/services/balance-forecast.service";
import { formatForecastMonth } from "@/features/forecast/ui-utils";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { textStyles } from "@/theme/typography";

import { accountTypeColor, firstMonthBelowZero, sumBalances } from "../account-overview";
import type { AccountWithBalance } from "../types";

const TYPE_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  bank: "business-outline",
  cash: "cash-outline",
  savings: "file-tray-full-outline",
  credit_card: "card-outline",
  investment: "trending-up-outline",
  ppr: "shield-checkmark-outline",
};

type AccountListProps = {
  groups: { key: string; title: string; accounts: AccountWithBalance[] }[];
  archived: AccountWithBalance[];
  forecasts: ReadonlyMap<string, BalanceForecast>;
  /** Latest recorded worth of the investment accounts that have one. */
  worthById: ReadonlyMap<string, number>;
  selectedId: string | null;
  onSelect: (account: AccountWithBalance) => void;
  onOpenMenu: (account: AccountWithBalance) => void;
};

/** Every account under its owner, with the archived ones folded at the end. */
export function AccountList({ groups, archived, forecasts, worthById, selectedId, onSelect, onOpenMenu }: AccountListProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const [showArchived, setShowArchived] = useState(false);

  const row = (account: AccountWithBalance) => {
    const selected = account.id === selectedId;
    const belowZero = firstMonthBelowZero(account, forecasts.get(account.id));
    const worth = worthById.get(account.id);
    return (
      <View key={account.id} style={[styles.row, selected && { backgroundColor: colors.surfaceSelected }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected }}
          onPress={() => onSelect(account)}
          style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
        >
          <Ionicons name={TYPE_ICONS[account.type] ?? "layers-outline"} size={20} color={accountTypeColor(account.type, colors)} />
          <View style={styles.identity}>
            <Text style={[styles.name, { color: colors.text }]}>{account.name}</Text>
            <Text style={[textStyles.label, styles.regular, { color: colors.textSecondary }]}>
              {t(`accounts.types.${account.type}`, { defaultValue: account.type })}
            </Text>
          </View>
          <View style={styles.figures}>
            <Amount value={account.current_balance} style={Number(account.current_balance ?? 0) < 0 && { color: colors.financialNegative }} />
            {belowZero ? (
              <Text style={[textStyles.label, styles.note, { color: colors.financialAttention }]}>
                {t("accounts.belowZero", { month: formatForecastMonth(belowZero) })}
              </Text>
            ) : null}
            {worth === undefined ? null : (
              <Text style={[textStyles.label, styles.regular, styles.note, { color: colors.textSecondary }]}>
                {t("accounts.worth")} <Amount value={worth} size="meta" style={{ color: colors.textSecondary }} />
              </Text>
            )}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("a11y.actionsFor", { name: account.name })}
          onPress={() => onOpenMenu(account)}
          style={({ pressed }) => [styles.menuButton, pressed && styles.pressed]}
        >
          <Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
    );
  };

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      {groups.map((group, index) => (
        <View key={group.key} style={[styles.group, index > 0 && [styles.divided, { borderTopColor: colors.border }]]}>
          <View style={styles.groupHeader}>
            <Text accessibilityRole="header" style={[textStyles.label, styles.groupTitle, { color: colors.textSecondary }]}>
              {group.title}
            </Text>
            <Amount value={sumBalances(group.accounts)} size="meta" style={{ color: colors.textSecondary }} />
          </View>
          {group.accounts.map(row)}
        </View>
      ))}
      {archived.length ? (
        <View style={[styles.group, groups.length > 0 && [styles.divided, { borderTopColor: colors.border }]]}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showArchived }}
            onPress={() => setShowArchived((current) => !current)}
            style={({ pressed }) => [styles.archivedToggle, pressed && styles.pressed]}
          >
            <Text style={[textStyles.label, styles.groupTitle, { color: colors.textSecondary }]}>
              {t("accounts.archivedCount", { count: archived.length })}
            </Text>
            <Chevron expanded={showArchived} size={18} color={colors.textSecondary} />
          </Pressable>
          <Collapse expanded={showArchived}>{archived.map(row)}</Collapse>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xl },
  group: { padding: spacing(2) },
  divided: { borderTopWidth: 1 },
  // The right padding lines the subtotal up with the amounts, left of the menu buttons.
  groupHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: spacing(3),
    paddingTop: spacing(2),
    paddingBottom: spacing(1),
    paddingLeft: spacing(3),
    paddingRight: spacing(13),
  },
  groupTitle: { flexShrink: 1 },
  row: { flexDirection: "row", alignItems: "center", borderRadius: radius.md },
  rowMain: {
    flex: 1,
    minWidth: 0,
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(3),
    paddingVertical: spacing(2),
    paddingLeft: spacing(3),
    paddingRight: spacing(2),
  },
  identity: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...textStyles.subheading },
  regular: { fontWeight: "400" },
  figures: { flexShrink: 0, maxWidth: "62%", alignItems: "flex-end", gap: 2 },
  note: { textAlign: "right" },
  menuButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  archivedToggle: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing(3),
    paddingLeft: spacing(3),
    paddingRight: spacing(3.25),
  },
  pressed: { opacity: 0.7 },
});
