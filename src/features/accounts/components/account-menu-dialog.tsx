import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { DialogBackdrop } from "@/components/dialog-backdrop";
import { Button } from "@/components/migrated-page";
import { useDialog } from "@/providers/ModalProvider";
import { useToast } from "@/providers/ToastProvider";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { typography } from "@/theme/typography";

import { accountErrorMessage } from "../account-errors";
import { useArchiveAccount, useDeleteAccount, useUnarchiveAccount } from "../hooks";
import type { AccountWithBalance } from "../types";
import { createDialogStyles } from "./account-dialog-styles";

type AccountMenuDialogProps = {
  account: AccountWithBalance | null;
  onClose: () => void;
  onEdit: (account: AccountWithBalance) => void;
};

/** Edit, archive or unarchive, and delete one account. */
export function AccountMenuDialog({ account, onClose, onEdit }: AccountMenuDialogProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const dialogStyles = useMemo(() => createDialogStyles(colors), [colors]);
  const { show } = useToast();
  const dialog = useDialog();
  const archiveAccount = useArchiveAccount();
  const unarchiveAccount = useUnarchiveAccount();
  const deleteAccount = useDeleteAccount();

  async function run(change: Promise<unknown>, successKey: string) {
    try {
      await change;
      show(t(successKey));
    } catch (error) {
      show(accountErrorMessage(error, t));
    }
  }

  function handleArchive({ id, is_archived }: AccountWithBalance) {
    onClose();
    if (is_archived) void run(unarchiveAccount.mutateAsync({ id }), "accounts.unarchiveSuccess");
    else void run(archiveAccount.mutateAsync({ id }), "accounts.archiveSuccess");
  }

  async function handleDelete({ id, name }: AccountWithBalance) {
    onClose();
    const confirmed = await dialog.confirm({
      title: t("accounts.deleteTitle", { name }),
      message: t("accounts.deleteMessage"),
      confirmLabel: t("delete"),
      destructive: true,
    });
    if (confirmed) await run(deleteAccount.mutateAsync(id), "accounts.deleteSuccess");
  }

  const item = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, danger = false) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        danger
          ? { borderColor: colors.destructiveBorder, backgroundColor: colors.destructiveSoft }
          : { borderColor: colors.border, backgroundColor: colors.surfaceMuted },
        pressed && dialogStyles.pressed,
      ]}
    >
      <Ionicons name={icon} size={16} color={danger ? colors.destructive : colors.text} />
      <Text style={[styles.itemText, { color: danger ? colors.destructive : colors.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <DialogBackdrop visible={account !== null} onClose={onClose}>
      {account ? (
        <View style={[dialogStyles.card, styles.card]} accessibilityViewIsModal>
          <View style={dialogStyles.titleRow}>
            <Ionicons name="settings-outline" size={18} color={colors.primary} />
            <Text style={[dialogStyles.title, styles.title]}>{account.name}</Text>
          </View>
          {item("create-outline", t("settings.editDetails"), () => onEdit(account))}
          {item(
            account.is_archived ? "refresh-outline" : "archive-outline",
            account.is_archived ? t("accounts.unarchive") : t("accounts.archive"),
            () => handleArchive(account),
          )}
          {item("trash-outline", t("delete"), () => void handleDelete(account), true)}
          <Button label={t("cancel")} variant="secondary" onPress={onClose} />
        </View>
      ) : null}
    </DialogBackdrop>
  );
}

const styles = StyleSheet.create({
  card: { maxWidth: spacing(96), gap: spacing(3) },
  title: { flexShrink: 1 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(2),
    padding: spacing(3.5),
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  itemText: { fontSize: typography.fontSize[14], fontWeight: typography.fontWeight.bold },
});
