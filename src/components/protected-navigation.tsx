import { Ionicons } from "@expo/vector-icons";
import { router, Stack, usePathname } from "expo-router";
import { Tabs } from "expo-router/tabs";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ColorValue } from "react-native";

import { BugReportFab } from "@/components/bug-report-fab";
import { NotificationCenter } from "@/components/notification-center";
import { isSystemAdminEmail } from "@/constants/admin-access";
import type { OnboardingGuideKey } from "@/features/onboarding";
import { useOnboarding } from "@/features/onboarding";
import { useAuth } from "@/providers/AuthProvider";
import { radius } from "@/theme/radius";
import { useResponsiveMetrics } from "@/theme/responsive";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { textStyles } from "@/theme/typography";

type IconName = keyof typeof Ionicons.glyphMap;

function getGuideKeyForPathname(pathname: string): OnboardingGuideKey | null {
  if (pathname === "/" || pathname.endsWith("/(protected)") || pathname.endsWith("/index")) return "dashboard";

  const section = pathname.split("/").filter(Boolean).at(-1);
  if (section === "transfers") return "transactions";
  return ["accounts", "transactions", "budget", "savings", "categories", "members", "settings"].includes(section ?? "")
    ? (section as OnboardingGuideKey)
    : null;
}

function SectionGuideButton() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const pathname = usePathname();
  const { isLoading, openGuide, shouldShowGuide } = useOnboarding();
  const guideKey = getGuideKeyForPathname(pathname);

  if (!guideKey || isLoading || !shouldShowGuide(guideKey)) return null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("onboarding.sectionGuide")}
      onPress={() => openGuide(guideKey)}
      hitSlop={6}
      style={({ pressed }) => [styles.headerIconButton, pressed && styles.pressed]}
    >
      <Ionicons name="help-circle-outline" size={22} color={colors.text} />
    </Pressable>
  );
}

function useProfileInitials() {
  const { profile, session } = useAuth();
  const displayName = profile?.full_name?.trim() || profile?.email || session?.user.email || "";
  const email = profile?.email ?? session?.user.email ?? "";
  const initials =
    displayName
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?";
  return { displayName, email, initials };
}

function MenuAvatarButton() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { initials } = useProfileInitials();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("drawer.openMenu")}
      onPress={() => router.push("/(protected)/menu" as any)}
      hitSlop={6}
      style={({ pressed }) => [styles.avatarButton, { backgroundColor: colors.surfaceMuted }, pressed && styles.pressed]}
    >
      <Text style={[styles.avatarText, { color: colors.text }]}>{initials}</Text>
    </Pressable>
  );
}

function BackButton({ fallback }: { fallback: string }) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("common.back", { defaultValue: "Back" })}
      onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback as any))}
      hitSlop={6}
      style={({ pressed }) => [styles.headerIconButton, pressed && styles.pressed]}
    >
      <Ionicons name="chevron-back" size={24} color={colors.text} />
    </Pressable>
  );
}

function useHeaderOptions() {
  const { colors } = useTheme();
  return {
    headerStyle: { backgroundColor: colors.background },
    headerShadowVisible: false,
    headerTintColor: colors.text,
    headerTitleStyle: { color: colors.text, fontSize: 17, fontWeight: "700" as const },
  };
}

/** Screens pushed over the tabs. Every route in (protected) not in (tabs) lands here. */
export function ProtectedStackLayout() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const headerOptions = useHeaderOptions();

  return (
    <View style={styles.root}>
      <Stack
        screenOptions={{
          ...headerOptions,
          headerRight: () => <SectionGuideButton />,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="menu" options={{ title: t("drawer.menu") }} />
        <Stack.Screen name="add" options={{ presentation: "modal", headerShown: false }} />
        <Stack.Screen name="transfers" options={{ title: t("drawer.transfers") }} />
        <Stack.Screen name="replenishments" options={{ title: t("drawer.replenishments") }} />
        <Stack.Screen name="replenishment-flow" options={{ title: t("replenishments.flow.title") }} />
        <Stack.Screen name="category-budgets" options={{ title: t("drawer.categoryBudgets") }} />
        <Stack.Screen name="tags" options={{ title: t("drawer.tags") }} />
        <Stack.Screen name="notes" options={{ title: t("drawer.notes") }} />
        <Stack.Screen name="savings" options={{ title: t("drawer.savings") }} />
        <Stack.Screen name="categories" options={{ title: t("drawer.categories") }} />
        <Stack.Screen name="members" options={{ title: t("drawer.members") }} />
        <Stack.Screen name="feedback" options={{ title: t("drawer.feedback") }} />
        <Stack.Screen name="admin-feedback" options={{ title: t("drawer.adminFeedback") }} />
        <Stack.Screen name="notification-inbox" options={{ title: t("notificationInbox.title") }} />
        <Stack.Screen
          name="import-statement"
          options={{
            title: t("statementImport.title"),
            headerLeft: () => <BackButton fallback="/(protected)/(tabs)/transactions" />,
          }}
        />
        <Stack.Screen name="diagnostics" options={{ title: t("drawer.diagnostics") }} />
        <Stack.Screen name="settings" options={{ title: t("drawer.settings") }} />
      </Stack>
      <BugReportFab />
    </View>
  );
}

function tabIcon(name: IconName) {
  const TabIcon = ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={name} size={size} color={color} />;
  return TabIcon;
}

/** The four main places. A bottom bar on phones and tablets; a left sidebar on desktop web. */
export function ProtectedTabsLayout() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const headerOptions = useHeaderOptions();
  const sidebar = Platform.OS === "web" && responsive.isDesktop;

  return (
    <Tabs
      screenOptions={{
        ...headerOptions,
        headerRight: () => (
          <View style={styles.headerActions}>
            <SectionGuideButton />
            <MenuAvatarButton />
          </View>
        ),
        tabBarPosition: sidebar ? "left" : "bottom",
        tabBarVariant: sidebar ? "material" : "uikit",
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.background, borderColor: colors.border },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("drawer.dashboard"), tabBarIcon: tabIcon("home-outline") }} />
      <Tabs.Screen name="transactions" options={{ title: t("drawer.transactions"), tabBarIcon: tabIcon("receipt-outline") }} />
      <Tabs.Screen
        name="new"
        options={{
          title: t("transactions.addTransaction"),
          tabBarIcon: tabIcon("add-circle"),
        }}
        listeners={{
          tabPress: (event) => {
            event.preventDefault();
            router.push("/(protected)/add" as any);
          },
        }}
      />
      <Tabs.Screen name="accounts" options={{ title: t("drawer.accounts"), tabBarIcon: tabIcon("wallet-outline") }} />
      <Tabs.Screen name="budget" options={{ title: t("drawer.monthlyBudget"), tabBarIcon: tabIcon("calculator-outline") }} />
    </Tabs>
  );
}

