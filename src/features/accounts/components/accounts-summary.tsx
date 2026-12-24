import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { formatCurrency } from "@/components/migrated-page";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { radius } from "@/theme/radius";
import { useResponsiveMetrics } from "@/theme/responsive";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { textStyles } from "@/theme/typography";

import { accountTypeColor, summarizeBalances } from "../account-overview";
import type { AccountWithBalance } from "../types";

type AccountsSummaryProps = {
  accounts: AccountWithBalance[];
  /** The account type the list is limited to, if any. */
  selectedType: string | null;
  onSelectType: (type: string | null) => void;
};

/** The household total and what it is made of; choosing a type filters the list below. */
export function AccountsSummary({ accounts, selectedType, onSelectType }: AccountsSummaryProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { isPhone } = useResponsiveMetrics();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const money = (value: number) => displayCurrency(formatCurrency(value), hideValues);
  const { total, have, owe, types } = summarizeBalances(accounts);

  const chips = types.map(({ type, amount }) => {
    const selected = type === selectedType;
    return (
      <Pressable
        key={type}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        onPress={() => onSelectType(selected ? null : type)}
        style={({ pressed }) => [
          styles.chip,
          selected
            ? { borderColor: colors.text, backgroundColor: colors.surfaceSelected }
            : { borderColor: colors.border, backgroundColor: colors.surface },
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.swatch, { backgroundColor: accountTypeColor(type, colors) }]} />
        <Text style={[textStyles.label, { color: colors.textSecondary }]}>{t(`accounts.types.${type}`, { defaultValue: type })}</Text>
        <Text style={[textStyles.label, styles.strong, { color: colors.text }]}>{money(amount)}</Text>
      </Pressable>
    );
  });

  return (
    <View style={styles.summary}>
      <View style={styles.figures}>
        <View style={styles.figure}>
          <Text style={[textStyles.body, { color: colors.textSecondary }]}>{t("accounts.householdTotal")}</Text>
          <Text style={[isPhone ? textStyles.displayCompact : textStyles.display, textStyles.tabular, { color: colors.text }]}>
            {money(total)}
          </Text>
        </View>
        {owe > 0 ? (
          <View style={styles.haveOwe}>
            <View style={styles.figure}>
              <Text style={[textStyles.body, { color: colors.textSecondary }]}>{t("accounts.youHave")}</Text>
              <Text style={[textStyles.heading, textStyles.tabular, { color: colors.text }]}>{money(have)}</Text>
            </View>
            <View style={styles.figure}>
              <Text style={[textStyles.body, { color: colors.textSecondary }]}>{t("accounts.youOwe")}</Text>
              <Text style={[textStyles.heading, textStyles.tabular, { color: colors.financialNegative }]}>{money(owe)}</Text>
            </View>
          </View>
        ) : null}
      </View>
      {have > 0 ? (
        <View style={styles.bar} accessible={false} importantForAccessibility="no-hide-descendants">
          {types
            .filter(({ held }) => held > 0)
            .map(({ type, held }) => (
              <View
                key={type}
                style={[
                  styles.segment,
                  { flexGrow: held / have, backgroundColor: accountTypeColor(type, colors) },
                  selectedType !== null && selectedType !== type && styles.faded,
                ]}
              />
            ))}
        </View>
      ) : null}
      {isPhone ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {chips}
        </ScrollView>
      ) : (
        <View style={[styles.chipRow, styles.chipWrap]}>{chips}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: spacing(3) },
  figures: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", columnGap: spacing(10), rowGap: spacing(3) },
  figure: { gap: spacing(1) },
  haveOwe: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing(8), rowGap: spacing(2) },
  bar: { flexDirection: "row", gap: 3, height: spacing(4), marginTop: spacing(1) },
  segment: { flexBasis: 0, minWidth: spacing(1.5), borderRadius: 4 },
  faded: { opacity: 0.25 },
  chipRow: { flexDirection: "row", gap: spacing(2) },
  chipWrap: { flexWrap: "wrap" },
  chip: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(2),
    paddingHorizontal: spacing(3.5),
    borderWidth: 1,
    borderRadius: radius.full,
  },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  strong: { fontWeight: "600", ...textStyles.tabular },
  pressed: { opacity: 0.85 },
});
