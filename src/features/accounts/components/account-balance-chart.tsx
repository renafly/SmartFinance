import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { formatCurrency } from "@/components/migrated-page";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import type { ThemeColors } from "@/theme/colors";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { typography } from "@/theme/typography";

import type { BalanceSlice } from "../balance-slices";

const CIRCUMFERENCE = 2 * Math.PI * 70;

type AccountBalanceChartProps = {
  slices: BalanceSlice[];
  ownerLabel: (ownerProfileId: string | null) => string;
};

/** Balance per account type and saving pot; choosing a slice lists its accounts. */
export function AccountBalanceChart({ slices, ownerLabel }: AccountBalanceChartProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const money = (value: number) => displayCurrency(formatCurrency(value), hideValues);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const totalText = money(total);
  const selected = slices.find((slice) => slice.key === selectedKey);
  const sliceColors = [
    colors.primary,
    colors.financialPositive,
    colors.financialNeutral,
    colors.financialGoal,
    colors.financialAttention,
    colors.info,
    colors.warning,
    colors.destructive,
  ];

  return (
    <View style={styles.layout}>
      <View accessibilityRole="image" accessibilityLabel={t("accounts.balancePieChart")}>
        <Svg width={200} height={200} viewBox="0 0 200 200">
          <Circle cx="100" cy="100" r="70" fill="none" stroke={colors.surfaceMuted} strokeWidth="36" />
          {slices.map((slice, index) => {
            const before = slices.slice(0, index).reduce((sum, item) => sum + item.value, 0);
            const length = (slice.value / total) * CIRCUMFERENCE;
            const select = () => setSelectedKey(slice.key);
            return (
              <Circle
                key={slice.key}
                cx="100"
                cy="100"
                r="70"
                fill="none"
                stroke={sliceColors[index % sliceColors.length]}
                strokeWidth="36"
                strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
                strokeDashoffset={-(before / total) * CIRCUMFERENCE}
                transform="rotate(-90 100 100)"
                {...(Platform.OS === "web" ? { onClick: select } : { onPress: select })}
              />
            );
          })}
        </Svg>
        <View pointerEvents="none" style={styles.center}>
          <Text style={styles.centerLabel}>{t("dashboard.total")}</Text>
          {/* The hole is 104 wide: totals from ten million up need smaller digits to stay inside it. */}
          <Text style={[styles.centerValue, totalText.length > 13 && { fontSize: typography.fontSize[12] }]}>{totalText}</Text>
        </View>
      </View>
      <View style={styles.legend}>
        {slices.map((slice, index) => {
          const color = sliceColors[index % sliceColors.length];
          const isSelected = slice.key === selectedKey;
          return (
            <Pressable
              key={slice.key}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${slice.label}: ${money(slice.value)}`}
              onPress={() => setSelectedKey(slice.key)}
              style={({ pressed }) => [
                styles.legendRow,
                isSelected && { backgroundColor: colors.surfaceSelected },
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.swatch, { backgroundColor: color }]} />
              <View style={styles.copy}>
                <Text style={styles.name} numberOfLines={1}>{slice.label}</Text>
                <Text style={styles.meta}>{((slice.value / total) * 100).toFixed(1)}%</Text>
              </View>
              <Text style={[styles.value, { color }]}>{money(slice.value)}</Text>
            </Pressable>
          );
        })}
      </View>
      {selected ? (
        <View style={styles.details}>
          <View style={styles.detailsHeader}>
            <View style={styles.copy}>
              <Text style={styles.detailsTitle}>{selected.label}</Text>
              <Text style={styles.meta}>{money(selected.value)}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("close")}
              hitSlop={6}
              onPress={() => setSelectedKey(null)}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
          {selected.accounts.map((account) => (
            <View key={account.id} style={styles.detailsRow}>
              <View style={styles.copy}>
                <Text style={styles.name} numberOfLines={1}>{account.name}</Text>
                <Text style={styles.meta} numberOfLines={1}>{ownerLabel(account.owner_profile_id)}</Text>
              </View>
              <Text style={styles.value}>{money(Number(account.current_balance ?? 0))}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    layout: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing(6) },
    center: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
    centerLabel: { color: colors.textSecondary, fontSize: typography.fontSize[12], fontWeight: typography.fontWeight.semibold },
    centerValue: { color: colors.text, fontSize: typography.fontSize[14], fontWeight: typography.fontWeight.bold },
    legend: { flex: 1, minWidth: spacing(55), maxWidth: 420, gap: spacing(2.5) },
    legendRow: { flexDirection: "row", alignItems: "center", gap: spacing(2), padding: spacing(2), borderRadius: radius.md },
    swatch: { width: spacing(3), height: spacing(3), borderRadius: radius.full },
    copy: { flex: 1, minWidth: 0 },
    name: { color: colors.text, fontSize: typography.fontSize[13], fontWeight: typography.fontWeight.semibold },
    meta: { color: colors.textSecondary, fontSize: typography.fontSize[12] },
    value: {
      color: colors.text,
      fontSize: typography.fontSize[13],
      fontWeight: typography.fontWeight.bold,
      fontVariant: ["tabular-nums"],
    },
    details: {
      flex: 1,
      minWidth: spacing(70),
      maxWidth: 420,
      padding: spacing(3),
      gap: spacing(2),
      borderWidth: 1,
      borderRadius: radius.lg,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    detailsHeader: { flexDirection: "row", alignItems: "center", gap: spacing(3) },
    detailsTitle: { color: colors.text, fontSize: typography.fontSize[15], fontWeight: typography.fontWeight.bold },
    close: { width: spacing(8), height: spacing(8), alignItems: "center", justifyContent: "center", borderRadius: radius.full },
    detailsRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing(3),
      paddingTop: spacing(2),
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    pressed: { opacity: 0.85 },
  });
