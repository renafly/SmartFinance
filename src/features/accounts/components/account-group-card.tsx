import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { Amount } from "@/components/amount";
import { Chevron } from "@/components/chevron";
import { Collapse } from "@/components/collapse";
import { Badge, Table, TableCell, TableRow } from "@/components/data-surface";
import { radius } from "@/theme/radius";
import { useResponsiveMetrics } from "@/theme/responsive";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { typography } from "@/theme/typography";

import type { AccountTone } from "../account-shades";
import type { AccountWithBalance } from "../types";

const TYPE_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  bank: "business-outline",
  cash: "cash-outline",
  savings: "file-tray-full-outline",
  credit_card: "card-outline",
  investment: "trending-up-outline",
  ppr: "shield-checkmark-outline",
};

const TYPE_TONES: Record<string, "success" | "warning" | "primary"> = {
  savings: "success",
  credit_card: "warning",
  investment: "primary",
  ppr: "primary",
};

type AccountGroupCardProps = {
  title: string;
  accounts: AccountWithBalance[];
  tone: AccountTone;
  expanded: boolean;
  onToggle: () => void;
  onOpenHistory: (account: AccountWithBalance) => void;
  onOpenMenu: (account: AccountWithBalance) => void;
  style?: StyleProp<ViewStyle>;
};

/** One owner's accounts, folded under their name. */
export function AccountGroupCard({ title, accounts, tone, expanded, onToggle, onOpenHistory, onOpenMenu, style }: AccountGroupCardProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { isPhone } = useResponsiveMetrics();

  return (
    <View style={[styles.group, { borderColor: tone.accent, backgroundColor: tone.surface }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${title}: ${expanded ? t("collapse") : t("expand")}`}
        onPress={onToggle}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        <View style={[styles.marker, { backgroundColor: tone.accent }]} />
        <Ionicons name="person-outline" size={18} color={tone.accent} />
        <Text style={[styles.title, { color: tone.accent }]}>{title}</Text>
        <Badge label={String(accounts.length)} tone="neutral" />
        <Chevron expanded={expanded} size={18} color={tone.accent} />
      </Pressable>
      <Collapse expanded={expanded} gap={spacing(2.5)}>
        <Table
          columns={[
            { label: t("accounts.name"), flex: 1.5 },
            { label: t("accounts.typeLabel"), flex: 1 },
            { label: t("dashboard.total"), flex: 1.5, align: "right" },
            { label: "", flex: 0.5, align: "right" },
          ]}
        >
          {accounts.map((account) => (
            <TableRow key={account.id}>
              <TableCell flex={1.5}>
                {/* The name opens the history; a pressable row would nest the menu button inside another button. */}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpenHistory(account)}
                  style={({ pressed }) => [styles.identity, isPhone && styles.identityPhone, pressed && styles.pressed]}
                >
                  <View style={styles.identityRow}>
                    <Ionicons name={TYPE_ICONS[account.type] ?? "layers-outline"} size={18} color={tone.accent} />
                    <View style={styles.identityText}>
                      <Text style={[styles.name, { color: colors.text }]}>{account.name}</Text>
                      <Text style={[styles.meta, { color: colors.textSecondary }]}>{account.currency}</Text>
                    </View>
                  </View>
                  {account.is_archived ? <Badge label={t("accounts.archived")} tone="neutral" /> : null}
                </Pressable>
              </TableCell>
              <TableCell flex={1}>
                <Badge
                  label={t(`accounts.types.${account.type}`, { defaultValue: account.type })}
                  tone={TYPE_TONES[account.type] ?? "neutral"}
                />
              </TableCell>
              <TableCell flex={1.5} align="right">
                <Amount value={account.current_balance} style={styles.balance} />
              </TableCell>
              <TableCell flex={0.5} align="right" mobilePinned>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("a11y.actionsFor", { name: account.name })}
                  hitSlop={6}
                  onPress={() => onOpenMenu(account)}
                  style={({ pressed }) => [
                    styles.menuButton,
                    { borderColor: colors.border, backgroundColor: colors.surfaceMuted },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="ellipsis-vertical" size={18} color={colors.text} />
                </Pressable>
              </TableCell>
            </TableRow>
          ))}
        </Table>
      </Collapse>
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: spacing(2.5),
    padding: spacing(3),
    borderWidth: 1,
    borderLeftWidth: spacing(1),
    borderRadius: radius.lg,
  },
  header: { flexDirection: "row", alignItems: "center", gap: spacing(2), paddingHorizontal: spacing(1) },
  marker: { width: spacing(1.5), height: spacing(6), borderRadius: radius.full },
  title: { flex: 1, fontSize: typography.fontSize[15], fontWeight: typography.fontWeight.bold },
  identity: { gap: spacing(1) },
  // On phones the menu button is pinned over the top-right corner.
  identityPhone: { paddingRight: spacing(12) },
  identityRow: { flexDirection: "row", alignItems: "center", gap: spacing(1.5) },
  identityText: { flex: 1, gap: spacing(0.5) },
  name: { fontSize: typography.fontSize[16], fontWeight: typography.fontWeight.bold },
  meta: { fontSize: typography.fontSize[12] },
  // Without a limit a right-aligned amount grows over the column before it.
  balance: { maxWidth: "100%" },
  menuButton: {
    width: spacing(10.5),
    height: spacing(10.5),
    borderRadius: radius.mdPlus,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.85 },
});