type MenuItem = { key: string; label: string; href: string; icon: IconName };

/** Everything the drawer offered that is not a tab, plus the profile and sign-out. */
export function ProtectedMenu() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { logout, profile, session } = useAuth();
  const { displayName, email, initials } = useProfileInitials();
  const canViewDiagnostics = isSystemAdminEmail(profile?.email, session?.user.email);

  const groups: { title: string; items: MenuItem[] }[] = [
    {
      title: t("drawer.moneyMovement"),
      items: [
        { key: "savings", label: t("drawer.savings"), href: "/(protected)/savings", icon: "file-tray-full-outline" },
        { key: "categoryBudgets", label: t("drawer.categoryBudgets"), href: "/(protected)/category-budgets", icon: "pie-chart-outline" },
        { key: "replenishments", label: t("drawer.replenishments"), href: "/(protected)/replenishments", icon: "sync-outline" },
        { key: "tags", label: t("drawer.tags"), href: "/(protected)/tags", icon: "pricetags-outline" },
        { key: "notes", label: t("drawer.notes"), href: "/(protected)/notes", icon: "document-text-outline" },
      ],
    },
    {
      title: t("drawer.administration"),
      items: [
        { key: "members", label: t("drawer.members"), href: "/(protected)/members", icon: "people-outline" },
        { key: "categories", label: t("drawer.categories"), href: "/(protected)/categories", icon: "pricetag-outline" },
        { key: "settings", label: t("drawer.settings"), href: "/(protected)/settings", icon: "settings-outline" },
        { key: "reportBug", label: t("feedback.reportBugButton"), href: "/(protected)/feedback?kind=bug", icon: "bug-outline" },
        ...(canViewDiagnostics
          ? [{ key: "diagnostics", label: t("drawer.diagnostics"), href: "/(protected)/diagnostics", icon: "pulse-outline" as const }]
          : []),
      ],
    },
  ];

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.menuContent}
      keyboardShouldPersistTaps="handled"
    >
      <NotificationCenter />

      {groups.map((group) => (
        <View key={group.title} style={styles.groupBlock}>
          <Text style={[styles.groupHeading, { color: colors.textSecondary }]}>{group.title}</Text>
          <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {group.items.map((item, index) => (
              <Pressable
                key={item.key}
                accessibilityRole="link"
                onPress={() => router.push(item.href as any)}
                style={({ pressed, hovered }: any) => [
                  styles.navItem,
                  index > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
                  (pressed || hovered) && { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Ionicons name={item.icon} size={20} color={colors.textSecondary} />
                <Text numberOfLines={1} style={[styles.navLabel, { color: colors.text }]}>
                  {item.label}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
              </Pressable>
            ))}
          </View>
        </View>
      ))}

      <View style={[styles.footer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.avatarButton, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.avatarText, { color: colors.text }]}>{initials}</Text>
        </View>
        <View style={styles.profileCopy}>
          <Text numberOfLines={1} style={[styles.profileName, { color: colors.text }]}>
            {displayName}
          </Text>
          {email && email !== displayName ? (
            <Text numberOfLines={1} style={[styles.profileEmail, { color: colors.textSecondary }]}>
              {email}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("logout")}
          onPress={() => void logout()}
          hitSlop={6}
          style={({ pressed, hovered }: any) => [
            styles.logoutButton,
            (pressed || hovered) && { backgroundColor: colors.destructiveSoft },
          ]}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.destructive} />
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing(1), marginRight: spacing(3) },
  headerIconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  avatarButton: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { ...textStyles.caption, fontWeight: "600" },
  menuContent: { padding: spacing(4), gap: spacing(5), paddingBottom: spacing(10) },
  groupBlock: { gap: spacing(2) },
  groupHeading: { ...textStyles.overline, paddingHorizontal: spacing(1) },
  groupCard: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  navItem: {
    minHeight: 52,
    paddingHorizontal: spacing(4),
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(3),
  },
  navLabel: { ...textStyles.body, fontSize: 15, flex: 1 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(3),
    padding: spacing(3),
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  profileCopy: { flex: 1, minWidth: 0 },
  profileName: { ...textStyles.label, fontWeight: "600" },
  profileEmail: { ...textStyles.caption, fontWeight: "400" },
  logoutButton: { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.85 },
});
