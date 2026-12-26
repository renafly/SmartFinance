import { Children, Fragment, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useDialog } from "@/providers/ModalProvider";
import * as DocumentPicker from "expo-document-picker";
import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { textStyles, typography } from "@/theme/typography";
import { radius } from "@/theme/radius";
import { useTheme } from "@/theme/ThemeProvider";
import { spacing } from "@/theme/spacing";

import { Page, Card, Section, Field, Button } from "@/components/migrated-page";
import {
  DropdownMenu,
  SelectionShell,
} from "@/components/selection-shell";
import { useAuth } from "../../providers/AuthProvider";
import {
  usePreferencesStore,
  type AppCurrency,
} from "@/stores/preferencesStore";
import {
  useCreateHousehold,
  useDefaultHousehold,
  useDeleteHousehold,
  useMyHouseholds,
  useUpdateHousehold,
} from "../../features/households/hooks";
import type { AppLanguage } from "@/shared/i18n/languages";
import {
  useUpdatePreferredCurrency,
  useUpdateLocale,
  useUpdateTheme,
} from "@/features/profiles/hooks";
import { useOnboarding } from "@/features/onboarding";
import type { ThemeMode } from "@/stores/themeStore";
import { useThemeStore } from "@/stores/themeStore";
import {
  householdBackupService,
  type HouseholdBackupFile,
} from "@/features/household-backup/services/household-backup.service";
import {
  useExportHouseholdBackup,
  useImportHouseholdBackup,
} from "@/features/household-backup/hooks";
import { usePlatformAdminAccess } from "@/features/feedback";
import { useCookieConsent } from "@/features/cookie-consent/core";
import { useFeatureFlag } from "@/providers/FeatureFlagProvider";
import {
  AI_CONSENT_VERSION,
  deleteAiKey,
  setAiKey as saveAiKey,
  useAiSettings,
  useAiUsage,
  useUpdateAiSettings,
} from "@/features/transaction-intelligence/ai-settings";

const languageOptions: { value: AppLanguage; labelKey: string }[] = [
  { value: "en", labelKey: "settings.languageEnglish" },
  { value: "pt", labelKey: "settings.languagePortuguese" },
];

const currencyOptions: { value: AppCurrency; labelKey: string }[] = [
  { value: "EUR", labelKey: "settings.currencyEuro" },
  { value: "USD", labelKey: "settings.currencyUsd" },
  { value: "GBP", labelKey: "settings.currencyGbp" },
];

const themeOptions: { value: ThemeMode; labelKey: string }[] = [
  { value: "dark", labelKey: "settings.themeDark" },
  { value: "light", labelKey: "settings.themeWhite" },
  { value: "system", labelKey: "settings.themeSystem" },
];

