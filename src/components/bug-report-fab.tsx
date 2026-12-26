import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, usePathname } from "expo-router";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";

import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { motion } from "@/theme/motion";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

/**
 * Small always-on-top shortcut into the existing bug-report flow
 * (src/app/(protected)/feedback.tsx), mounted once in ProtectedStackLayout
 * so it shows on every authenticated screen pushed over the tabs. The tab
 * screens (dashboard, transactions, accounts, budget) hide it: the bottom
 * tab bar sits where it would go, and the avatar menu's "Report a bug"
 * entry is one tap away there. See
 * docs/recurring-end-conditions-reimbursements-bug-fab-plan.md §3.
 *
 * Deliberately reuses the existing feedback system end to end -- this adds
 * only a faster entry point (one tap, `kind=bug` preselected), not a
 * second bug-report mechanism.
 *
 * Positioning is route-aware because a screen can have its own fixed
 * bottom overlay (`overlay=`, the prop `Page` uses for a per-screen
 * bottom-right FAB or full-width bottom bar -- see the comment on
 * `PrivacyToggle` in migrated-page.tsx). A full-width bar's height isn't
 * knowable from source alone, so the FAB doesn't render on such routes; the
 * avatar menu still reaches Feedback. The add sheet has one (its save bar).
 * If a future screen adds its own `overlay`, add it to
 * FULL_WIDTH_BOTTOM_BAR_ROUTES below rather than guessing a taller offset.
 *
 * Also re-mounted inside every screen-level `Modal` (create/edit forms,
 * and SelectionShell's pickers) so it stays reachable while one is open --
 * RN's `Modal` always presents in its own native layer above the whole JS
 * view tree, so the single ProtectedDrawerLayout mount is invisible behind
 * any open Modal (see the zIndex/elevation comment on `styles.fab` below).
 * This mirrors `PrivacyToggle`'s exact pattern (see its doc comment in
 * migrated-page.tsx) -- see accounts.tsx, savings.tsx, transactions.tsx,
 * transfers.tsx, and selection-shell.tsx for the other mount points. Each
 * mount still resolves its own position from the current route, so it
 * naturally keeps whatever placement (or hidden state) the base screen
 * already uses.
 */
const HIDDEN_ROUTES = ["/feedback"];
const TAB_ROUTES = ["/transactions", "/accounts", "/budget"];
const FULL_WIDTH_BOTTOM_BAR_ROUTES = ["/add"];

/** Whether the FAB shows on this route. "/" (the dashboard tab) needs an exact match. */
export function shouldShowBugReportFab(pathname: string | null | undefined) {
  if (!pathname || pathname === "/") return false;
  return ![...HIDDEN_ROUTES, ...TAB_ROUTES, ...FULL_WIDTH_BOTTOM_BAR_ROUTES].some((route) => pathname.endsWith(route));
}

export function BugReportFab() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { isDemo } = useAuth();
  // Shows its name on mouse hover and keyboard focus; touch keeps the round icon.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [labelWidth, setLabelWidth] = useState(0);
  const open = hovered || focused;
  const labelStyle = useAnimatedStyle(() => ({
    width: withTiming(open ? labelWidth : 0, motion.state),
    opacity: withTiming(open ? 1 : 0, motion.state),
  }));

  // The shared demo cannot send reports.
  if (isDemo || !shouldShowBugReportFab(pathname)) return null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("feedback.reportBugButton")}
      onPress={() => router.push("/(protected)/feedback?kind=bug" as any)}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      // :focus-visible leaves out the focus a tap or click gives.
      onFocus={(event) => setFocused(Boolean((event.target as unknown as Element).matches?.(":focus-visible")))}
      onBlur={() => setFocused(false)}
      hitSlop={8}
      style={({ pressed }) => [
        styles.fab,
        {
          bottom: insets.bottom + spacing(2.5),
          right: spacing(2.5),
          backgroundColor: colors.destructive,
          borderColor: colors.background,
        },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name="bug-outline" size={ICON_SIZE} color={colors.destructiveForeground} />
      <Animated.View style={[styles.labelClip, labelStyle]}>
        <View style={styles.labelRoom}>
          <Text
            onLayout={({ nativeEvent }) => setLabelWidth(nativeEvent.layout.width)}
            style={[styles.label, { color: colors.destructiveForeground }]}
          >
            {t("feedback.reportBugButton")}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const FAB_SIZE = 52;
const ICON_SIZE = 22;
const BORDER = 2;

const styles = StyleSheet.create({
  fab: {
    position: "absolute",
    minWidth: FAB_SIZE,
    height: FAB_SIZE,
    paddingHorizontal: (FAB_SIZE - ICON_SIZE) / 2 - BORDER,
    flexDirection: "row",
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: BORDER,
    // Sits above normal screen content within its own mount. RN's `Modal`
    // always renders in its own native layer above the whole JS view tree
    // regardless of zIndex, so this zIndex only orders this FAB against
    // other non-Modal content in the same screen -- staying visible while
    // a Modal is open relies on the separate `<BugReportFab />` mounted
    // inside that Modal (see the doc comment above), not on this value.
    zIndex: 40,
    elevation: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },
  labelClip: { overflow: "hidden" },
  // Wider than any label, so the text is measured at its full width while the clip is closed.
  labelRoom: { width: 240, alignItems: "flex-start" },
  label: {
    paddingLeft: spacing(2),
    fontSize: typography.fontSize[14],
    fontWeight: typography.fontWeight.semibold as any,
  },
  pressed: {
    opacity: 0.85,
  },
});
