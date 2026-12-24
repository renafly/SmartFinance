import { StyleSheet } from "react-native";

import type { ThemeColors } from "@/theme/colors";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

/** The card, title and pressed look shared by the Accounts dialogs. */
export const createDialogStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      width: "100%",
      maxWidth: spacing(160),
      // Never taller than the screen; the part inside the ScrollView gives way.
      flexShrink: 1,
      alignSelf: "center",
      gap: spacing(3.5),
      padding: spacing(4.5),
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
    },
    title: {
      color: colors.text,
      fontSize: typography.fontSize[20],
      fontWeight: typography.fontWeight.bold,
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing(2),
    },
    subtitle: {
      flexShrink: 1,
      color: colors.textSecondary,
      fontSize: typography.fontSize[13],
      lineHeight: typography.lineHeight[18],
    },
    pressed: { opacity: 0.85 },
  });
