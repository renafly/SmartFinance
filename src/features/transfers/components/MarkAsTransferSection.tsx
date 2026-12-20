import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button, formatDate } from "@/components/migrated-page";
import { invalidateHouseholdData } from "@/lib/query-invalidation";
import { useToast } from "@/providers/ToastProvider";
import { transferPairingRepository } from "@/repositories/transfer-pairing.repository";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";

type Props = {
  householdId: string;
  transaction: { id: string; accountId: string; type: "income" | "expense"; amount: number; date: string; categoryId: string | null };
  accountNames: Map<string, string>;
  /** Called after pairing: the row is now one leg of a transfer, so the edit dialog should close. */
  onPaired: () => void;
};

/**
 * "This is a transfer between my accounts" in the expense/income edit dialog: pairs the row
 * with the opposite row on another account, or creates that other side. Undo from the toast.
 */
export function MarkAsTransferSection({ householdId, transaction, accountNames, onPaired }: Props) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { show } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const counterparts = useQuery({
    queryKey: ["transfer-pairing", "counterparts", householdId, transaction.id, transaction.amount],
    enabled: open,
    queryFn: async () => {
      const result = await transferPairingRepository.listCounterparts({
        householdId, accountId: transaction.accountId, type: transaction.type, amount: transaction.amount, date: transaction.date,
      });
      if (result.error) throw result.error;
      return result.data ?? [];
    },
  });

  const fail = (error: unknown) => {
    const code = String((error as any)?.message ?? "");
    show(t(`transfers.pairing.errors.${code}`, { defaultValue: t("transfers.pairing.errors.generic", { detail: code || t("unknownError") }) }));
  };

  const pair = async (target: { counterpartId: string; categoryId: string | null } | { counterpartAccountId: string }) => {
    setBusy(true);
    try {
      const paired = await transferPairingRepository.pair({ transactionId: transaction.id, ...target });
      if (paired.error) throw paired.error;
      const groupId = paired.data!;
      // A created leg is deleted on undo; a paired one only goes back to being a plain row.
      let createdLegId: string | null = null;
      if ("counterpartAccountId" in target) {
        const legs = await transferPairingRepository.listLegIds(groupId);
        createdLegId = (legs.data ?? []).find((id) => id !== transaction.id) ?? null;
      }
      const categories = [{ id: transaction.id, categoryId: transaction.categoryId }];
      if ("counterpartId" in target) categories.push({ id: target.counterpartId, categoryId: target.categoryId });
      await invalidateHouseholdData(queryClient);
      onPaired();
      show(t("transfers.pairing.done"), {
        label: t("transfers.pairing.undo"),
        onPress: async () => {
          const undone = await transferPairingRepository.undoPair({ transferGroupId: groupId, categories, createdLegId });
          if (undone.error) fail(undone.error);
          else show(t("transfers.pairing.undone"));
          await invalidateHouseholdData(queryClient);
        },
      });
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const chip = (key: string, label: string, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, { borderColor: colors.border }, pressed && { opacity: 0.7 }]}
    >
      <Text style={[styles.chipText, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );

  if (!open) {
    return (
      <Button label={t("transfers.pairing.open")} icon="swap-horizontal-outline" variant="ghost" onPress={() => setOpen(true)} />
    );
  }

  const otherAccounts = [...accountNames].filter(([id]) => id !== transaction.accountId);
  return (
    <View style={[styles.panel, { borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]}>{t("transfers.pairing.title")}</Text>
      {counterparts.isLoading ? <ActivityIndicator /> : null}
      {(counterparts.data ?? []).length > 0 ? (
        <>
          <Text style={[styles.muted, { color: colors.textSecondary }]}>{t("transfers.pairing.pairWith")}</Text>
          <View style={styles.chips}>
            {(counterparts.data ?? []).map((row) =>
              chip(row.id, `${row.title} · ${accountNames.get(row.accountId) ?? "?"} · ${formatDate(row.transactionDate)}`, () =>
                pair({ counterpartId: row.id, categoryId: row.categoryId }),
              ),
            )}
          </View>
        </>
      ) : null}
      <Text style={[styles.muted, { color: colors.textSecondary }]}>
        {transaction.type === "expense" ? t("transfers.pairing.createIncomeOn") : t("transfers.pairing.createExpenseOn")}
      </Text>
      <View style={styles.chips}>
        {otherAccounts.map(([id, name]) => chip(`new-${id}`, name, () => pair({ counterpartAccountId: id })))}
      </View>
      <Text style={[styles.muted, { color: colors.textSecondary }]}>{t("transfers.pairing.hint")}</Text>
      <Button label={t("transfers.pairing.cancel")} variant="ghost" onPress={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing(1.5), padding: spacing(1.5), borderRadius: radius.md, borderWidth: 1 },
  title: { fontSize: 15, fontWeight: "600" },
  muted: { fontSize: 13 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing(1) },
  chip: { paddingHorizontal: spacing(1.5), paddingVertical: spacing(0.75), borderRadius: radius.md, borderWidth: 1 },
  chipText: { fontSize: 13 },
});