export default function SettingsScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation("common");
  const dialog = useDialog();
  const { profile, householdId, isDemo } = useAuth();
  // The shared demo takes no bank alerts, AI requests or feedback.
  const showAutomaticTracking = useFeatureFlag("notificationCapture") && !isDemo;
  const { openGuide } = useOnboarding();
  const language = usePreferencesStore((state) => state.language);
  const setLanguage = usePreferencesStore((state) => state.setLanguage);
  const currency = usePreferencesStore((state) => state.currency);
  const setCurrency = usePreferencesStore((state) => state.setCurrency);
  const theme = useThemeStore((state) => state.mode);
  const setTheme = useThemeStore((state) => state.setMode);
  const householdsQuery = useMyHouseholds();
  const createHousehold = useCreateHousehold();
  const defaultHousehold = useDefaultHousehold();
  const updateHousehold = useUpdateHousehold();
  const deleteHousehold = useDeleteHousehold();
  const updatePreferredCurrency = useUpdatePreferredCurrency();
  const updateLocale = useUpdateLocale();
  const updateTheme = useUpdateTheme();
  const exportHouseholdBackup = useExportHouseholdBackup();
  const importHouseholdBackup = useImportHouseholdBackup();
  const platformAdminQuery = usePlatformAdminAccess();
  const { openPreferences } = useCookieConsent();
  const aiSettings = useAiSettings(profile?.id);
  const aiUsage = useAiUsage(profile?.id);
  const updateAiSettings = useUpdateAiSettings(profile?.id ?? "");
  const [aiKey, setAiKey] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [householdName, setHouseholdName] = useState("");
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});
  const [activeMenu, setActiveMenu] = useState<
    "language" | "currency" | "theme" | null
  >(null);
  const [pendingBackup, setPendingBackup] =
    useState<HouseholdBackupFile | null>(null);
  // Tracking which household ids are *expanded* (rather than which are
  // collapsed) means an empty set is the natural "everything collapsed"
  // starting state -- a household card's full edit form/buttons only need
  // to show once the user actually wants to change something.
  const [expandedHouseholdIds, setExpandedHouseholdIds] = useState<Set<string>>(new Set());

  const households = householdsQuery.data ?? [];
  const currentHousehold =
    households.find((item: any) => item.id === householdId) ?? null;
  const aiConsentCurrent =
    !!aiSettings.data?.consentAt &&
    aiSettings.data.consentVersion === AI_CONSENT_VERSION;
  const aiEnabled = !!aiSettings.data?.aiEnabled && aiConsentCurrent;
  const canCreateHousehold =
    !createHousehold.isPending && householdName.trim().length > 0;
  const selectedLanguageLabel = t(
    languageOptions.find((item) => item.value === language)?.labelKey ??
      languageOptions[0].labelKey,
  );
  const selectedCurrencyLabel = t(
    currencyOptions.find((item) => item.value === currency)?.labelKey ??
      currencyOptions[0].labelKey,
  );
  const selectedThemeLabel = t(
    themeOptions.find((item) => item.value === theme)?.labelKey ??
      themeOptions[0].labelKey,
  );

  const languageMenuItems = languageOptions.map((item) => ({
    key: item.value,
    label: t(item.labelKey),
    iconName: item.value === "en" ? "language-outline" : "globe-outline",
    onPress: () => void handleSelectLanguage(item.value),
  })) as any[];

  const currencyMenuItems = currencyOptions.map((item) => ({
    key: item.value,
    label: t(item.labelKey),
    iconName: "cash-outline" as const,
    onPress: () => void handleSelectCurrency(item.value),
  })) as any[];

  const themeMenuItems = themeOptions.map((item) => ({
    key: item.value,
    label: t(item.labelKey),
    iconName:
      item.value === "dark"
        ? ("moon-outline" as const)
        : item.value === "light"
          ? ("sunny-outline" as const)
          : ("settings-outline" as const),
    onPress: () => void handleSelectTheme(item.value),
  })) as any[];

  async function handleCreateHousehold() {
    if (!householdName.trim()) return;

    await createHousehold.mutateAsync(householdName.trim());
    setHouseholdName("");
  }

  async function handleSelectCurrency(nextCurrency: AppCurrency) {
    setCurrency(nextCurrency);
    setActiveMenu(null);

    if (!profile?.id || profile.preferred_currency === nextCurrency) return;

    await updatePreferredCurrency.mutateAsync({
      profileId: profile.id,
      currency: nextCurrency,
    });
  }

  async function handleSelectLanguage(nextLanguage: AppLanguage) {
    setLanguage(nextLanguage);
    setActiveMenu(null);

    if (!profile?.id || profile.locale === nextLanguage) return;

    await updateLocale.mutateAsync({
      profileId: profile.id,
      locale: nextLanguage,
    });
  }

  async function handleSelectTheme(nextTheme: ThemeMode) {
    setTheme(nextTheme);
    setActiveMenu(null);

    if (!profile?.id || profile.theme === nextTheme) return;

    await updateTheme.mutateAsync({
      profileId: profile.id,
      theme: nextTheme,
    });
  }

  async function handleToggleAi() {
    if (!profile?.id) return;
    const current = aiSettings.data;
    const needsConsent = !current?.consentAt || current.consentVersion !== AI_CONSENT_VERSION;
    if (!current?.aiEnabled || needsConsent) {
      const accepted = await dialog.confirm({
        title: t("settings.aiConsentTitle"),
        message: t("settings.aiConsentMessage"),
        confirmLabel: t("settings.aiEnable"),
      });
      if (!accepted) {
        if (current?.aiEnabled) await updateAiSettings.mutateAsync({ aiEnabled: false });
        return;
      }
      await updateAiSettings.mutateAsync({ aiEnabled: true, consent: true });
      return;
    }
    await updateAiSettings.mutateAsync({ aiEnabled: false });
  }

  async function handleSaveAiKey() {
    if (!aiKey.trim()) return;
    setAiBusy(true);
    try {
      await saveAiKey(aiKey.trim());
      setAiKey("");
      await aiSettings.refetch();
    } finally {
      setAiBusy(false);
    }
  }

  function downloadBackupFile(backup: HouseholdBackupFile) {
    if (
      Platform.OS !== "web" ||
      typeof window === "undefined" ||
      typeof document === "undefined"
    ) {
      void dialog.alert({
        title: t("settings.backupExportUnavailableTitle"),
        message: t("settings.backupExportUnavailableMessage"),
      });
      return;
    }

    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = householdBackupService.getExportFileName(backup);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);
  }

  async function handleExportBackup() {
    if (!householdId) return;

    try {
      const backup = await exportHouseholdBackup.mutateAsync(householdId);
      downloadBackupFile(backup);
    } catch (error) {
      void dialog.alert({
        title: t("settings.backupErrorTitle"),
        message: error instanceof Error
          ? error.message
          : t("settings.backupUnknownError"),
      });
    }
  }

  async function readBackupAsset(asset: DocumentPicker.DocumentPickerAsset) {
    if (asset.file && typeof asset.file.text === "function") {
      return asset.file.text();
    }

    const response = await fetch(asset.uri);
    return response.text();
  }

  async function handlePickBackup() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/json", "text/plain"],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const text = await readBackupAsset(result.assets[0]);
      const backup = householdBackupService.parseBackup(JSON.parse(text));
      setPendingBackup(backup);
    } catch (error) {
      void dialog.alert({
        title: t("settings.backupInvalidTitle"),
        message: error instanceof Error
          ? error.message
          : t("settings.backupInvalidMessage"),
      });
    }
  }

  async function handleConfirmImport() {
    if (!pendingBackup) return;

    if (!profile?.id) {
      void dialog.alert({
        title: t("settings.backupErrorTitle"),
        message: t("settings.backupSignInRequired"),
      });
      return;
    }

    try {
      const summary = await importHouseholdBackup.mutateAsync(pendingBackup);
      setPendingBackup(null);
      void dialog.alert({
        title: t("settings.backupImportCompleteTitle"),
        message: t("settings.backupImportCompleteMessage", {
          householdName: summary.householdName,
          transactions: summary.transactions,
        }),
      });
    } catch (error) {
      void dialog.alert({
        title: t("settings.backupErrorTitle"),
        message: error instanceof Error
          ? error.message
          : t("settings.backupUnknownError"),
      });
    }
  }

  function toggleHouseholdExpanded(id: string) {
    setExpandedHouseholdIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allHouseholdsExpanded =
    households.length > 0 &&
    households.every((item: any) => expandedHouseholdIds.has(item.id));

  function toggleAllHouseholdsExpanded() {
    setExpandedHouseholdIds(
      allHouseholdsExpanded ? new Set() : new Set(households.map((item: any) => item.id)),
    );
  }

  async function handleSaveHousehold(item: { id: string; name: string }) {
    const nextName = (draftNames[item.id] ?? item.name).trim();

    if (!nextName || nextName === item.name) return;

    await updateHousehold.mutateAsync({ householdId: item.id, name: nextName });
    setDraftNames((current) => ({
      ...current,
      [item.id]: nextName,
    }));
  }

  async function handleDeleteHousehold(item: { id: string; name: string }) {
    const message = t("settings.deleteHouseholdMessage");

    const confirmed = await dialog.confirm({
      title: t("settings.deleteHouseholdTitle"),
      message,
      confirmLabel: t("delete"),
      destructive: true,
    });
    if (!confirmed) return;

    await deleteHousehold.mutateAsync(item.id);
    setDraftNames((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
  }

  return (
    <Page
      title={t("settings.title")}
      subtitle={t("settings.householdManagement")}
    >
      {/* DS v2: one profile header + grouped rows (value + chevron) instead
          of a separate card per preference. Same pickers and handlers. */}
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}>
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: radius.full,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.primarySoft,
            }}
          >
            <Text style={{ ...textStyles.subheading, color: colors.primary }}>
              {getInitials(profile?.full_name ?? profile?.email ?? "")}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ ...textStyles.heading, color: colors.text }}>
              {profile?.full_name ?? t("settings.unnamedUser")}
            </Text>
            <Text numberOfLines={1} style={{ ...textStyles.body, color: colors.textSecondary }}>
              {profile?.email ?? t("settings.noEmail")}
            </Text>
            <Text numberOfLines={1} style={{ ...textStyles.caption, color: colors.textSecondary }}>
              {currentHousehold?.name?.trim()
                ? t("settings.currentHousehold", {
                    value: currentHousehold.name.trim(),
                  })
                : t("settings.currentHouseholdLabel")}
            </Text>
          </View>
        </View>
      </Card>
      <SettingsGroup title={t("settings.groups.preferences")}>
        <SettingsRow
          icon="language-outline"
          label={t("settings.language")}
          value={selectedLanguageLabel}
          onPress={() => setActiveMenu("language")}
        />
        <SettingsRow
          icon="cash-outline"
          label={t("settings.currency")}
          value={selectedCurrencyLabel}
          onPress={() => setActiveMenu("currency")}
        />
        <SettingsRow
          icon="color-palette-outline"
          label={t("settings.theme")}
          value={selectedThemeLabel}
          onPress={() => setActiveMenu("theme")}
        />
        {showAutomaticTracking ? (
          <SettingsRow
            icon="notifications-outline"
            label={t("notificationInbox.title")}
            onPress={() => router.push("/notification-inbox" as Href)}
          />
        ) : null}
      </SettingsGroup>
      {isDemo ? null : (<SettingsGroup title={t("settings.groups.ai")}>
        <SettingsRow
          icon="sparkles-outline"
          label={t("settings.smartSuggestions")}
          value={aiEnabled ? t("on") : t("off")}
          onPress={() => void handleToggleAi()}
        />
        <View style={{ paddingHorizontal: spacing(4), paddingVertical: spacing(3), gap: spacing(2) }}>
          <Text style={{ ...textStyles.body, color: colors.text }}>{t("settings.aiProvider")}</Text>
          <View style={{ flexDirection: "row", gap: spacing(2) }}>
            {(["shared", "byok"] as const).map((mode) => (
              <Pressable
                key={mode}
                accessibilityRole="button"
                onPress={() => {
                  if (!profile?.id) return;
                  void updateAiSettings.mutateAsync({ mode });
                }}
                style={{
                  flex: 1,
                  paddingVertical: spacing(2),
                  alignItems: "center",
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: aiSettings.data?.mode === mode ? colors.primary : colors.border,
                  backgroundColor: aiSettings.data?.mode === mode ? colors.primarySoft : colors.surface,
                }}
              >
                <Text style={{ color: aiSettings.data?.mode === mode ? colors.primary : colors.textSecondary }}>
                  {t(mode === "shared" ? "settings.aiShared" : "settings.aiByok")}
                </Text>
              </Pressable>
            ))}
          </View>
          {aiSettings.data?.mode === "byok" ? (
            <View style={{ gap: spacing(2) }}>
              <Text style={{ ...textStyles.caption, color: colors.textSecondary }}>
                {aiSettings.data.keyStatus === "valid"
                  ? t("settings.aiKeyConnected", { last4: aiSettings.data.keyLast4 ?? "••••" })
                  : t("settings.aiKeyNone")}
              </Text>
              <TextInput
                value={aiKey}
                onChangeText={setAiKey}
                placeholder="gsk_..."
                placeholderTextColor={colors.textSecondary}
                secureTextEntry
                style={{
                  minHeight: 44,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  paddingHorizontal: spacing(3),
                  color: colors.text,
                  backgroundColor: colors.surface,
                }}
              />
              <View style={{ flexDirection: "row", gap: spacing(2) }}>
                <Button label={t("save")} disabled={aiBusy || !aiKey.trim()} onPress={() => void handleSaveAiKey()} />
                {aiSettings.data.keyStatus !== "none" ? (
                  <Button
                    label={t("disconnect")}
                    variant="secondary"
                    disabled={aiBusy}
                    onPress={() => void deleteAiKey().then(() => aiSettings.refetch())}
                  />
                ) : null}
              </View>
            </View>
          ) : null}
          <Text style={{ ...textStyles.caption, color: colors.textSecondary }}>
            {t("settings.aiUsage", { requests: aiUsage.data?.requests ?? 0 })}
          </Text>
          <Text style={{ ...textStyles.caption, color: colors.textSecondary }}>
            {t("settings.aiDataProcessed")}
          </Text>
          <Button
            variant="ghost"
            label={t("settings.openCookiePolicy")}
            onPress={() => router.push("/cookie-policy" as Href)}
          />
        </View>
      </SettingsGroup>)}
      <SettingsGroup title={t("settings.groups.support")}>
        {isDemo ? null : (
          <SettingsRow
            icon="chatbubbles-outline"
            label={t("settings.openFeedback")}
            onPress={() => router.push("/(protected)/feedback" as any)}
          />
        )}
        {platformAdminQuery.data === true ? (
          <SettingsRow
            icon="file-tray-full-outline"
            label={t("settings.openAdminFeedback")}
            onPress={() => router.push("/(protected)/admin-feedback" as any)}
          />
        ) : null}
        <SettingsRow
          icon="help-circle-outline"
          label={t("onboarding.restart")}
          onPress={() => openGuide("initial")}
        />
        {Platform.OS === "web" ? (
          <>
            <SettingsRow
              icon="shield-checkmark-outline"
              label={t("settings.manageCookiePreferences")}
              onPress={openPreferences}
            />
            <SettingsRow
              icon="document-text-outline"
              label={t("settings.openCookiePolicy")}
              onPress={() => router.push("/cookie-policy" as Href)}
            />
          </>
        ) : null}
      </SettingsGroup>
      <Card>
        <Section
          title={t("settings.backupTitle")}
          subtitle={t("settings.backupSubtitle")}
        >
          <View style={{ gap: spacing(3) }}>
            <Text
              style={
                {
                  color: colors.textSecondary,
                  lineHeight: typography.lineHeight[18],
                } as any
              }
            >
              {t("settings.backupDescription")}
            </Text>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: spacing(2.5),
              }}
            >
              <Button
                label={
                  exportHouseholdBackup.isPending
                    ? t("settings.backupExporting")
                    : t("settings.backupExport")
                }
                onPress={() => void handleExportBackup()}
                disabled={!householdId || exportHouseholdBackup.isPending}
              />
              <Button
                label={
                  importHouseholdBackup.isPending
                    ? t("settings.backupImporting")
                    : t("settings.backupImport")
                }
                onPress={() => void handlePickBackup()}
                variant="secondary"
                disabled={importHouseholdBackup.isPending}
              />
            </View>
          </View>
        </Section>
      </Card>

      <Card>
        <Section
          title={t("settings.createHousehold")}
          subtitle={t("settings.createHouseholdSubtitle")}
        >
          <Field
            label={t("settings.householdName")}
            value={householdName}
            onChangeText={setHouseholdName}
            placeholder={t("settings.householdPlaceholder")}
          />
          <Button
            label={
              createHousehold.isPending
                ? t("creating")
                : t("settings.createHousehold")
            }
            onPress={() => void handleCreateHousehold()}
            disabled={!canCreateHousehold}
          />
        </Section>
      </Card>

      <Section
        title={t("settings.myHouseholds")}
        subtitle={t("settings.myHouseholdsSubtitle")}
        action={
          households.length > 0 ? (
            <Button
              label={
                allHouseholdsExpanded
                  ? t("budget.collapseAllRules")
                  : t("budget.expandAllRules")
              }
              onPress={toggleAllHouseholdsExpanded}
              variant="secondary"
            />
          ) : undefined
        }
      >
        <View style={{ gap: spacing(3) }}>
          {households.map((item: any) => {
            const draftName = draftNames[item.id] ?? item.name;
            const isOwner = item.role === "owner";
            const isCurrent = householdId === item.id;
            const canSave =
              isOwner &&
              !updateHousehold.isPending &&
              draftName.trim().length > 0 &&
              draftName.trim() !== item.name;
            const isHouseholdExpanded = expandedHouseholdIds.has(item.id);

            return (
              <Card key={item.id}>
                <View style={{ gap: spacing(2.5) }}>
                  <Pressable
                    onPress={() => toggleHouseholdExpanded(item.id)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isHouseholdExpanded }}
                    style={({ pressed }) => [
                      { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing(2), opacity: pressed ? 0.9 : 1 },
                    ] as any}
                  >
                    <View style={{ gap: spacing(1) }}>
                      <Text
                        style={{
                          color: colors.text,
                          fontWeight: typography.fontWeight.bold as any,
                          fontSize: typography.fontSize[16],
                        }}
                      >
                        {item.name}
                      </Text>
                      <Text
                        style={{
                          color: isOwner ? colors.success : colors.primary,
                          fontWeight: typography.fontWeight.semibold as any,
                        }}
                      >
                        {isOwner ? t("settings.owner") : t("settings.member")}
                        {isCurrent
                          ? ` · ${t("settings.currentHouseholdLabel")}`
                          : ""}
                      </Text>
                    </View>
                    <Ionicons
                      name={isHouseholdExpanded ? "chevron-down-outline" : "chevron-forward-outline"}
                      size={18}
                      color={colors.textSecondary}
                    />
                  </Pressable>

                  {isHouseholdExpanded && isOwner ? (
                    <>
                      <Field
                        label={t("settings.householdName")}
                        value={draftName}
                        onChangeText={(value) =>
                          setDraftNames((current) => ({
                            ...current,
                            [item.id]: value,
                          }))
                        }
                        placeholder={t("settings.householdName")}
                      />

                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          gap: spacing(2.5),
                        }}
                      >
                        <Button
                          label={
                            updateHousehold.isPending
                              ? t("saving")
                              : t("settings.saveChanges")
                          }
                          onPress={() => void handleSaveHousehold(item)}
                          disabled={!canSave}
                        />
                        <Button
                          label={
                            defaultHousehold.isPending
                              ? t("setting")
                              : t("settings.setDefault")
                          }
                          onPress={() =>
                            void defaultHousehold.mutateAsync(item.id)
                          }
                          variant="secondary"
                          disabled={isCurrent || defaultHousehold.isPending}
                        />
                        <Button
                          label={
                            deleteHousehold.isPending
                              ? t("deleting")
                              : t("settings.deleteHousehold")
                          }
                          onPress={() => void handleDeleteHousehold(item)}
                          variant="danger"
                          disabled={deleteHousehold.isPending}
                        />
                      </View>
                    </>
                  ) : isHouseholdExpanded ? (
                    <Text style={{ color: colors.textSecondary } as any}>
                      {t("settings.onlyOwnerHouseholdEdit")}
                    </Text>
                  ) : null}
                </View>
              </Card>
            );
          })}
        </View>
      </Section>

      <DropdownMenu
        visible={activeMenu === "language"}
        title={t("settings.language")}
        closeLabel={t("cancel")}
        onClose={() => setActiveMenu(null)}
        items={languageMenuItems}
      />

      <DropdownMenu
        visible={activeMenu === "currency"}
        title={t("settings.currency")}
        closeLabel={t("cancel")}
        onClose={() => setActiveMenu(null)}
        items={currencyMenuItems}
      />

      <DropdownMenu
        visible={activeMenu === "theme"}
        title={t("settings.theme")}
        closeLabel={t("cancel")}
        onClose={() => setActiveMenu(null)}
        items={themeMenuItems}
      />

      <SelectionShell
        visible={pendingBackup !== null}
        title={t("settings.backupConfirmTitle")}
        subtitle={
          pendingBackup
            ? t("settings.backupConfirmSubtitle", {
                householdName: pendingBackup.household.name,
              })
            : undefined
        }
        closeLabel={t("cancel")}
        onClose={() => setPendingBackup(null)}
      >
        {pendingBackup ? (
          <View style={{ gap: spacing(3) }}>
            {Object.entries(
              householdBackupService.getBackupCounts(pendingBackup),
            ).map(([key, value]) => (
              <View
                key={key}
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  gap: spacing(3),
                  borderBottomWidth: 1,
                  borderColor: colors.border,
                  paddingBottom: spacing(2),
                }}
              >
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontWeight: typography.fontWeight.semibold as any,
                  }}
                >
                  {t(`settings.backupCounts.${key}`)}
                </Text>
                <Text
                  style={{
                    color: colors.text,
                    fontWeight: typography.fontWeight.bold as any,
                  }}
                >
                  {value}
                </Text>
              </View>
            ))}
            <Text
              style={
                {
                  color: colors.textSecondary,
                  lineHeight: typography.lineHeight[18],
                } as any
              }
            >
              {t("settings.backupConfirmNote")}
            </Text>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "flex-end",
                flexWrap: "wrap",
                gap: spacing(2.5),
              }}
            >
              <Button
                label={t("cancel")}
                variant="secondary"
                onPress={() => setPendingBackup(null)}
              />
              <Button
                label={
                  importHouseholdBackup.isPending
                    ? t("settings.backupImporting")
                    : t("settings.backupConfirmImport")
                }
                onPress={() => void handleConfirmImport()}
                disabled={importHouseholdBackup.isPending}
              />
            </View>
          </View>
        ) : null}
      </SelectionShell>
    </Page>
  );
}

function getInitials(name: string) {
  return (
    name
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  const rows = Children.toArray(children).flatMap((child) =>
    // Fragments (e.g. the web-only cookie rows) count as their own rows.
    (child as any)?.type === Fragment ? Children.toArray((child as any).props.children) : [child],
  );
  return (
    <View style={{ gap: spacing(2) }}>
      <Text style={{ ...textStyles.overline, color: colors.textSecondary, paddingHorizontal: spacing(1) }}>
        {title}
      </Text>
      <View
        style={{
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radius.xl,
          backgroundColor: colors.surface,
          overflow: "hidden",
        }}
      >
        {rows.map((row, index) => (
          <View
            key={index}
            style={index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : undefined}
          >
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}

function SettingsRow({
  icon,
  label,
  value,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      style={({ pressed, hovered }: any) => [
        {
          minHeight: 52,
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(3),
          paddingHorizontal: spacing(4),
          paddingVertical: spacing(3),
        },
        (pressed || hovered) && { backgroundColor: colors.surfaceMuted },
      ]}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: radius.md,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.surfaceMuted,
        }}
      >
        <Ionicons name={icon} size={18} color={colors.textSecondary} />
      </View>
      <Text numberOfLines={1} style={{ ...textStyles.body, color: colors.text, flex: 1 }}>
        {label}
      </Text>
      {value ? (
        <Text numberOfLines={1} style={{ ...textStyles.body, color: colors.textSecondary, maxWidth: "45%" }}>
          {value}
        </Text>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
    </Pressable>
  );
}
